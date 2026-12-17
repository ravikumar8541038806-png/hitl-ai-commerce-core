// D1 queries used by the Worker routes and the Watchdog Radar cron.

import type {
  AgentHealth,
  ApprovalQueueInsert,
  ApprovalQueueItem,
  ApprovalStatus,
  Deal,
  DeadLetterItem,
  OrderLead,
  RevenueLedgerEntry,
  RevenueStream,
} from '../../../core/types';

export interface StaleAgentRow {
  agent_id: string;
  status: AgentHealth['status'];
  last_heartbeat: string;
  circuit_state: AgentHealth['circuit_state'];
}

// ---------------------------------------------------------------------------
// agents_health
// ---------------------------------------------------------------------------

export async function listAgentHealth(db: D1Database): Promise<AgentHealth[]> {
  const result = await db
    .prepare(
      `SELECT agent_id, status, last_heartbeat, error_count, circuit_state, last_error
       FROM agents_health
       ORDER BY agent_id`,
    )
    .all<AgentHealth>();
  return result.results ?? [];
}

export async function getAgentHealth(db: D1Database, agentId: string): Promise<AgentHealth | null> {
  return db
    .prepare(
      `SELECT agent_id, status, last_heartbeat, error_count, circuit_state, last_error
       FROM agents_health
       WHERE agent_id = ?`,
    )
    .bind(agentId)
    .first<AgentHealth>();
}

/** Owner /kill: opens the circuit and marks the agent RED. */
export async function setAgentKilled(
  db: D1Database,
  agentId: string,
  reason: string,
  now: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO agents_health
         (agent_id, status, last_heartbeat, error_count, circuit_state, last_error)
       VALUES (?, 'RED', ?, 0, 'OPEN', ?)
       ON CONFLICT(agent_id) DO UPDATE SET
         status = 'RED',
         circuit_state = 'OPEN',
         last_heartbeat = excluded.last_heartbeat,
         last_error = excluded.last_error`,
    )
    .bind(agentId, now, reason)
    .run();
}

/** Owner /fix: closes the circuit and resets the error count. */
export async function fixAgent(db: D1Database, agentId: string, now: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO agents_health
         (agent_id, status, last_heartbeat, error_count, circuit_state, last_error)
       VALUES (?, 'GREEN', ?, 0, 'CLOSED', NULL)
       ON CONFLICT(agent_id) DO UPDATE SET
         status = 'GREEN',
         circuit_state = 'CLOSED',
         error_count = 0,
         last_error = NULL,
         last_heartbeat = excluded.last_heartbeat`,
    )
    .bind(agentId, now)
    .run();
}

/** Updates only the heartbeat. Used by the Watchdog Radar for its own row. */
export async function touchHeartbeat(db: D1Database, agentId: string, now: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO agents_health
         (agent_id, status, last_heartbeat, error_count, circuit_state, last_error)
       VALUES (?, 'GREEN', ?, 0, 'CLOSED', NULL)
       ON CONFLICT(agent_id) DO UPDATE SET
         last_heartbeat = excluded.last_heartbeat`,
    )
    .bind(agentId, now)
    .run();
}

export async function listStaleAgents(db: D1Database, cutoffIso: string): Promise<StaleAgentRow[]> {
  const result = await db
    .prepare(
      `SELECT agent_id, status, last_heartbeat, circuit_state
       FROM agents_health
       WHERE last_heartbeat < ?
       ORDER BY agent_id`,
    )
    .bind(cutoffIso)
    .all<StaleAgentRow>();
  return result.results ?? [];
}

/** Marks one stale agent RED and records why. Leaves other fields as they are. */
export async function markAgentStaleRed(
  db: D1Database,
  agentId: string,
  reason: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE agents_health
       SET status = 'RED',
           last_error = CASE WHEN status = 'RED' THEN last_error ELSE ? END
       WHERE agent_id = ?`,
    )
    .bind(reason, agentId)
    .run();
}

// ---------------------------------------------------------------------------
// deals
// ---------------------------------------------------------------------------

export async function listPublishedDeals(
  db: D1Database,
  category: string | null,
): Promise<Deal[]> {
  let sql = `SELECT id, product_name, category, cheapest_price, avg_price, affiliate_url,
                    source_name, disclosure_text, is_published
             FROM deals
             WHERE is_published = 1`;
  const bindings: unknown[] = [];
  if (category) {
    sql += ' AND category = ?';
    bindings.push(category);
  }
  sql += ' ORDER BY product_name COLLATE NOCASE ASC';

  const statement = bindings.length > 0 ? db.prepare(sql).bind(...bindings) : db.prepare(sql);
  const result = await statement.all<Deal>();
  return result.results ?? [];
}

// ---------------------------------------------------------------------------
// orders_leads + approval_queue
// ---------------------------------------------------------------------------

/** Inserts the order and its approval item in one D1 batch (one transaction). */
export async function createOrderWithApproval(
  db: D1Database,
  order: OrderLead,
  approval: ApprovalQueueInsert,
): Promise<void> {
  const insertOrder = db
    .prepare(
      `INSERT INTO orders_leads
         (id, customer_name, contact, service_type, request_details,
          quote_amount, supplier_cost, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      order.id,
      order.customer_name,
      order.contact,
      order.service_type,
      order.request_details,
      order.quote_amount,
      order.supplier_cost,
      order.status,
    );

  const insertApproval = db
    .prepare(
      `INSERT INTO approval_queue
         (id, type, title, payload_json, compliance_status, status, created_at, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      approval.id,
      approval.type,
      approval.title,
      approval.payload_json,
      approval.compliance_status,
      approval.status,
      approval.created_at ?? new Date().toISOString(),
      approval.decided_at ?? null,
    );

  await db.batch([insertOrder, insertApproval]);
}

export async function listApprovals(
  db: D1Database,
  status: ApprovalStatus | 'ALL',
  limit = 50,
): Promise<ApprovalQueueItem[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);
  let statement: D1PreparedStatement;
  if (status === 'ALL') {
    statement = db
      .prepare('SELECT * FROM approval_queue ORDER BY created_at DESC LIMIT ?')
      .bind(safeLimit);
  } else {
    const direction = status === 'PENDING' ? 'ASC' : 'DESC';
    statement = db
      .prepare(
        `SELECT * FROM approval_queue
         WHERE status = ?
         ORDER BY created_at ${direction}
         LIMIT ?`,
      )
      .bind(status, safeLimit);
  }
  const result = await statement.all<ApprovalQueueItem>();
  return result.results ?? [];
}

export async function getApprovalById(
  db: D1Database,
  id: string,
): Promise<ApprovalQueueItem | null> {
  return db
    .prepare('SELECT * FROM approval_queue WHERE id = ?')
    .bind(id)
    .first<ApprovalQueueItem>();
}

export interface DecideApprovalResult {
  /** True only when the item was PENDING and changed to the new status. */
  updated: boolean;
  item: ApprovalQueueItem | null;
}

/**
 * Decides one PENDING approval item. Items that are not PENDING (for example
 * BLOCKED items stored as REJECTED, or already decided items) are not changed.
 */
export async function decideApproval(
  db: D1Database,
  id: string,
  decision: Extract<ApprovalStatus, 'APPROVED' | 'REJECTED'>,
  now: string,
): Promise<DecideApprovalResult> {
  const update = await db
    .prepare(
      `UPDATE approval_queue
       SET status = ?, decided_at = ?
       WHERE id = ? AND status = 'PENDING'`,
    )
    .bind(decision, now, id)
    .run();

  const item = await getApprovalById(db, id);
  return { updated: (update.meta.changes ?? 0) > 0, item };
}

// ---------------------------------------------------------------------------
// Admin HQ: orders, dead-letter queue, revenue ledger
// ---------------------------------------------------------------------------

function clampLimit(limit: number, fallback = 100, max = 200): number {
  if (!Number.isFinite(limit)) return fallback;
  return Math.min(Math.max(Math.trunc(limit), 1), max);
}

export async function listOrders(db: D1Database, limit = 100): Promise<OrderLead[]> {
  const result = await db
    .prepare(
      `SELECT id, customer_name, contact, service_type, request_details,
              quote_amount, supplier_cost, status
       FROM orders_leads
       ORDER BY rowid DESC
       LIMIT ?`,
    )
    .bind(clampLimit(limit))
    .all<OrderLead>();
  return result.results ?? [];
}

export async function listDeadLetters(db: D1Database, limit = 100): Promise<DeadLetterItem[]> {
  const result = await db
    .prepare(
      `SELECT id, agent_id, task_payload_json, error_reason, retry_count, created_at
       FROM dead_letter_queue
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(clampLimit(limit))
    .all<DeadLetterItem>();
  return result.results ?? [];
}

export async function countDeadLetters(db: D1Database): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS count FROM dead_letter_queue')
    .first<{ count: number }>();
  return Number(row?.count ?? 0);
}

export interface LedgerTotalRow {
  stream: RevenueStream;
  currency: string;
  total: number;
  entry_count: number;
}

export async function listLedgerEntries(db: D1Database, limit = 100): Promise<RevenueLedgerEntry[]> {
  const result = await db
    .prepare(
      `SELECT id, stream, amount, currency, notes, logged_at
       FROM revenue_ledger
       ORDER BY logged_at DESC
       LIMIT ?`,
    )
    .bind(clampLimit(limit))
    .all<RevenueLedgerEntry>();
  return result.results ?? [];
}

export async function getLedgerTotals(db: D1Database): Promise<LedgerTotalRow[]> {
  const result = await db
    .prepare(
      `SELECT stream, currency, SUM(amount) AS total, COUNT(*) AS entry_count
       FROM revenue_ledger
       GROUP BY stream, currency
       ORDER BY stream, currency`,
    )
    .all<LedgerTotalRow>();
  return result.results ?? [];
}

export async function insertLedgerEntry(db: D1Database, entry: RevenueLedgerEntry): Promise<void> {
  await db
    .prepare(
      `INSERT INTO revenue_ledger (id, stream, amount, currency, notes, logged_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(entry.id, entry.stream, entry.amount, entry.currency, entry.notes, entry.logged_at)
    .run();
}
