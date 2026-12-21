import sqlite3
import threading
from pathlib import Path


class StorageError(Exception):
    def __init__(self, code, status, message):
        super().__init__(message)
        self.code = code
        self.status = status


def classify(error):
    text = str(error)
    if "UNIQUE constraint failed" in text:
        return StorageError("CONFLICT", 409, text)
    return StorageError("VALIDATION", 400, text)


class UnitOfWork:
    def __init__(self, path, schema_path=None):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.conn = sqlite3.connect(str(self.path), isolation_level=None, timeout=15, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")
        self.conn.execute("PRAGMA journal_mode = WAL")
        self.conn.execute("PRAGMA busy_timeout = 15000")
        self.fault_audit = False
        if schema_path:
            self.apply_schema(schema_path)

    def apply_schema(self, schema_path):
        with self.lock:
            self.conn.executescript(Path(schema_path).read_text(encoding="utf-8"))

    def close(self):
        with self.lock:
            self.conn.close()

    def run(self, fn):
        with self.lock:
            self.conn.execute("BEGIN IMMEDIATE")
            try:
                out = fn()
                self.conn.execute("COMMIT")
                return out
            except Exception:
                self.conn.execute("ROLLBACK")
                raise

    def rows(self, sql, params=()):
        with self.lock:
            return [dict(r) for r in self.conn.execute(sql, params).fetchall()]

    def get(self, table, row_id):
        with self.lock:
            found = self.conn.execute(f"SELECT * FROM {table} WHERE id = ?", (row_id,)).fetchone()
            return dict(found) if found else None

    def one(self, table, where):
        clause = " AND ".join(f"{k} = ?" for k in where)
        with self.lock:
            found = self.conn.execute(f"SELECT * FROM {table} WHERE {clause} LIMIT 1", tuple(where.values())).fetchone()
            return dict(found) if found else None

    def by(self, table, where=None):
        if not where:
            return self.rows(f"SELECT * FROM {table} ORDER BY id")
        clause = " AND ".join(f"{k} = ?" for k in where)
        return self.rows(f"SELECT * FROM {table} WHERE {clause} ORDER BY id", tuple(where.values()))

    def count(self, table):
        with self.lock:
            return self.conn.execute(f"SELECT COUNT(*) AS n FROM {table}").fetchone()["n"]

    def insert(self, table, row):
        columns = ", ".join(row.keys())
        marks = ", ".join("?" for _ in row)
        with self.lock:
            try:
                cur = self.conn.execute(f"INSERT INTO {table} ({columns}) VALUES ({marks})", tuple(row.values()))
            except sqlite3.IntegrityError as error:
                raise classify(error) from error
            return self.get(table, cur.lastrowid)

    def update(self, table, row_id, patch):
        sets = ", ".join(f"{k} = ?" for k in patch)
        with self.lock:
            try:
                cur = self.conn.execute(f"UPDATE {table} SET {sets} WHERE id = ?", (*patch.values(), row_id))
            except sqlite3.IntegrityError as error:
                raise classify(error) from error
            if cur.rowcount != 1:
                raise StorageError("NOT_FOUND", 404, "запись не найдена")
            return self.get(table, row_id)

    def update_if(self, table, row_id, patch, where, params=()):
        sets = ", ".join(f"{k} = ?" for k in patch)
        with self.lock:
            try:
                cur = self.conn.execute(
                    f"UPDATE {table} SET {sets} WHERE id = ? AND {where}",
                    (*patch.values(), row_id, *params),
                )
            except sqlite3.IntegrityError as error:
                raise classify(error) from error
            return cur.rowcount == 1

    def set_fault(self, value):
        with self.lock:
            self.fault_audit = bool(value)
            return self.fault_audit

    def fault(self):
        with self.lock:
            return self.fault_audit

    def reset(self):
        with self.lock:
            for table in ("audit", "requests", "results", "samples", "persons", "users"):
                self.conn.execute(f"DELETE FROM {table}")
            self.conn.execute("DELETE FROM sqlite_sequence")
            self.fault_audit = False
    def reset(self):
        with self.lock:
            for table in ("audit", "requests", "results", "samples", "persons", "users"):
                self.conn.execute(f"DELETE FROM {table}")
            exists = self.conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'"
            ).fetchone()
            if exists:
                self.conn.execute("DELETE FROM sqlite_sequence")
            self.fault_audit = False