ALTER TABLE orders_leads ADD COLUMN consent_at TEXT;
ALTER TABLE orders_leads ADD COLUMN consent_version TEXT;
ALTER TABLE approval_queue ADD COLUMN target TEXT;
ALTER TABLE approval_queue ADD COLUMN expires_at TEXT;
ALTER TABLE approval_queue ADD COLUMN decision_source TEXT;
ALTER TABLE approval_queue ADD COLUMN decided_by TEXT;
ALTER TABLE approval_queue ADD COLUMN decision_id TEXT;
CREATE UNIQUE INDEX decision_once ON approval_queue(decision_id);

-- A proposal ID is an immutable version. Legacy cards have no target.
CREATE TRIGGER immutable_review BEFORE UPDATE OF id,type,title,payload_json,created_at,target,expires_at
ON approval_queue BEGIN SELECT RAISE(ABORT,'Create a new proposal'); END;
CREATE TRIGGER final_review BEFORE UPDATE ON approval_queue WHEN OLD.status <> 'PENDING'
BEGIN SELECT RAISE(ABORT,'Decision already final'); END;

CREATE TABLE execution_outbox (
 approval_id TEXT PRIMARY KEY REFERENCES approval_queue(id),
 target TEXT NOT NULL, payload_json TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('QUEUED','EXECUTING','SUCCEEDED','FAILED','UNKNOWN')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 completed_at TEXT
);
CREATE TABLE webhook_events (
 update_id INTEGER PRIMARY KEY, callback_id TEXT UNIQUE, action TEXT NOT NULL,
 received_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE request_limits (bucket TEXT PRIMARY KEY, minute INTEGER NOT NULL, hits INTEGER NOT NULL);
CREATE INDEX limit_age ON request_limits(minute);

CREATE TABLE run_history (
 id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, started TEXT DEFAULT CURRENT_TIMESTAMP,
 outcome TEXT NOT NULL, completed TEXT, delivery_failures INTEGER DEFAULT 0
);
CREATE INDEX latest_runs ON run_history(agent_id,started);
CREATE TABLE retry_history (
 id TEXT PRIMARY KEY, letter_id TEXT NOT NULL, actor TEXT NOT NULL,
 attempted_at TEXT DEFAULT CURRENT_TIMESTAMP
);
