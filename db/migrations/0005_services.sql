CREATE TABLE quote_links (
 approval_id TEXT PRIMARY KEY REFERENCES approval_queue(id), lead TEXT NOT NULL REFERENCES orders_leads(id),
 version INTEGER NOT NULL, UNIQUE(lead,version)
);
CREATE TABLE service_history (
 id TEXT PRIMARY KEY, lead TEXT REFERENCES orders_leads(id), status TEXT NOT NULL,
 actor TEXT NOT NULL DEFAULT 'HQ', recorded_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE product_drafts (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL, rights_ref TEXT NOT NULL,
 support TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status='DRAFT')
);
ALTER TABLE revenue_ledger ADD COLUMN minor INTEGER;
ALTER TABLE revenue_ledger ADD COLUMN provenance TEXT DEFAULT 'LEGACY';
ALTER TABLE revenue_ledger ADD COLUMN kind TEXT;
