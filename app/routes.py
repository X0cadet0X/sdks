from urllib.parse import urlparse

from core.errors import deny
from core.services import Core


def bearer(headers):
    raw = headers.get("Authorization") or ""
    if raw.startswith("Bearer "):
        return raw[7:].strip()
    return None


class Router:
    def __init__(self, db, sessions):
        self.db = db
        self.sessions = sessions
        self.core = Core(db)

    def dispatch(self, method, raw_path, headers, body):
        path = urlparse(raw_path).path
        if method == "POST" and path == "/api/session":
            return 200, self.sessions.login(body)

        token = bearer(headers)
        user = self.sessions.user(token)

        if method == "DELETE" and path == "/api/session":
            if user is None:
                deny("UNAUTHORIZED")
            return 200, self.sessions.logout(token)

        return 200, self.core.handle(user, method, path, body)