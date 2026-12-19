CREATE TABLE tasks (
 id TEXT PRIMARY KEY, engine TEXT NOT NULL, agent TEXT NOT NULL, input_ref TEXT NOT NULL,
 priority INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('READY','RUNNING','DONE','FAILED')),
 attempts INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT (unixepoch()),
 lease_until INTEGER, lease TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, finished_at TEXT,
 outcome TEXT, budget INTEGER NOT NULL DEFAULT 0 CHECK(budget=0)
);
CREATE INDEX dispatch ON tasks(state,due,priority);
CREATE UNIQUE INDEX one_scan ON tasks(engine) WHERE state='RUNNING';
ALTER TABLE run_history ADD COLUMN task_id TEXT REFERENCES tasks(id);
ALTER TABLE approval_queue ADD COLUMN task_id TEXT REFERENCES tasks(id);
CREATE UNIQUE INDEX proposal_per_task ON approval_queue(task_id,payload_json) WHERE task_id IS NOT NULL;
CREATE TABLE usage_day (day TEXT, engine TEXT, runs INTEGER NOT NULL, PRIMARY KEY(day,engine));
