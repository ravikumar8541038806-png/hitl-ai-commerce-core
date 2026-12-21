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

import {approveQuote} from './services';
import { approveDelivery } from './distribution';
import type { Env } from './env';
import {approveEditorialReview} from './missions';
import { checkDraft } from '../../../agents/02_compliance_filter';
import { buildDealDraft, findDealCandidates } from '../../../agents/04_deal_arbitrage';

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
         status = CASE WHEN circuit_state='CLOSED' THEN 'GREEN' ELSE status END,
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
       WHERE agent_id = '06_watchdog_radar' AND last_heartbeat < ?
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
                    source_name, disclosure_text, is_published,
                    coalesce((SELECT currency FROM current_offers WHERE id=deals.id),'USD') AS currency,
                    (SELECT observed FROM current_offers WHERE id=deals.id) AS observed,
                    (SELECT min(expires,observed+86400) FROM current_offers WHERE id=deals.id) AS expires
             FROM deals
             WHERE (NOT EXISTS (SELECT 1 FROM offer_versions WHERE id=deals.id)
               OR EXISTS (SELECT 1 FROM current_offers WHERE id=deals.id))
             AND is_published = 1 AND EXISTS (
               SELECT 1 FROM execution_outbox o JOIN approval_queue q ON q.id=o.approval_id
               WHERE q.id=deals.id AND o.state='SUCCEEDED' AND o.target='STOREFRONT'
               AND q.status='APPROVED' AND q.compliance_status='PASSED'
               AND unixepoch(q.expires_at)>unixepoch('now'))`;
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
          quote_amount, supplier_cost, status, consent_at, consent_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      approval.created_at, 'inquiry-v1',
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
      .prepare('SELECT *, (SELECT state FROM execution_outbox WHERE approval_id=approval_queue.id) AS delivery FROM approval_queue ORDER BY created_at DESC LIMIT ?')
      .bind(safeLimit);
  } else {
    const direction = status === 'PENDING' ? 'ASC' : 'DESC';
    statement = db
      .prepare(
        `SELECT *, (SELECT state FROM execution_outbox WHERE approval_id=approval_queue.id) AS delivery FROM approval_queue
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

type Review = ApprovalQueueItem & { target?: string; expires_at?: string };

export function permittedMerchant(env: Env, value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      url.origin === env.MERCHANT_ORIGIN &&
      !/(^|\.)(example|localhost|invalid)(\.|$)/i.test(url.hostname) &&
      (env.STAGE === 'test' || !url.hostname.endsWith('.test'));
  } catch { return false; }
}

function reviewedDeal(item: Review, env: Env) {
  if (env.GLOBAL_PAUSE === 'true' || item.type !== 'DEAL' || item.target !== 'STOREFRONT' ||
      item.compliance_status !== 'PASSED' || env.EXECUTION_ENABLED !== 'true' ||
      env.DEALS_ENABLED !== 'true' || !env.DEAL_SOURCE ||
      !['local','test'].includes(env.STAGE ?? '')) return null;
  try {
    const m = JSON.parse(item.payload_json).metadata;
    if (!m || m.source_name !== env.DEAL_SOURCE || !permittedMerchant(env,m.affiliate_url) ||
        typeof m.product_name !== 'string' || !m.product_name.trim() || m.product_name.length > 200 ||
        !(m.category === null || (typeof m.category === 'string' && m.category.length <= 64)) ||
        ![m.avg_price,m.cheapest_price].every(n => Number.isFinite(n) && n > 0 && n === Number(n.toFixed(2)))) return null;
    const threshold = Number(env.MIN_SAVING_PERCENT??15);
    if (!Number.isFinite(threshold) || threshold<1 || threshold>100) return null;
    const candidate = findDealCandidates([m],threshold)[0];
    if (!candidate) return null;
    const draft = buildDealDraft(candidate,m.currency??'USD');
    if (JSON.stringify(draft) !== item.payload_json || draft.title !== item.title || !checkDraft(draft).passed) return null;
    return candidate;
  } catch { return null; }
}

export async function decideApproval(
  env: Env, id: string, decision: 'APPROVED' | 'REJECTED', source: 'HQ' | 'TELEGRAM',
): Promise<DecideApprovalResult> {
  const db = env.DB;
  const item = await getApprovalById(db,id);
  const denied = { updated: false, item };
  if (!item || item.status !== 'PENDING') return denied;
  const approve = decision === 'APPROVED';
  if (approve && item.type==='QUOTE') {
    const updated = source==='HQ' && await approveQuote(env,item);
    return {updated,item:await getApprovalById(db,id)};
  }
  if (approve && item.type==='POST') {
    if (id.startsWith('editorial:')) {
      const updated = source==='HQ' && await approveEditorialReview(env,item);
      return {updated,item:await getApprovalById(db,id)};
    }
    const updated = source==='HQ' && await approveDelivery(env,item);
    return {updated,item:await getApprovalById(db,id)};
  }
  const deal = approve ? reviewedDeal(item,env) : null;
  if (approve && !deal) return denied;
  const nonce = crypto.randomUUID();
  const now = new Date().toISOString();
  const statements = [db.prepare(`UPDATE approval_queue SET status=?, decided_at=?, decision_source=?,
    decided_by='OWNER', decision_id=? WHERE id=? AND status='PENDING' AND payload_json=?
    AND (?='REJECTED' OR (compliance_status='PASSED' AND target='STOREFRONT'
      AND (NOT EXISTS (SELECT 1 FROM offer_versions WHERE id=approval_queue.id)
        OR EXISTS (SELECT 1 FROM current_offers WHERE id=approval_queue.id
          AND json_extract(snapshot,'$.priceMinor')=round(json_extract(approval_queue.payload_json,'$.metadata.cheapest_price')*100)
          AND json_extract(snapshot,'$.url')=json_extract(approval_queue.payload_json,'$.metadata.affiliate_url')))
      AND unixepoch(expires_at)>unixepoch('now') AND EXISTS
      (SELECT 1 FROM agents_health WHERE agent_id='04_deal_arbitrage' AND circuit_state='CLOSED')))`)
    .bind(decision,now,source,nonce,id,item.payload_json,decision)];
  // Only the winning conditional update can supply rows to subsequent statements.
  if (deal) {
    statements.push(db.prepare(`INSERT INTO deals
      SELECT id,?,?,?,?,?,?,json_extract(payload_json,'$.metadata.disclosure_text'),1
      FROM approval_queue WHERE decision_id=?`).bind(deal.product_name,deal.category,
      deal.cheapest_price,deal.avg_price,deal.affiliate_url,deal.source_name,nonce));
    statements.push(db.prepare(`INSERT INTO execution_outbox(approval_id,target,payload_json,state,attempts,completed_at)
      SELECT id,target,payload_json,'SUCCEEDED',1,decided_at FROM approval_queue WHERE decision_id=?`).bind(nonce));
  } else if (item.type === 'QUOTE') {
    statements.push(db.prepare(`UPDATE orders_leads SET status='CANCELLED'
      WHERE status IN ('NEW','QUOTED') AND id IN (SELECT CASE WHEN json_valid(payload_json)
        THEN coalesce(json_extract(payload_json,'$.order_id'),json_extract(payload_json,'$.metadata.order')) END FROM approval_queue WHERE decision_id=?)`).bind(nonce));
  }
  const [result] = await db.batch(statements);
  return { updated: result.meta.changes > 0, item: await getApprovalById(db,id) };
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
      `SELECT id, stream, amount, currency, notes, logged_at, minor, kind, provenance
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
      `SELECT stream, currency, SUM(coalesce(minor,round(amount*100)))/100.0 AS total, COUNT(*) AS entry_count
       FROM revenue_ledger
       GROUP BY stream, currency
       ORDER BY stream, currency`,
    )
    .all<LedgerTotalRow>();
  return result.results ?? [];
}

export async function insertLedgerEntry(db: D1Database, entry: RevenueLedgerEntry, refund=false): Promise<void> {
  await db
    .prepare(
      `INSERT INTO revenue_ledger (id, stream, amount, currency, notes, logged_at, minor, provenance, kind)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'MANUAL_HQ', ?)`,
    )
    .bind(entry.id, entry.stream, entry.amount, entry.currency, entry.notes, entry.logged_at, Math.round(entry.amount*100), entry.amount>0 ? "INCOME" : refund ? "REFUND" : "EXPENSE")
    .run();
}
