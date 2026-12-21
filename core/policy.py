from core.errors import deny

CHECKS = {
    "sample_approved": lambda u, c: c["sample"]["status"] == "approved",
    "request_pending": lambda u, c: c["request"]["status"] == "pending",
    "request_approved": lambda u, c: c["request"]["status"] == "approved",
    "own_request": lambda u, c: c["request"]["applicant_id"] == u["id"],
    "foreign_request": lambda u, c: c["request"]["applicant_id"] != u["id"],
}

CONDITION_ERROR = {
    "sample_approved": "BAD_TRANSITION",
    "request_pending": "BAD_TRANSITION",
    "request_approved": "BAD_TRANSITION",
    "own_request": "FORBIDDEN_OWNER",
    "foreign_request": "SELF_APPROVAL",
}

POLICY = {
    "sample.list": {"roles": {"operator", "lab", "officer", "approver", "auditor"}, "conditions": ()},
    "sample.register": {"roles": {"operator"}, "conditions": ()},
    "sample.accept": {"roles": {"lab"}, "conditions": ()},
    "sample.result": {"roles": {"lab"}, "conditions": ()},
    "sample.approve": {"roles": {"officer"}, "conditions": ()},
    "request.create": {"roles": {"officer"}, "conditions": ("sample_approved",)},
    "request.list": {"roles": {"officer", "approver"}, "conditions": ()},
    "request.decide": {"roles": {"approver"}, "conditions": ("foreign_request", "request_pending")},
    "request.reveal": {"roles": {"officer"}, "conditions": ("own_request",)},
    "audit.read": {"roles": {"auditor"}, "conditions": ()},
}


def authorize(action, user, ctx=None):
    rule = POLICY.get(action)
    if not rule or user["role"] not in rule["roles"]:
        deny("FORBIDDEN_ROLE")
    for name in rule["conditions"]:
        if not CHECKS[name](user, ctx or {}):
            deny(CONDITION_ERROR[name])