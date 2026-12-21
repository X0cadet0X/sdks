import { authorize } from "./policy.js";
import { sampleDto, requestDto, auditDto } from "./dto.js";
import { requireSampleStatus, requireResultValue } from "./workflow.js";
import { deny } from "./errors.js";
import { digest } from "./storage.js";

export function createCore(storage) {
  const sessions = new Map();
  let counter = 0;

  function now() {
    return new Date().toISOString();
  }

  function currentUser(token) {
    const id = sessions.get(token);
    if (!id) deny("UNAUTHORIZED");
    const user = storage.get("users", id);
    if (!user) deny("UNAUTHORIZED");
    return user;
  }

  function audit(user, action, sampleCode, requestId, outcome) {
    if (storage.fault() && action === "request.reveal" && outcome === "ok") {
      const error = new Error("audit write failed");
      error.code = "CONFLICT";
      error.status = 500;
      throw error;
    }
    storage.insert("audit", {
      ts: now(),
      actor_id: user.id,
      actor_role: user.role,
      action,
      sample_code: sampleCode || null,
      request_id: requestId || null,
      outcome
    });
  }

  function act(user, action, ctx, fn) {
    try {
      return storage.run(() => {
        const out = fn(ctx);
        audit(user, action, ctx.sampleCode, ctx.requestId, "ok");
        return out;
      });
    } catch (error) {
      if (error.code) {
        try {
          audit(user, action, ctx.sampleCode, ctx.requestId, "denied");
        } catch {}
      }
      throw error;
    }
  }

  function findSample(code) {
    const sample = storage.one("samples", s => s.code === code);
    if (!sample) deny("NOT_FOUND");
    return sample;
  }

  function findRequest(id) {
    const request = storage.get("requests", id);
    if (!request) deny("NOT_FOUND");
    return request;
  }

  function nextCode() {
    let n = storage.by("samples", () => true).length + 1;
    let code;
    do {
      code = "S-" + new Date().getFullYear() + "-" + String(n).padStart(4, "0");
      n++;
    } while (storage.one("samples", s => s.code === code));
    return code;
  }

  function requestView(r) {
    const sample = storage.get("samples", r.sample_id);
    const applicant = storage.get("users", r.applicant_id);
    return { ...r, sample_code: sample ? sample.code : null, applicant_login: applicant ? applicant.login : null };
  }

  function login(body) {
    const name = String(body.login || "").trim();
    const password = String(body.password || "");
    const user = storage.one("users", u => u.login === name);
    if (!user || user.pass !== digest(password)) deny("UNAUTHORIZED");
    const token = "t" + ++counter + "-" + Math.random().toString(36).slice(2);
    sessions.set(token, user.id);
    return { token, login: user.login, role: user.role };
  }

  function listSamples(user) {
    return act(user, "sample.list", {}, () => {
      authorize("sample.list", user);
      return storage.by("samples", () => true).map(s => {
        const result = storage.one("results", r => r.sample_id === s.id);
        return sampleDto({ ...s, result: result ? result.value : null, approved_at: result ? result.approved_at : null }, user.role);
      });
    });
  }

  function register(user, body) {
    return act(user, "sample.register", {}, ctx => {
      authorize("sample.register", user);
      const fio = String(body.fio || "").trim();
      const seal = String(body.seal || "").trim();
      if (fio.length < 5 || seal.length < 4) deny("VALIDATION");
      const person = storage.insert("persons", { fio });
      const sample = storage.insert("samples", {
        code: nextCode(),
        seal,
        person_id: person.id,
        status: "registered",
        created_by: user.id,
        created_at: now()
      });
      ctx.sampleCode = sample.code;
      return { code: sample.code, seal: sample.seal, status: sample.status, created_at: sample.created_at };
    });
  }

  function accept(user, code, body) {
    return act(user, "sample.accept", { sampleCode: code }, () => {
      authorize("sample.accept", user);
      const sample = findSample(code);
      if (String(body.seal || "").trim() !== sample.seal) deny("SEAL_MISMATCH");
      requireSampleStatus(sample, "registered");
      storage.update("samples", sample.id, { status: "accepted" });
      return { code: sample.code, status: "accepted" };
    });
  }

  function result(user, code, body) {
    return act(user, "sample.result", { sampleCode: code }, () => {
      authorize("sample.result", user);
      const sample = findSample(code);
      requireSampleStatus(sample, "accepted");
      requireResultValue(body.value);
      storage.insert("results", {
        sample_id: sample.id,
        value: body.value,
        entered_by: user.id,
        entered_at: now(),
        approved_by: null,
        approved_at: null
      });
      storage.update("samples", sample.id, { status: "resulted" });
      return { code: sample.code, status: "resulted", result: body.value };
    });
  }

  function approve(user, code) {
    return act(user, "sample.approve", { sampleCode: code }, () => {
      authorize("sample.approve", user);
      const sample = findSample(code);
      requireSampleStatus(sample, "resulted");
      const row = storage.one("results", r => r.sample_id === sample.id);
      if (!row) deny("BAD_TRANSITION");
      const ts = now();
      storage.update("results", row.id, { approved_by: user.id, approved_at: ts });
      storage.update("samples", sample.id, { status: "approved" });
      return { code: sample.code, status: "approved", approved_at: ts };
    });
  }

  function createRequest(user, code, body) {
    return act(user, "request.create", { sampleCode: code }, ctx => {
      const sample = findSample(code);
      authorize("request.create", user, { sample });
      const reason = String(body.reason || "").trim();
      if (reason.length < 10) deny("VALIDATION");
      const request = storage.insert("requests", {
        sample_id: sample.id,
        applicant_id: user.id,
        reason,
        status: "pending",
        created_at: now(),
        decided_by: null,
        decided_at: null,
        used_at: null
      });
      ctx.requestId = request.id;
      return { id: request.id, sample_code: sample.code, status: "pending", created_at: request.created_at };
    });
  }

  function listRequests(user) {
    return act(user, "request.list", {}, () => {
      authorize("request.list", user);
      const rows = storage.by("requests", r => user.role === "officer" ? r.applicant_id === user.id : r.applicant_id !== user.id);
      return rows.map(r => requestDto(requestView(r), user.role));
    });
  }

  function decide(user, id, body) {
    return act(user, "request.decide", { requestId: id }, ctx => {
      const request = findRequest(id);
      const sample = storage.get("samples", request.sample_id);
      ctx.sampleCode = sample ? sample.code : null;
      authorize("request.decide", user, { request });
      if (!["approve", "reject"].includes(body.decision)) deny("VALIDATION");
      const status = body.decision === "approve" ? "approved" : "rejected";
      const ts = now();
      storage.update("requests", request.id, { status, decided_by: user.id, decided_at: ts });
      return { id: request.id, status, decided_at: ts };
    });
  }

  function reveal(user, id) {
    return act(user, "request.reveal", { requestId: id }, ctx => {
      const request = findRequest(id);
      const sample = storage.get("samples", request.sample_id);
      ctx.sampleCode = sample ? sample.code : null;
      authorize("request.reveal", user, { request });
      if (request.status === "used") deny("ALREADY_USED");
      if (request.status !== "approved") deny("BAD_TRANSITION");
      const ts = now();
      const spent = storage.updateIf("requests", request.id, { status: "used", used_at: ts }, r => r.status === "approved");
      if (!spent) deny("ALREADY_USED");
      const person = storage.get("persons", sample.person_id);
      return { fio: person.fio, request_id: request.id, used_at: ts };
    });
  }

  function listAudit(user) {
    return act(user, "audit.read", {}, () => {
      authorize("audit.read", user);
      return storage.by("audit", () => true).map(a => {
        const actor = storage.get("users", a.actor_id);
        return auditDto({ ...a, actor_login: actor ? actor.login : null });
      });
    });
  }

  function handle(token, method, path, body = {}) {
    if (method === "POST" && path === "/api/session") return login(body);
    const user = currentUser(token);
    if (method === "DELETE" && path === "/api/session") {
      sessions.delete(token);
      return { ok: true };
    }
    if (method === "GET" && path === "/api/samples") return listSamples(user);
    if (method === "POST" && path === "/api/samples") return register(user, body);
    if (method === "GET" && path === "/api/requests") return listRequests(user);
    if (method === "GET" && path === "/api/audit") return listAudit(user);
    if (method === "POST" && path === "/api/dev/fault") {
      storage.setFault(body.audit_fail);
      return { audit_fail: storage.fault() };
    }
    const parts = path.split("/").filter(Boolean);
    if (parts[0] === "api" && parts[1] === "samples" && parts[2]) {
      const code = decodeURIComponent(parts[2]);
      if (method === "POST" && parts[3] === "accept") return accept(user, code, body);
      if (method === "POST" && parts[3] === "result") return result(user, code, body);
      if (method === "POST" && parts[3] === "approve") return approve(user, code);
      if (method === "POST" && parts[3] === "requests") return createRequest(user, code, body);
    }
    if (parts[0] === "api" && parts[1] === "requests" && parts[2]) {
      const id = Number(parts[2]);
      if (method === "POST" && parts[3] === "decision") return decide(user, id, body);
      if (method === "POST" && parts[3] === "reveal") return reveal(user, id);
    }
    deny("NOT_FOUND");
  }

  return { handle };
}