// Shared types for hitl-ai-commerce-core.
// Field names match the column names in db/schema.sql.

export type IsoTimestamp = string;

/** SQLite stores booleans as 0 or 1. D1 returns them as numbers. */
export type DbBoolean = 0 | 1;

/** Make one unique ID. Uses the Web Crypto API when it is available. */
export function createId(): string {
  const webCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (webCrypto?.randomUUID) return webCrypto.randomUUID();
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// agents_health
// ---------------------------------------------------------------------------

export type AgentStatus = 'GREEN' | 'YELLOW' | 'RED';
export type CircuitState = 'CLOSED' | 'OPEN';

export interface AgentHealth {
  agent_id: string;
  status: AgentStatus;
  last_heartbeat: IsoTimestamp;
  error_count: number;
  circuit_state: CircuitState;
  last_error: string | null;
}

// ---------------------------------------------------------------------------
// approval_queue
// ---------------------------------------------------------------------------

/** Kinds of actions that can need owner approval. */
export type ApprovalType = 'POST' | 'DEAL' | 'QUOTE' | 'REPLY' | 'PAYOUT';

/** PENDING = not checked yet, PASSED = safe to review, BLOCKED = must not run. */
export type ComplianceStatus = 'PENDING' | 'PASSED' | 'BLOCKED';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ApprovalQueueItem {
  id: string;
  type: ApprovalType;
  title: string;
  /** JSON string with the full draft or action data. */
  payload_json: string;
  compliance_status: ComplianceStatus;
  status: ApprovalStatus;
  created_at: IsoTimestamp;
  decided_at: IsoTimestamp | null;
}

/** Row shape to insert into approval_queue. The database fills default timestamps. */
export type ApprovalQueueInsert = Omit<ApprovalQueueItem, 'created_at' | 'decided_at'> & {
  created_at?: IsoTimestamp;
  decided_at?: IsoTimestamp | null;
};

// ---------------------------------------------------------------------------
// deals
// ---------------------------------------------------------------------------

export interface Deal {
  id: string;
  product_name: string;
  category: string | null;
  cheapest_price: number;
  avg_price: number | null;
  affiliate_url: string | null;
  source_name: string | null;
  disclosure_text: string;
  is_published: DbBoolean;
}

// ---------------------------------------------------------------------------
// orders_leads
// ---------------------------------------------------------------------------

export type OrderLeadStatus =
  | 'NEW'
  | 'QUOTED'
  | 'APPROVED'
  | 'FULFILLED'
  | 'CLOSED'
  | 'CANCELLED';

export interface OrderLead {
  id: string;
  customer_name: string;
  contact: string;
  service_type: string;
  request_details: string | null;
  quote_amount: number | null;
  supplier_cost: number | null;
  status: OrderLeadStatus;
}

// ---------------------------------------------------------------------------
// dead_letter_queue
// ---------------------------------------------------------------------------

export interface DeadLetterItem {
  id: string;
  agent_id: string;
  /** JSON string with the task data that failed. */
  task_payload_json: string;
  error_reason: string;
  retry_count: number;
  created_at: IsoTimestamp;
}

// ---------------------------------------------------------------------------
// revenue_ledger
// ---------------------------------------------------------------------------

export type RevenueStream = 'AFFILIATE' | 'CONTENT' | 'B2B' | 'POD' | 'ARBITRAGE';

export interface RevenueLedgerEntry {
  id: string;
  stream: RevenueStream;
  amount: number;
  /** ISO 4217 code, for example USD. */
  currency: string;
  notes: string | null;
  logged_at: IsoTimestamp;
}
