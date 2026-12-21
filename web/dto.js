const SAMPLE_FIELDS = {
  operator: ["code", "seal", "status", "created_at"],
  lab: ["code", "seal", "status", "result"],
  officer: ["code", "status", "result", "approved_at"],
  approver: ["code", "status"],
  auditor: ["code", "status"]
};

const REQUEST_FIELDS = {
  officer: ["id", "sample_code", "status", "created_at", "decided_at", "used_at"],
  approver: ["id", "sample_code", "status", "created_at", "applicant_login"]
};

const AUDIT_FIELDS = ["ts", "actor_login", "actor_role", "action", "sample_code", "request_id", "outcome"];

function project(row, fields) {
  const out = {};
  for (const key of fields) {
    if (row[key] !== undefined) out[key] = row[key];
  }
  return out;
}

export function sampleDto(row, role) {
  return project(row, SAMPLE_FIELDS[role]);
}

export function requestDto(row, role) {
  return project(row, REQUEST_FIELDS[role]);
}

export function auditDto(row) {
  return project(row, AUDIT_FIELDS);
}