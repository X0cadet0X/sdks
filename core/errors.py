STATUS = {
    "UNAUTHORIZED": 401,
    "FORBIDDEN_ROLE": 403,
    "FORBIDDEN_OWNER": 403,
    "SELF_APPROVAL": 403,
    "NOT_FOUND": 404,
    "VALIDATION": 400,
    "BAD_TRANSITION": 409,
    "SEAL_MISMATCH": 409,
    "ALREADY_USED": 409,
    "CONFLICT": 409,
}


class Denied(Exception):
    def __init__(self, code, status=None, message=None):
        super().__init__(message or code)
        self.code = code
        self.status = status or STATUS.get(code, 400)


def deny(code):
    raise Denied(code)