import argparse
import json
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from adapters.db_sqlite import UnitOfWork
from adapters.seed import seed
from app.routes import Router
from app.session import Sessions

FROZEN = getattr(sys, "frozen", False)
BUNDLE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1]))
DATA = Path.home() / ".sdks" if FROZEN else BUNDLE
UI = BUNDLE / "ui"
WEB = BUNDLE / "web"
SCHEMA = BUNDLE / "adapters" / "schema.sql"

TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
}

MARK = '<script type="module" src="app.js"></script>'
INJECT = '<script>window.SDKS_TRANSPORT="http";</script>\n' + MARK


class Handler(BaseHTTPRequestHandler):
    router = None
    protocol_version = "HTTP/1.1"
    server_version = "sdks"
    sys_version = ""

    def log_message(self, fmt, *args):
        pass

    def send_bytes(self, status, payload, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def send_json(self, status, data):
        self.send_bytes(status, json.dumps(data, ensure_ascii=False).encode("utf-8"), TYPES[".json"])

    def read_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        raw = self.rfile.read(length)
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return {}
        return parsed if isinstance(parsed, dict) else {}

    def api(self, method):
        body = self.read_body() if method in ("POST", "PUT", "PATCH") else {}
        try:
            status, data = self.router.dispatch(method, self.path, self.headers, body)
        except Exception as error:
            code = getattr(error, "code", None)
            if code:
                self.send_json(getattr(error, "status", 400), {"error": {"code": code, "message": str(error)}})
            else:
                self.send_json(500, {"error": {"code": "CONFLICT", "message": "внутренняя ошибка стенда"}})
            return
        self.send_json(status, data)

    def static(self):
        path = urlparse(self.path).path
        if path in ("/", "/index.html"):
            self.send_response(302)
            self.send_header("Location", "/ui/")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if path in ("/ui", "/ui/"):
            target = UI / "index.html"
        elif path.startswith("/ui/"):
            target = (UI / path[4:]).resolve()
        elif path.startswith("/web/"):
            target = (WEB / path[5:]).resolve()
        else:
            self.send_json(404, {"error": {"code": "NOT_FOUND", "message": "нет такого ресурса"}})
            return

        allowed = (UI.resolve(), WEB.resolve())
        if not any(str(target).startswith(str(root)) for root in allowed) or not target.is_file():
            self.send_json(404, {"error": {"code": "NOT_FOUND", "message": "нет такого ресурса"}})
            return

        payload = target.read_bytes()
        if target.name == "index.html":
            payload = payload.decode("utf-8").replace(MARK, INJECT).encode("utf-8")
        self.send_bytes(200, payload, TYPES.get(target.suffix, "application/octet-stream"))

    def do_GET(self):
        if urlparse(self.path).path.startswith("/api/"):
            self.api("GET")
        else:
            self.static()

    def do_HEAD(self):
        self.do_GET()

    def do_POST(self):
        self.api("POST")

    def do_DELETE(self):
        self.api("DELETE")


def main():
    parser = argparse.ArgumentParser(description="Локальный сервер учебного стенда СДКС")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--db", default=None)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    if args.host not in ("127.0.0.1", "localhost"):
        print("стенд слушает только локальный адрес, внешний доступ не предусмотрен")
        return 1

    db_path = Path(args.db) if args.db else DATA / "var" / "demo.db"
    if not db_path.is_absolute():
        db_path = DATA / db_path

    db = UnitOfWork(db_path, SCHEMA)
    report = db.run(lambda: seed(db))

    Handler.router = Router(db, Sessions(db))
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    url = f"http://{args.host}:{httpd.server_address[1]}/ui/"

    print(f"база: {db_path}")
    print(f"проб: {report['samples']}, журнал: {db.count('audit')}")
    print(f"стенд: {url}")
    print("остановка: Ctrl+C")

    if not args.no_browser:
        threading.Timer(0.7, lambda: webbrowser.open(url)).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nстенд остановлен")
    finally:
        httpd.server_close()
        db.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())