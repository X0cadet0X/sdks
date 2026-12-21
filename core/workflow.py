from core.errors import deny

SAMPLE_STATUSES = ("registered", "accepted", "resulted", "approved")
REQUEST_STATUSES = ("pending", "approved", "rejected", "used")
RESULT_VALUES = ("negative", "positive", "atypical", "invalid")
DECISIONS = ("approve", "reject")


def require_sample_status(sample, expected):
    if sample["status"] != expected:
        deny("BAD_TRANSITION")


def require_result_value(value):
    if value not in RESULT_VALUES:
        deny("VALIDATION")


def require_decision(decision):
    if decision not in DECISIONS:
        deny("VALIDATION")