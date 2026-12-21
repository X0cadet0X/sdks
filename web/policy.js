import { deny } from "./errors.js";

const CHECKS = {
  sample_approved: (u, c) => c.sample.status === "approved",
  request_pending: (u, c) => c.request.status === "pending",
  request_approved: (u, c) => c.request.status === "approved",
  own_request: (u, c) => c.request.applicant_id === u.id,
  foreign_request: (u, c) => c.request.applicant_id !== u.id
};

const CONDITION_ERROR = {
  sample_approved: "BAD_TRANSITION",
  request_pending: "BAD_TRANSITION",
  request_approved: "BAD_TRANSITION",
  own_request: "FORBIDDEN_OWNER",
  foreign_request: "SELF_APPROVAL"
};

const POLICY = {
  "sample.list": { roles: ["operator", "lab", "officer", "approver", "auditor"], conditions: [] },
  "sample.register": { roles: ["operator"], conditions: [] },
  "sample.accept": { roles: ["lab"], conditions: [] },
  "sample.result": { roles: ["lab"], conditions: [] },
  "sample.approve": { roles: ["officer"], conditions: [] },
  "request.create": { roles: ["officer"], conditions: ["sample_approved"] },
  "request.list": { roles: ["officer", "approver"], conditions: [] },
  "request.decide": { roles: ["approver"], conditions: ["foreign_request", "request_pending"] },
  "request.reveal": { roles: ["officer"], conditions: ["own_request"] },
  "audit.read": { roles: ["auditor"], conditions: [] }
};

export function authorize(action, user, ctx = {}) {
  const rule = POLICY[action];
  if (!rule || !rule.roles.includes(user.role)) deny("FORBIDDEN_ROLE");
  for (const name of rule.conditions) {
    if (!CHECKS[name](user, ctx)) deny(CONDITION_ERROR[name]);
  }
}