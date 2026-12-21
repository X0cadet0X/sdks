import { deny } from "./errors.js";

const KEY = "sdks.demo.v1";

export function digest(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const USERS = [
  ["operator1", "operator"],
  ["lab1", "lab"],
  ["officer1", "officer"],
  ["officer2", "officer"],
  ["approver1", "approver"],
  ["auditor1", "auditor"]
];

function seed() {
  const users = USERS.map(([login, role], i) => ({ id: i + 1, login, pass: digest("demo1234"), role }));
  return {
    users,
    persons: [],
    samples: [],
    results: [],
    requests: [],
    audit: [],
    seq: { persons: 0, samples: 0, results: 0, requests: 0, audit: 0 },
    fault: { audit: false }
  };
}

const RULES = {
  persons: { notnull: ["fio"], minlen: { fio: 5 } },
  samples: {
    notnull: ["code", "seal", "person_id", "status", "created_by", "created_at"],
    unique: [["code"], ["seal"]],
    fk: { person_id: "persons", created_by: "users" },
    enum: { status: ["registered", "accepted", "resulted", "approved"] },
    minlen: { code: 6, seal: 4 },
    differs: ["code", "seal"]
  },
  results: {
    notnull: ["sample_id", "value", "entered_by", "entered_at"],
    unique: [["sample_id"]],
    fk: { sample_id: "samples", entered_by: "users" },
    enum: { value: ["negative", "positive", "atypical", "invalid"] }
  },
  requests: {
    notnull: ["sample_id", "applicant_id", "reason", "status", "created_at"],
    fk: { sample_id: "samples", applicant_id: "users" },
    enum: { status: ["pending", "approved", "rejected", "used"] },
    minlen: { reason: 10 },
    activeUnique: "sample_id"
  },
  audit: {
    notnull: ["ts", "actor_id", "actor_role", "action", "outcome"],
    fk: { actor_id: "users" },
    enum: { outcome: ["ok", "denied"] }
  }
};

function validate(state, table, row, ignoreId) {
  const rule = RULES[table];
  if (!rule) return;
  for (const key of rule.notnull || []) {
    const v = row[key];
    if (v === undefined || v === null || v === "") deny("VALIDATION");
  }
  for (const [key, min] of Object.entries(rule.minlen || {})) {
    if (String(row[key] ?? "").trim().length < min) deny("VALIDATION");
  }
  for (const [key, values] of Object.entries(rule.enum || {})) {
    if (!values.includes(row[key])) deny("VALIDATION");
  }
  for (const [key, target] of Object.entries(rule.fk || {})) {
    if (!state[target].some(r => r.id === row[key])) deny("VALIDATION");
  }
  for (const keys of rule.unique || []) {
    const clash = state[table].some(r => r.id !== ignoreId && keys.every(k => r[k] === row[k]));
    if (clash) deny("CONFLICT");
  }
  if (rule.differs) {
    const [a, b] = rule.differs;
    if (row[a] === row[b]) deny("VALIDATION");
  }
  if (rule.activeUnique && ["pending", "approved"].includes(row.status)) {
    const clash = state[table].some(r =>
      r.id !== ignoreId &&
      r[rule.activeUnique] === row[rule.activeUnique] &&
      ["pending", "approved"].includes(r.status)
    );
    if (clash) deny("CONFLICT");
  }
}

function insert(state, table, row) {
  validate(state, table, row, null);
  const id = ++state.seq[table];
  const saved = { ...row, id };
  state[table].push(saved);
  return saved;
}

function update(state, table, id, patch) {
  const row = state[table].find(r => r.id === id);
  if (!row) deny("NOT_FOUND");
  validate(state, table, { ...row, ...patch }, id);
  Object.assign(row, patch);
  return row;
}

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, state) {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {}
}

export function createStorage(key = KEY) {
  let state = read(key);
  if (!state) {
    state = seed();
    write(key, state);
  }

  function persist() {
    write(key, state);
  }

  function clone() {
    return JSON.parse(JSON.stringify(state));
  }

  return {
    run(fn) {
      const before = clone();
      try {
        const out = fn();
        persist();
        return out;
      } catch (error) {
        state = before;
        persist();
        throw error;
      }
    },
    reset() {
      state = seed();
      persist();
    },
    snapshot() {
      return clone();
    },
    get(table, id) {
      return state[table].find(r => r.id === id) || null;
    },
    one(table, pred) {
      return state[table].find(pred) || null;
    },
    by(table, pred) {
      return state[table].filter(pred);
    },
    insert(table, row) {
      return insert(state, table, row);
    },
    update(table, id, patch) {
      return update(state, table, id, patch);
    },
    updateIf(table, id, patch, pred) {
      const row = state[table].find(r => r.id === id);
      if (!row || !pred(row)) return false;
      update(state, table, id, patch);
      return true;
    },
    setFault(value) {
      state.fault.audit = Boolean(value);
      persist();
    },
    fault() {
      return state.fault.audit;
    }
  };
}