ALTER TABLE execution_outbox ADD COLUMN receipt TEXT;
ALTER TABLE execution_outbox ADD COLUMN claimed_at INTEGER;
CREATE TABLE revisions (
 id TEXT PRIMARY KEY REFERENCES approval_queue(id), subject TEXT NOT NULL, prior TEXT UNIQUE, due INTEGER NOT NULL
);
CREATE INDEX revision_subject ON revisions(subject);
CREATE TABLE impressions (
 offer TEXT NOT NULL REFERENCES offer_versions(id), visit TEXT NOT NULL,
 seen TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(offer,visit)
);
ALTER TABLE click_events ADD COLUMN visit TEXT;
