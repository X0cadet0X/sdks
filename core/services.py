from datetime import datetime, timezone
from urllib.parse import unquote

from core.dto import audit_dto, request_dto, sample_dto
from core.errors import Denied, deny
from core.policy import authorize
from core.workflow import require_decision, require_result_value, require_sample_status


def now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


class Core:
    def __init__(self, db):
        self.db = db

    def audit(self, user, action, sample_code, request_id, outcome):
        if self.db.fault() and action == "request.reveal" and outcome == "ok":
            raise Denied("CONFLICT", 500, "audit write failed")
        self.db.insert("audit", {
            "ts": now(),
            "actor_id": user["id"],
            "actor_role": user["role"],
            "action": action,
            "sample_code": sample_code,
            "request_id": request_id,
            "outcome": outcome,
        })

    def act(self, user, action, ctx, fn):
        def work():
            out = fn(ctx)
            self.audit(user, action, ctx.get("sample_code"), ctx.get("request_id"), "ok")
            return out

        try:
            return self.db.run(work)
        except Exception as error:
            if getattr(error, "code", None):
                try:
                    self.audit(user, action, ctx.get("sample_code"), ctx.get("request_id"), "denied")
                except Exception:
                    pass
            raise

    def find_sample(self, code):
        sample = self.db.one("samples", {"code": code})
        if not sample:
            deny("NOT_FOUND")
        return sample

    def find_request(self, request_id):
        request = self.db.get("requests", request_id)
        if not request:
            deny("NOT_FOUND")
        return request

    def next_code(self):
        year = datetime.now(timezone.utc).year
        number = self.db.count("samples") + 1
        while True:
            code = f"S-{year}-{number:04d}"
            if not self.db.one("samples", {"code": code}):
                return code
            number += 1

    def request_view(self, row):
        sample = self.db.get("samples", row["sample_id"])
        applicant = self.db.get("users", row["applicant_id"])
        merged = dict(row)
        merged["sample_code"] = sample["code"] if sample else None
        merged["applicant_login"] = applicant["login"] if applicant else None
        return merged

    def list_samples(self, user):
        def work(ctx):
            authorize("sample.list", user)
            rows = []
            for sample in self.db.by("samples"):
                result = self.db.one("results", {"sample_id": sample["id"]})
                merged = dict(sample)
                merged["result"] = result["value"] if result else None
                merged["approved_at"] = result["approved_at"] if result else None
                rows.append(sample_dto(merged, user["role"]))
            return rows

        return self.act(user, "sample.list", {}, work)

    def register(self, user, body):
        def work(ctx):
            authorize("sample.register", user)
            fio = str(body.get("fio") or "").strip()
            seal = str(body.get("seal") or "").strip()
            if len(fio) < 5 or len(seal) < 4:
                deny("VALIDATION")
            person = self.db.insert("persons", {"fio": fio})
            sample = self.db.insert("samples", {
                "code": self.next_code(),
                "seal": seal,
                "person_id": person["id"],
                "status": "registered",
                "created_by": user["id"],
                "created_at": now(),
            })
            ctx["sample_code"] = sample["code"]
            return {
                "code": sample["code"],
                "seal": sample["seal"],
                "status": sample["status"],
                "created_at": sample["created_at"],
            }

        return self.act(user, "sample.register", {}, work)

    def accept(self, user, code, body):
        def work(ctx):
            authorize("sample.accept", user)
            sample = self.find_sample(code)
            if str(body.get("seal") or "").strip() != sample["seal"]:
                deny("SEAL_MISMATCH")
            require_sample_status(sample, "registered")
            self.db.update("samples", sample["id"], {"status": "accepted"})
            return {"code": sample["code"], "status": "accepted"}

        return self.act(user, "sample.accept", {"sample_code": code}, work)

    def result(self, user, code, body):
        def work(ctx):
            authorize("sample.result", user)
            sample = self.find_sample(code)
            require_sample_status(sample, "accepted")
            value = body.get("value")
            require_result_value(value)
            self.db.insert("results", {
                "sample_id": sample["id"],
                "value": value,
                "entered_by": user["id"],
                "entered_at": now(),
                "approved_by": None,
                "approved_at": None,
            })
            self.db.update("samples", sample["id"], {"status": "resulted"})
            return {"code": sample["code"], "status": "resulted", "result": value}

        return self.act(user, "sample.result", {"sample_code": code}, work)

    def approve(self, user, code):
        def work(ctx):
            authorize("sample.approve", user)
            sample = self.find_sample(code)
            require_sample_status(sample, "resulted")
            row = self.db.one("results", {"sample_id": sample["id"]})
            if not row:
                deny("BAD_TRANSITION")
            stamp = now()
            self.db.update("results", row["id"], {"approved_by": user["id"], "approved_at": stamp})
            self.db.update("samples", sample["id"], {"status": "approved"})
            return {"code": sample["code"], "status": "approved", "approved_at": stamp}

        return self.act(user, "sample.approve", {"sample_code": code}, work)

    def create_request(self, user, code, body):
        def work(ctx):
            sample = self.find_sample(code)
            authorize("request.create", user, {"sample": sample})
            reason = str(body.get("reason") or "").strip()
            if len(reason) < 10:
                deny("VALIDATION")
            request = self.db.insert("requests", {
                "sample_id": sample["id"],
                "applicant_id": user["id"],
                "reason": reason,
                "status": "pending",
                "created_at": now(),
                "decided_by": None,
                "decided_at": None,
                "used_at": None,
            })
            ctx["request_id"] = request["id"]
            return {
                "id": request["id"],
                "sample_code": sample["code"],
                "status": "pending",
                "created_at": request["created_at"],
            }

        return self.act(user, "request.create", {"sample_code": code}, work)

    def list_requests(self, user):
        def work(ctx):
            authorize("request.list", user)
            rows = self.db.by("requests")
            if user["role"] == "officer":
                rows = [r for r in rows if r["applicant_id"] == user["id"]]
            else:
                rows = [r for r in rows if r["applicant_id"] != user["id"]]
            return [request_dto(self.request_view(r), user["role"]) for r in rows]

        return self.act(user, "request.list", {}, work)

    def decide(self, user, request_id, body):
        def work(ctx):
            request = self.find_request(request_id)
            ctx["request_id"] = request["id"]
            sample = self.db.get("samples", request["sample_id"])
            ctx["sample_code"] = sample["code"] if sample else None
            authorize("request.decide", user, {"request": request})
            decision = body.get("decision")
            require_decision(decision)
            status = "approved" if decision == "approve" else "rejected"
            stamp = now()
            self.db.update("requests", request["id"], {
                "status": status,
                "decided_by": user["id"],
                "decided_at": stamp,
            })
            return {"id": request["id"], "status": status, "decided_at": stamp}

        return self.act(user, "request.decide", {}, work)

    def reveal(self, user, request_id):
        def work(ctx):
            request = self.find_request(request_id)
            ctx["request_id"] = request["id"]
            sample = self.db.get("samples", request["sample_id"])
            ctx["sample_code"] = sample["code"] if sample else None
            authorize("request.reveal", user, {"request": request})
            if request["status"] == "used":
                deny("ALREADY_USED")
            if request["status"] != "approved":
                deny("BAD_TRANSITION")
            stamp = now()
            spent = self.db.update_if(
                "requests", request["id"],
                {"status": "used", "used_at": stamp},
                "status = ?", ("approved",),
            )
            if not spent:
                deny("ALREADY_USED")
            person = self.db.get("persons", sample["person_id"])
            return {"fio": person["fio"], "request_id": request["id"], "used_at": stamp}

        return self.act(user, "request.reveal", {}, work)

    def list_audit(self, user):
        def work(ctx):
            authorize("audit.read", user)
            rows = []
            for row in self.db.by("audit"):
                actor = self.db.get("users", row["actor_id"])
                merged = dict(row)
                merged["actor_login"] = actor["login"] if actor else None
                rows.append(audit_dto(merged))
            return rows

        return self.act(user, "audit.read", {}, work)

    def handle(self, user, method, path, body=None):
        if user is None:
            deny("UNAUTHORIZED")
        body = body or {}

        if method == "GET" and path == "/api/samples":
            return self.list_samples(user)
        if method == "POST" and path == "/api/samples":
            return self.register(user, body)
        if method == "GET" and path == "/api/requests":
            return self.list_requests(user)
        if method == "GET" and path == "/api/audit":
            return self.list_audit(user)
        if method == "POST" and path == "/api/dev/fault":
            return {"audit_fail": self.db.set_fault(body.get("audit_fail"))}

        parts = [p for p in path.split("/") if p]
        if len(parts) >= 3 and parts[0] == "api" and parts[1] == "samples":
            code = unquote(parts[2])
            action = parts[3] if len(parts) > 3 else ""
            if method == "POST" and action == "accept":
                return self.accept(user, code, body)
            if method == "POST" and action == "result":
                return self.result(user, code, body)
            if method == "POST" and action == "approve":
                return self.approve(user, code)
            if method == "POST" and action == "requests":
                return self.create_request(user, code, body)

        if len(parts) >= 3 and parts[0] == "api" and parts[1] == "requests":
            try:
                request_id = int(parts[2])
            except ValueError:
                deny("NOT_FOUND")
            action = parts[3] if len(parts) > 3 else ""
            if method == "POST" and action == "decision":
                return self.decide(user, request_id, body)
            if method == "POST" and action == "reveal":
                return self.reveal(user, request_id)

        deny("NOT_FOUND")