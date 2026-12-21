PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  login TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('operator','lab','officer','approver','auditor'))
);

CREATE TABLE IF NOT EXISTS persons (
  id INTEGER PRIMARY KEY,
  fio TEXT NOT NULL CHECK (length(trim(fio)) >= 5)
);

CREATE TABLE IF NOT EXISTS samples (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (length(code) >= 6),
  seal TEXT NOT NULL UNIQUE CHECK (length(seal) >= 4),
  person_id INTEGER NOT NULL REFERENCES persons(id),
  status TEXT NOT NULL DEFAULT 'registered'
    CHECK (status IN ('registered','accepted','resulted','approved')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  CHECK (code <> seal)
);

CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY,
  sample_id INTEGER NOT NULL UNIQUE REFERENCES samples(id),
  value TEXT NOT NULL CHECK (value IN ('negative','positive','atypical','invalid')),
  entered_by INTEGER NOT NULL REFERENCES users(id),
  entered_at TEXT NOT NULL,
  approved_by INTEGER REFERENCES users(id),
  approved_at TEXT,
  CHECK ((approved_by IS NULL) = (approved_at IS NULL))
);

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY,
  sample_id INTEGER NOT NULL REFERENCES samples(id),
  applicant_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL CHECK (length(trim(reason)) >= 10),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','used')),
  created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  used_at TEXT,
  CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
  CHECK (decided_by IS NULL OR decided_by <> applicant_id),
  CHECK (status <> 'used' OR used_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_request_active
  ON requests(sample_id) WHERE status IN ('pending','approved');

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES users(id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  sample_code TEXT,
  request_id INTEGER REFERENCES requests(id),
  outcome TEXT NOT NULL CHECK (outcome IN ('ok','denied'))
);

CREATE INDEX IF NOT EXISTS ix_audit_ts ON audit(ts);
CREATE INDEX IF NOT EXISTS ix_samples_status ON samples(status);
CREATE INDEX IF NOT EXISTS ix_requests_applicant ON requests(applicant_id);