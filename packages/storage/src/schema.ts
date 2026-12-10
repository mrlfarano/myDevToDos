export const SCHEMA_VERSION = 1;

export const MIGRATIONS: string[] = [
  `
CREATE TABLE IF NOT EXISTS event_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stream_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_event_ledger_stream ON event_ledger(stream_id, id);

CREATE TRIGGER IF NOT EXISTS event_ledger_no_update
BEFORE UPDATE ON event_ledger
BEGIN
  SELECT RAISE(ABORT, 'event_ledger is append-only');
END;

CREATE TRIGGER IF NOT EXISTS event_ledger_no_delete
BEFORE DELETE ON event_ledger
BEGIN
  SELECT RAISE(ABORT, 'event_ledger is append-only');
END;
`,
  `
CREATE TABLE IF NOT EXISTS work_items (
  id TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  host_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  body_sha256 TEXT NOT NULL DEFAULT '',
  stage_key TEXT,
  delegate_body_sha256 TEXT,
  authorization_stale INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_work_items_host ON work_items(host, host_id);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  work_item_id TEXT NOT NULL,
  stage_key TEXT NOT NULL,
  stage_entry_key TEXT NOT NULL UNIQUE,
  role TEXT,
  status TEXT NOT NULL,
  runner_id TEXT,
  blocked_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runners (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  revoked INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS pipeline_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  yaml TEXT NOT NULL,
  loaded_at TEXT NOT NULL,
  error TEXT
);

CREATE TABLE IF NOT EXISTS run_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(run_id, seq)
);

CREATE TABLE IF NOT EXISTS run_segments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  segment_index INTEGER NOT NULL,
  session_id TEXT,
  raw_total_cost_usd REAL,
  charged_cost_usd REAL,
  UNIQUE(run_id, segment_index)
);

CREATE TABLE IF NOT EXISTS pull_requests (
  work_item_id TEXT PRIMARY KEY,
  number INTEGER,
  url TEXT,
  head_sha TEXT,
  branch TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS verdicts (
  id TEXT PRIMARY KEY,
  work_item_id TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  role TEXT NOT NULL,
  verdict TEXT NOT NULL,
  details TEXT,
  submitted_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(work_item_id, commit_sha, role)
);
`,
  `
ALTER TABLE runs ADD COLUMN head_sha TEXT;
ALTER TABLE runs ADD COLUMN branch TEXT;
ALTER TABLE runs ADD COLUMN session_id TEXT;
ALTER TABLE runs ADD COLUMN total_cost_usd REAL;
ALTER TABLE runs ADD COLUMN workspace_path TEXT;

CREATE TABLE IF NOT EXISTS gate_ci_cache (
  work_item_id TEXT NOT NULL,
  head_sha TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (work_item_id, head_sha)
);

ALTER TABLE runners ADD COLUMN runner_role TEXT NOT NULL DEFAULT 'implementer';
`,
  `
ALTER TABLE gate_ci_cache ADD COLUMN checks_json TEXT;
`,
  `
ALTER TABLE pull_requests ADD COLUMN base TEXT;

CREATE TABLE IF NOT EXISTS github_app_setup_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
`,
  `
ALTER TABLE runs ADD COLUMN result_sha256 TEXT;
ALTER TABLE verdicts ADD COLUMN criteria_sha256 TEXT;
ALTER TABLE work_items ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS gate_check_runs (
  work_item_id TEXT NOT NULL,
  head_sha TEXT NOT NULL,
  check_run_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (work_item_id, head_sha)
);
`,
  `
-- A running run's own lease, renewed by its runner while it works, and the reviewer
-- run a verdict came from; the gate counts a verdict only of a run that succeeded.
ALTER TABLE runs ADD COLUMN lease_expires_at TEXT;
ALTER TABLE verdicts ADD COLUMN run_id TEXT;
ALTER TABLE gate_check_runs ADD COLUMN conclusion TEXT;
ALTER TABLE gate_check_runs ADD COLUMN detail TEXT;
`,
  `
-- The criteria digest a run was assigned, stored when the run is claimed. A verdict is
-- judged against this assignment, never against a digest the caller chooses.
ALTER TABLE runs ADD COLUMN criteria_sha256 TEXT;
`,
  `
-- The required CI checks a cached status was judged under. A success counts at the
-- gate only while the same checks are required.
ALTER TABLE gate_ci_cache ADD COLUMN required_checks_json TEXT;
`,
  `
-- How a cached CI status was earned. 2: every required check was read as a success
-- and GitHub Actions reported its suites complete. A row from before this column
-- carries no version, so nobody can say which checks ran: its success is not one.
ALTER TABLE gate_ci_cache ADD COLUMN evidence_version INTEGER;
`,
  `
-- Its own entry, so that it runs on every start: the entry above stops at its first
-- statement once the column exists. A success without a version is from before the
-- rule that CI is complete when GitHub Actions says so; the code writes none.
UPDATE gate_ci_cache SET status = 'unknown' WHERE status = 'success' AND evidence_version IS NULL;
`,
];
