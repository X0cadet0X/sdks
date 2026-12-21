import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PASSWORD = "demo1234"
BANNED = {"fio", "password", "pass", "reason", "value"}

PLAN = [
    {"id": "s01", "ac": "AC-01", "title": "регистрация: код уникален и не равен пломбе",
     "actor": "operator1", "method": "POST", "path": "/api/samples",
     "body": {"fio": "Проверкин Тест Тестович", "seal": "PA-1001"},
     "expect": 200, "capture": {"codeA": "code"}, "check": "code_ne_seal"},
    {"id": "s02", "ac": "AC-03", "title": "результат без приёма отклоняется",
     "actor": "lab1", "method": "POST", "path": "/api/samples/{codeA}/result",
     "body": {"value": "negative"}, "expect": 409, "expect_code": "BAD_TRANSITION"},
    {"id": "s03", "ac": "AC-16", "title": "несовпадение пломбы: приём отклонён",
     "method": "POST", "path": "/api/samples/{codeA}/accept",
     "body": {"seal": "WRONG-1"}, "expect": 409, "expect_code": "SEAL_MISMATCH"},
    {"id": "s04", "ac": "AC-02", "title": "приём по совпавшей пломбе",
     "method": "POST", "path": "/api/samples/{codeA}/accept",
     "body": {"seal": "PA-1001"}, "expect": 200},
    {"id": "s05", "ac": "AC-02", "title": "внесение результата",
     "method": "POST", "path": "/api/samples/{codeA}/result",
     "body": {"value": "negative"}, "expect": 200},
    {"id": "s06", "ac": "AC-13", "title": "заявка по неутверждённой пробе не создаётся",
     "actor": "officer1", "method": "POST", "path": "/api/samples/{codeA}/requests",
     "body": {"reason": "Ранняя подача заявки"}, "expect": 409, "expect_code": "BAD_TRANSITION"},
    {"id": "s07", "ac": "AC-02", "title": "утверждение результата",
     "method": "POST", "path": "/api/samples/{codeA}/approve", "body": {}, "expect": 200},
    {"id": "s08", "ac": "F-05", "title": "заявка создана",
     "method": "POST", "path": "/api/samples/{codeA}/requests",
     "body": {"reason": "Проверка соответствия протокола"}, "expect": 200, "capture": {"ridA": "id"}},
    {"id": "s09", "ac": "AC-12", "title": "вторая активная заявка отклонена",
     "method": "POST", "path": "/api/samples/{codeA}/requests",
     "body": {"reason": "Повторная активная заявка"}, "expect": 409, "expect_code": "CONFLICT"},
    {"id": "s10", "ac": "AC-11", "title": "автор не согласует свою заявку",
     "method": "POST", "path": "/api/requests/{ridA}/decision",
     "body": {"decision": "approve"}, "expect": 403, "expect_code": "FORBIDDEN_ROLE"},
    {"id": "s11", "ac": "AC-14", "title": "решение по чужой заявке без выдачи ФИО",
     "actor": "approver1", "method": "POST", "path": "/api/requests/{ridA}/decision",
     "body": {"decision": "approve"}, "expect": 200, "check": "absent_fio"},
    {"id": "s12", "ac": "AC-04", "title": "лаборатория по прямому адресу: отказ без ФИО",
     "actor": "lab1", "method": "POST", "path": "/api/requests/{ridA}/reveal",
     "body": {}, "expect": 403, "expect_code": "FORBIDDEN_ROLE", "check": "absent_fio"},
    {"id": "s13", "ac": "AC-07", "title": "первое раскрытие выдаёт ФИО",
     "actor": "officer1", "method": "POST", "path": "/api/requests/{ridA}/reveal",
     "body": {}, "expect": 200, "check": "present_fio"},
    {"id": "s14", "ac": "AC-07", "title": "повторное раскрытие отклонено",
     "method": "POST", "path": "/api/requests/{ridA}/reveal",
     "body": {}, "expect": 409, "expect_code": "ALREADY_USED", "check": "absent_fio"},
    {"id": "s15", "ac": "AC-08", "title": "подготовка второй пробы",
     "actor": "operator1", "method": "POST", "path": "/api/samples",
     "body": {"fio": "Второва Проверка Тестовна", "seal": "PB-1002"},
     "expect": 200, "capture": {"codeB": "code"}},
    {"id": "s16", "ac": "AC-08", "title": "приём второй пробы",
     "actor": "lab1", "method": "POST", "path": "/api/samples/{codeB}/accept",
     "body": {"seal": "PB-1002"}, "expect": 200},
    {"id": "s17", "ac": "AC-08", "title": "результат второй пробы",
     "method": "POST", "path": "/api/samples/{codeB}/result",
     "body": {"value": "atypical"}, "expect": 200},
    {"id": "s18", "ac": "AC-08", "title": "утверждение второй пробы",
     "actor": "officer1", "method": "POST", "path": "/api/samples/{codeB}/approve",
     "body": {}, "expect": 200},
    {"id": "s19", "ac": "AC-08", "title": "заявка по второй пробе",
     "method": "POST", "path": "/api/samples/{codeB}/requests",
     "body": {"reason": "Проверка атомарности раскрытия"}, "expect": 200, "capture": {"ridB": "id"}},
    {"id": "s20", "ac": "AC-08", "title": "согласование второй заявки",
     "actor": "approver1", "method": "POST", "path": "/api/requests/{ridB}/decision",
     "body": {"decision": "approve"}, "expect": 200},
    {"id": "s21", "ac": "AC-08", "title": "инъекция сбоя аудита включена",
     "actor": "officer1", "op": "fault", "value": True},
    {"id": "s22", "ac": "AC-08", "title": "сбой аудита: ФИО не выдано",
     "method": "POST", "path": "/api/requests/{ridB}/reveal",
     "body": {}, "expect_min": 400, "check": "absent_fio"},
    {"id": "s23", "ac": "AC-08", "title": "разрешение не израсходовано",
     "method": "GET", "path": "/api/requests", "check": "request_approved", "ref": "ridB"},
    {"id": "s24", "ac": "AC-08", "title": "инъекция сбоя выключена", "op": "fault", "value": False},
    {"id": "s25", "ac": "AC-09", "title": "два одновременных раскрытия: один успех",
     "op": "parallel", "path": "/api/requests/{ridB}/reveal", "check": "wins_one"},
    {"id": "s26", "ac": "AC-15", "title": "журнал без ФИО, паролей и текста причины",
     "actor": "auditor1", "method": "GET", "path": "/api/audit", "expect": 200, "check": "no_banned"},
]

DRIVER = """import { readFileSync } from "node:fs";
import { makeLocalTransport } from "./web/transport_local.js";

const plan = JSON.parse(readFileSync(process.argv[2], "utf8"));
const transport = makeLocalTransport();
const ctx = {};
const results = [];
const fmt = (s) => String(s).replace(/\\{(\\w+)\\}/g, (_, k) => ctx[k]);

for (const step of plan) {
  if (step.actor) {
    const auth = await transport.request("POST", "/api/session", { login: step.actor, password: step.password });
    if (auth.status !== 200) {
      results.push({ id: step.id, status: auth.status, body: auth.body, fatal: true });
      break;
    }
  }
  if (step.op === "fault") {
    const r = await transport.request("POST", "/api/dev/fault", { audit_fail: step.value });
    results.push({ id: step.id, status: r.status, body: r.body });
    continue;
  }
  if (step.op === "parallel") {
    const path = fmt(step.path);
    const pair = await Promise.all([
      transport.request("POST", path, {}),
      transport.request("POST", path, {})
    ]);
    results.push({ id: step.id, parallel: pair.map((r) => ({ status: r.status, body: r.body })) });
    continue;
  }
  const body = step.body === undefined ? undefined : JSON.parse(fmt(JSON.stringify(step.body)));
  const r = await transport.request(step.method, fmt(step.path), body);
  if (step.capture) {
    for (const [key, field] of Object.entries(step.capture)) ctx[key] = r.body ? r.body[field] : undefined;
  }
  results.push({ id: step.id, status: r.status, body: r.body });
}

process.stdout.write(JSON.stringify({ ctx, results }));
"""


def run_js(password):
    node = shutil.which("node")
    if not node:
        return None, "node не найден в PATH"
    with tempfile.TemporaryDirectory(prefix="sdks-parity-") as tmp:
        base = Path(tmp)
        shutil.copytree(ROOT / "web", base / "web")
        (base / "package.json").write_text(json.dumps({"type": "module"}), encoding="utf-8")
        (base / "driver.mjs").write_text(DRIVER, encoding="utf-8")
        plan = [dict(step, password=password) for step in PLAN]
        (base / "plan.json").write_text(json.dumps(plan, ensure_ascii=False), encoding="utf-8")
        proc = subprocess.run(
            [node, "driver.mjs", "plan.json"],
            cwd=base, capture_output=True, text=True, timeout=120
        )
        if proc.returncode != 0:
            return None, proc.stderr.strip() or "node завершился с ошибкой"
        try:
            return json.loads(proc.stdout), None
        except json.JSONDecodeError:
            return None, "не удалось разобрать ответ JS-ядра"


def run_http(base_url, password):
    token = None
    ctx = {}
    results = []

    def call(method, path, body):
        nonlocal token
        data = None if body is None or method == "GET" else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(base_url.rstrip("/") + path, data=data, method=method)
        req.add_header("Accept", "application/json")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("Authorization", "Bearer " + token)
        try:
            with urllib.request.urlopen(req, timeout=20) as res:
                return res.status, json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            raw = error.read().decode("utf-8")
            try:
                return error.code, json.loads(raw)
            except json.JSONDecodeError:
                return error.code, {"error": {"code": "BAD_RESPONSE", "message": raw[:200]}}
        except urllib.error.URLError as error:
            return 0, {"error": {"code": "NETWORK", "message": str(error.reason)}}

    def fmt(value):
        text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
        for key, item in ctx.items():
            text = text.replace("{" + key + "}", str(item))
        return text if isinstance(value, str) else json.loads(text)

    for step in PLAN:
        if step.get("actor"):
            status, body = call("POST", "/api/session", {"login": step["actor"], "password": password})
            if status != 200:
                results.append({"id": step["id"], "status": status, "body": body, "fatal": True})
                break
            token = body.get("token")
        if step.get("op") == "fault":
            status, body = call("POST", "/api/dev/fault", {"audit_fail": step["value"]})
            results.append({"id": step["id"], "status": status, "body": body})
            continue
        if step.get("op") == "parallel":
            path = fmt(step["path"])
            first = call("POST", path, {})
            second = call("POST", path, {})
            results.append({"id": step["id"], "parallel": [
                {"status": first[0], "body": first[1]},
                {"status": second[0], "body": second[1]}
            ]})
            continue
        body_arg = None if step.get("body") is None else fmt(step["body"])
        status, body = call(step["method"], fmt(step["path"]), body_arg)
        for key, field in (step.get("capture") or {}).items():
            ctx[key] = body.get(field) if isinstance(body, dict) else None
        results.append({"id": step["id"], "status": status, "body": body})
    return {"ctx": ctx, "results": results}, None


def verdict(step, record, ctx):
    if record is None:
        return False, "шаг не выполнен"
    if record.get("fatal"):
        return False, "вход не выполнен: " + json.dumps(record.get("body"), ensure_ascii=False)
    body = record.get("body")
    text = json.dumps(body, ensure_ascii=False)

    if step.get("op") == "fault":
        return record.get("status") == 200, f"статус {record.get('status')}"
    if "expect" in step and record.get("status") != step["expect"]:
        return False, f"ожидался {step['expect']}, получен {record.get('status')}"
    if "expect_min" in step and record.get("status", 0) < step["expect_min"]:
        return False, f"ожидался отказ >= {step['expect_min']}, получен {record.get('status')}"
    if "expect_code" in step:
        code = (body or {}).get("error", {}).get("code") if isinstance(body, dict) else None
        if code != step["expect_code"]:
            return False, f"ожидался код {step['expect_code']}, получен {code}"

    check = step.get("check")
    if check == "code_ne_seal":
        good = isinstance(body, dict) and bool(body.get("code")) and body["code"] != body.get("seal") and len(body["code"]) >= 6
        return good, f"код {body.get('code')} против пломбы {body.get('seal')}"
    if check == "absent_fio":
        return '"fio"' not in text, "поле fio отсутствует" if '"fio"' not in text else "поле fio найдено"
    if check == "present_fio":
        return isinstance(body, dict) and bool(body.get("fio")), "ФИО выдано однократно"
    if check == "no_banned":
        if not isinstance(body, list):
            return False, "журнал не получен списком"
        keys = set()
        for row in body:
            keys.update(row.keys())
        found = sorted(keys & BANNED)
        return not found and bool(body), "запрещённые поля: " + (", ".join(found) or "нет")
    if check == "request_approved":
        if not isinstance(body, list):
            return False, "список заявок не получен"
        target = ctx.get(step["ref"])
        row = next((r for r in body if r.get("id") == target), None)
        good = bool(row) and row.get("status") == "approved"
        return good, f"заявка #{target}: {row.get('status') if row else 'не найдена'}"
    if check == "wins_one":
        pair = record.get("parallel") or []
        wins = sum(1 for r in pair if r.get("status") == 200)
        codes = " / ".join("200" if r.get("status") == 200 else str(r.get("body", {}).get("error", {}).get("code")) for r in pair)
        return wins == 1, f"успехов {wins}: {codes}"
    return True, f"статус {record.get('status')}"


def report(name, transcript):
    if transcript is None:
        print(f"\n{name}: недоступен")
        return 0, 0
    ctx = transcript.get("ctx", {})
    by_id = {r["id"]: r for r in transcript.get("results", [])}
    passed = failed = 0
    print(f"\n{name}")
    print(f"{'шаг':<6}{'AC':<8}{'итог':<8}проверка")
    for step in PLAN:
        ok, detail = verdict(step, by_id.get(step["id"]), ctx)
        mark = "PASS" if ok else "FAIL"
        passed += int(ok)
        failed += int(not ok)
        print(f"{step['id']:<6}{step['ac']:<8}{mark:<8}{step['title']} · {detail}")
    return passed, failed


def main():
    parser = argparse.ArgumentParser(description="Прогон сценариев против ядер стенда")
    parser.add_argument("--http", default=None, help="базовый адрес запущенного сервера, например http://127.0.0.1:8765")
    parser.add_argument("--password", default=PASSWORD)
    parser.add_argument("--json", default=None, help="сохранить транскрипт в файл")
    args = parser.parse_args()

    js, js_error = run_js(args.password)
    if js_error:
        print(f"JS-ядро: {js_error}")

    jp, jf = report("JS-ядро · браузерный режим", js)

    hp = hf = 0
    if args.http:
        http, http_error = run_http(args.http, args.password)
        if http_error:
            print(f"HTTP-ядро: {http_error}")
        hp, hf = report("HTTP-ядро · серверный режим", http)
        if args.json:
            out = Path(args.json)
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(json.dumps({"js": js, "http": http}, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"\nтранскрипт: {out}")
    elif args.json:
        out = Path(args.json)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({"js": js, "http": None}, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\nтранскрипт: {out}")

    print(f"\nитого: PASS {jp + hp}, FAIL {jf + hf}")
    if js is None:
        return 2
    return 1 if (jf + hf) else 0


if __name__ == "__main__":
    sys.exit(main())