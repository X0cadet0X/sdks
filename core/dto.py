SAMPLE_FIELDS = {
    "operator": ("code", "seal", "status", "created_at"),
    "lab": ("code", "seal", "status", "result"),
    "officer": ("code", "status", "result", "approved_at"),
    "approver": ("code", "status"),
    "auditor": ("code", "status"),
}

REQUEST_FIELDS = {
    "officer": ("id", "sample_code", "status", "created_at", "decided_at", "used_at"),
    "approver": ("id", "sample_code", "status", "created_at", "applicant_login"),
}

AUDIT_FIELDS = ("ts", "actor_login", "actor_role", "action", "sample_code", "request_id", "outcome")


def project(row, fields):
    return {key: row[key] for key in fields if key in row}


def sample_dto(row, role):
    return project(row, SAMPLE_FIELDS[role])


def request_dto(row, role):
    return project(row, REQUEST_FIELDS[role])


def audit_dto(row):
    return project(row, AUDIT_FIELDS)