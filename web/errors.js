export const STATUS = {
  UNAUTHORIZED: 401,
  FORBIDDEN_ROLE: 403,
  FORBIDDEN_OWNER: 403,
  SELF_APPROVAL: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  BAD_TRANSITION: 409,
  SEAL_MISMATCH: 409,
  ALREADY_USED: 409,
  CONFLICT: 409
};

export function deny(code) {
  const error = new Error(code);
  error.code = code;
  error.status = STATUS[code] || 400;
  throw error;
}