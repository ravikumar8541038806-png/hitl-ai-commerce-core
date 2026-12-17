-- hitl-ai-commerce-core — Cloudflare D1 schema (SQLite compatible)
-- All timestamps are ISO-8601 UTC strings.
-- Apply with: wrangler d1 execute <database_name> --file=db/schema.sql

-- Agent health and circuit state (watched by 06_watchdog_radar)
CREATE TABLE IF NOT EXISTS agents_health (
  agent_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'GREEN' CHECK (status IN ('GREEN', 'YELLOW', 'RED')),
  last_heartbeat TEXT NOT NULL,
  error_count INTEGER NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  circuit_state TEXT NOT NULL DEFAULT 'CLOSED' CHECK (circuit_state IN ('CLOSED', 'OPEN')),
  last_error TEXT
);

-- Human-in-the-Loop approval queue (decisions come from Telegram / Admin HQ)
CREATE TABLE IF NOT EXISTS approval_queue (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('POST', 'DEAL', 'QUOTE', 'REPLY', 'PAYOUT')),
  title TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  compliance_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (compliance_status IN ('PENDING', 'PASSED', 'BLOCKED')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  decided_at TEXT
);

-- Price comparison and deal proposals
CREATE TABLE IF NOT EXISTS deals (
  id TEXT PRIMARY KEY,
  product_name TEXT NOT NULL,
  category TEXT,
  cheapest_price REAL NOT NULL CHECK (cheapest_price >= 0),
  avg_price REAL CHECK (avg_price IS NULL OR avg_price >= 0),
  affiliate_url TEXT,
  source_name TEXT,
  disclosure_text TEXT NOT NULL,
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1))
);

-- Incoming service requests, B2B leads, and their quotes
CREATE TABLE IF NOT EXISTS orders_leads (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  contact TEXT NOT NULL,
  service_type TEXT NOT NULL,
  request_details TEXT,
  quote_amount REAL CHECK (quote_amount IS NULL OR quote_amount >= 0),
  supplier_cost REAL CHECK (supplier_cost IS NULL OR supplier_cost >= 0),
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'QUOTED', 'APPROVED', 'FULFILLED', 'CLOSED', 'CANCELLED'))
);

-- Failed tasks kept for safe retry
CREATE TABLE IF NOT EXISTS dead_letter_queue (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  task_payload_json TEXT NOT NULL,
  error_reason TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Revenue ledger by earning stream
CREATE TABLE IF NOT EXISTS revenue_ledger (
  id TEXT PRIMARY KEY,
  stream TEXT NOT NULL CHECK (stream IN ('AFFILIATE', 'CONTENT', 'B2B', 'POD', 'ARBITRAGE')),
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (length(currency) = 3),
  notes TEXT,
  logged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_approval_queue_status_created
  ON approval_queue (status, created_at);

CREATE INDEX IF NOT EXISTS idx_approval_queue_compliance_created
  ON approval_queue (compliance_status, created_at);

CREATE INDEX IF NOT EXISTS idx_deals_category_published
  ON deals (category, is_published);

CREATE INDEX IF NOT EXISTS idx_orders_leads_status
  ON orders_leads (status);

CREATE INDEX IF NOT EXISTS idx_dead_letter_queue_agent_created
  ON dead_letter_queue (agent_id, created_at);

CREATE INDEX IF NOT EXISTS idx_revenue_ledger_stream_logged
  ON revenue_ledger (stream, logged_at);
