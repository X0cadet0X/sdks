import hashlib
import hmac
import secrets
import threading

from core.errors import deny

ROUNDS = 120000
DUMMY_SALT = "00000000"


def hash_password(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), ROUNDS).hex()


class Sessions:
    def __init__(self, db):
        self.db = db
        self.tokens = {}
        self.lock = threading.Lock()

    def login(self, body):
        login = str(body.get("login") or "").strip()
        password = str(body.get("password") or "")
        user = self.db.one("users", {"login": login})
        salt = user["salt"] if user else DUMMY_SALT
        candidate = hash_password(password, salt)
        if not user or not hmac.compare_digest(candidate, user["pass_hash"]):
            deny("UNAUTHORIZED")
        token = secrets.token_urlsafe(24)
        with self.lock:
            self.tokens[token] = user["id"]
        return {"token": token, "login": user["login"], "role": user["role"]}

    def user(self, token):
        if not token:
            return None
        with self.lock:
            user_id = self.tokens.get(token)
        if not user_id:
            return None
        return self.db.get("users", user_id)

    def logout(self, token):
        with self.lock:
            self.tokens.pop(token, None)
        return {"ok": True}