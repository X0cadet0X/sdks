import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

CHECKS = [
    {"id": "AC-05", "req": "D-01", "file": "tests/sql/ac05_duplicate_code.sql",
     "title": "дубль кода пробы отклоняется базой",
     "expect": "UNIQUE constraint failed: samples.code"},
    {"id": "AC-06", "req": "D-02", "file": "tests/sql/ac06_orphan_result.sql",
     "title": "результат для несуществующей пробы отклоняется базой",
     "expect": "FOREIGN KEY constraint failed"},
    {"id": "AC-12", "req": "D-06", "file": "tests/sql/ac12_active_request.sql",
     "title": "вторая активная заявка на пробу отклоняется базой",
     "expect": "UNIQUE constraint failed: requests.sample_id"},
]


def run_check(conn, check):
    path = ROOT / check["file"]
    if not path.is_file():
        return False, "нет файла проверки"
    sql = path.read_text(encoding="utf-8").strip()
    conn.execute("BEGIN")
    outcome = None
    try:
        conn.execute(sql)
        outcome = (False, "запись прошла, ограничение не сработало")
    except sqlite3.IntegrityError as error:
        text = str(error)
        outcome = (check["expect"] in text, text)
    except sqlite3.Error as error:
        outcome = (False, str(error))
    finally:
        conn.execute("ROLLBACK")
    return outcome


def main():
    parser = argparse.ArgumentParser(description="Проверки уровня базы отдельно от сервера")
    parser.add_argument("--db", default="var/demo.db")
    args = parser.parse_args()

    db_path = Path(args.db)
    if not db_path.is_absolute():
        db_path = ROOT / db_path
    if not db_path.is_file():
        print(f"база не найдена: {db_path}")
        return 2

    conn = sqlite3.connect(str(db_path), isolation_level=None)
    conn.execute("PRAGMA foreign_keys = ON")
    samples = conn.execute("SELECT COUNT(*) FROM samples").fetchone()[0]
    if not samples:
        print("база пустая, сначала выполни python -m adapters.seed var/demo.db")
        conn.close()
        return 2

    print(f"база: {db_path}")
    print(f"проб в базе: {samples}")
    print(f"\n{'ID':<8}{'треб.':<8}{'итог':<8}проверка")
    passed = failed = 0
    for check in CHECKS:
        ok, detail = run_check(conn, check)
        passed += int(ok)
        failed += int(not ok)
        print(f"{check['id']:<8}{check['req']:<8}{'PASS' if ok else 'FAIL':<8}{check['title']} · {detail}")

    after = conn.execute("SELECT COUNT(*) FROM samples").fetchone()[0]
    conn.close()
    print(f"\nитого: PASS {passed}, FAIL {failed}")
    print(f"проб после проверок: {after} (данные не изменены)")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())