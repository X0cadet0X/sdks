import argparse
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path

from adapters.db_sqlite import UnitOfWork

PASSWORD = "demo1234"
SCHEMA = Path(__file__).resolve().parent / "schema.sql"

ACCOUNTS = [
    ("operator1", "operator"),
    ("lab1", "lab"),
    ("officer1", "officer"),
    ("officer2", "officer"),
    ("approver1", "approver"),
    ("auditor1", "auditor"),
]

PEOPLE = [
    "Иванов Тест Тестович",
    "Петрова Проба Тестовна",
    "Сидоров Стенд Стендович",
    "Кузнецова Демо Демовна",
    "Смирнов Фиктив Фиктивович",
    "Волкова Учебная Учебновна",
    "Морозов Синтетик Синтетикович",
    "Лебедева Модель Модельевна",
]

SEALS = ["SL-4101", "SL-4102", "SL-4103", "SL-4104", "SL-4105", "SL-4106", "SL-4107", "SL-4108"]
VALUES = ["negative", "negative", "atypical", "positive", "negative", "invalid", "negative", "positive"]
REASONS = {
    3: "Сверка результата с актом отбора",
    4: "Проверка соответствия протокола анализа",
    5: "Аудит цепочки хранения пробы",
    6: "Повторная сверка по запросу комиссии",
    7: "Сверка с актом отбора пробы",
}


def hash_password(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120000).hex()


def make_users(db):
    users = {}
    for login, role in ACCOUNTS:
        salt = secrets.token_hex(8)
        row = db.insert("users", {"login": login, "pass_hash": hash_password(PASSWORD, salt), "salt": salt, "role": role})
        users[login] = row
    return users


class Clock:
    def __init__(self):
        self.moment = datetime.now(timezone.utc).replace(microsecond=0) - timedelta(hours=6)

    def tick(self):
        self.moment += timedelta(seconds=37)
        return self.moment.isoformat().replace("+00:00", "Z")


def seed(db):
    if db.count("users"):
        return {"users": db.count("users"), "samples": db.count("samples"), "skipped": True}

    users = make_users(db)
    clock = Clock()

    def log(login, action, code=None, request_id=None, outcome="ok"):
        actor = users[login]
        db.insert("audit", {
            "ts": clock.tick(),
            "actor_id": actor["id"],
            "actor_role": actor["role"],
            "action": action,
            "sample_code": code,
            "request_id": request_id,
            "outcome": outcome,
        })

    samples = []
    for index in range(8):
        person = db.insert("persons", {"fio": PEOPLE[index]})
        code = f"S-{datetime.now().year}-{index + 1:04d}"
        sample = db.insert("samples", {
            "code": code,
            "seal": SEALS[index],
            "person_id": person["id"],
            "status": "registered",
            "created_by": users["operator1"]["id"],
            "created_at": clock.tick(),
        })
        samples.append(sample)
        log("operator1", "sample.register", code)

    for index in range(1, 8):
        db.update("samples", samples[index]["id"], {"status": "accepted"})
        log("lab1", "sample.accept", samples[index]["code"])

    for index in range(2, 8):
        db.insert("results", {
            "sample_id": samples[index]["id"],
            "value": VALUES[index],
            "entered_by": users["lab1"]["id"],
            "entered_at": clock.tick(),
            "approved_by": None,
            "approved_at": None,
        })
        db.update("samples", samples[index]["id"], {"status": "resulted"})
        log("lab1", "sample.result", samples[index]["code"])

    for index in range(3, 8):
        result = db.one("results", {"sample_id": samples[index]["id"]})
        stamp = clock.tick()
        db.update("results", result["id"], {"approved_by": users["officer1"]["id"], "approved_at": stamp})
        db.update("samples", samples[index]["id"], {"status": "approved"})
        log("officer1", "sample.approve", samples[index]["code"])

    requests = {}
    for index, applicant in ((3, "officer1"), (4, "officer1"), (5, "officer1"), (6, "officer1"), (7, "officer2")):
        request = db.insert("requests", {
            "sample_id": samples[index]["id"],
            "applicant_id": users[applicant]["id"],
            "reason": REASONS[index],
            "status": "pending",
            "created_at": clock.tick(),
            "decided_by": None,
            "decided_at": None,
            "used_at": None,
        })
        requests[index] = request
        log(applicant, "request.create", samples[index]["code"], request["id"])

    for index, decision in ((4, "approved"), (5, "approved"), (6, "rejected"), (7, "approved")):
        stamp = clock.tick()
        db.update("requests", requests[index]["id"], {
            "status": decision,
            "decided_by": users["approver1"]["id"],
            "decided_at": stamp,
        })
        log("approver1", "request.decide", samples[index]["code"], requests[index]["id"])

    spent = clock.tick()
    db.update("requests", requests[5]["id"], {"status": "used", "used_at": spent})
    log("officer1", "request.reveal", samples[5]["code"], requests[5]["id"])

    return {
        "users": db.count("users"),
        "samples": db.count("samples"),
        "results": db.count("results"),
        "requests": db.count("requests"),
        "audit": db.count("audit"),
        "skipped": False,
    }


def main():
    parser = argparse.ArgumentParser(description="Схема и вымышленный набор данных стенда")
    parser.add_argument("db", nargs="?", default="var/demo.db")
    parser.add_argument("--fresh", action="store_true")
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1]
    db_path = Path(args.db)
    if not db_path.is_absolute():
        db_path = root / db_path

    db = UnitOfWork(db_path, SCHEMA)
    try:
        if args.fresh:
            db.reset()
        report = db.run(lambda: seed(db))
    finally:
        db.close()

    print(f"база: {db_path}")
    for key, value in report.items():
        print(f"  {key}: {value}")
    print("все ФИО, коды и пломбы вымышленные")


if __name__ == "__main__":
    main()