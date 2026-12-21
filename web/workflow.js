import { deny } from "./errors.js";

export const SAMPLE_STATUSES = ["registered", "accepted", "resulted", "approved"];
export const REQUEST_STATUSES = ["pending", "approved", "rejected", "used"];
export const RESULT_VALUES = ["negative", "positive", "atypical", "invalid"];

export function requireSampleStatus(sample, expected) {
  if (sample.status !== expected) deny("BAD_TRANSITION");
}

export function requireResultValue(value) {
  if (!RESULT_VALUES.includes(value)) deny("VALIDATION");
}