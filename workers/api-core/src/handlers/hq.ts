// Admin HQ routes: orders, dead-letter queue, revenue ledger, agent reset/pause.
// All routes need the ADMIN_AUTH_SECRET header.

import type { RevenueLedgerEntry, RevenueStream } from '../../../../core/types';
import { createId } from '../../../../core/types';
import {
  fixAgent,
  getAgentHealth,
  getLedgerTotals,
  insertLedgerEntry,
  listDeadLetters,
  listLedgerEntries,
  listOrders,
  setAgentKilled,
} from '../db';
import type { Env } from '../env';
import { errorJson, json, readJsonBody, requireAdmin } from '../http';

const REVENUE_STREAMS: readonly RevenueStream[] = [
  'AFFILIATE',
  'CONTENT',
  'B2B',
  'POD',
  'ARBITRAGE',
];
const AGENT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const MAX_AMOUNT = 1_000_000_000;

function parseLimit(url: URL, fallback = 100): number | null {
  const raw = url.searchParams.get('limit');
  if (raw === null) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) return null;
  return parsed;
}

/** GET /api/hq/orders?limit=100 */
export async function handleListOrders(request: Request, env: Env, url: URL): Promise<Response> {
  const denied = requireAdmin(request, env);
  if (denied) return denied;
  const limit = parseLimit(url);
  if (limit === null) return errorJson('limit must be an integer from 1 to 200.', 400);
  const orders = await listOrders(env.DB, limit);
  return json({ count: orders.length, orders });
}

/** GET /api/hq/dead-letters?limit=100 */
export async function handleListDeadLetters(
  request: Request,
  env: Env,
  url: URL,
): Promise<Response> {
  const denied = requireAdmin(request, env);
  if (denied) return denied;
  const limit = parseLimit(url);
  if (limit === null) return errorJson('limit must be an integer from 1 to 200.', 400);
  const deadLetters = await listDeadLetters(env.DB, limit);
  return json({ count: deadLetters.length, dead_letters: deadLetters });
}

/** GET /api/hq/ledger?limit=100 — recent entries plus totals per stream and currency. */
export async function handleGetLedger(request: Request, env: Env, url: URL): Promise<Response> {
  const denied = requireAdmin(request, env);
  if (denied) return denied;
  const limit = parseLimit(url);
  if (limit === null) return errorJson('limit must be an integer from 1 to 200.', 400);
  const [entries, totals] = await Promise.all([
    listLedgerEntries(env.DB, limit),
    getLedgerTotals(env.DB),
  ]);
  return json({ count: entries.length, entries, totals });
}

/**
 * POST /api/hq/ledger
 * Body: { stream, amount, currency?, notes? }
 * Use a positive amount for money in and a negative amount for a payout out.
 */
export async function handleCreateLedgerEntry(request: Request, env: Env): Promise<Response> {
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJsonBody<Record<string, unknown>>(request, 4_000);
  if (!body.ok) return errorJson(body.error, 400);
  const raw = body.data;
  const errors: string[] = [];

  const streamRaw = typeof raw.stream === 'string' ? raw.stream.trim().toUpperCase() : '';
  if (!REVENUE_STREAMS.includes(streamRaw as RevenueStream)) {
    errors.push('stream must be AFFILIATE, CONTENT, B2B, POD, or ARBITRAGE.');
  }

  const amountRaw = typeof raw.amount === 'number' ? raw.amount : Number.NaN;
  let amount = 0;
  if (!Number.isFinite(amountRaw) || amountRaw === 0) {
    errors.push('amount must be a non-zero number. Use a negative value for a payout out.');
  } else if (Math.abs(amountRaw) > MAX_AMOUNT) {
    errors.push(`amount must be between -${MAX_AMOUNT} and ${MAX_AMOUNT}.`);
  } else {
    amount = Math.round(amountRaw * 100) / 100;
    if (amount === 0) errors.push('amount is too small.');
  }

  const currencyRaw = raw.currency === undefined || raw.currency === null ? 'USD' : raw.currency;
  const currency = typeof currencyRaw === 'string' ? currencyRaw.trim().toUpperCase() : '';
  if (!CURRENCY_PATTERN.test(currency)) {
    errors.push('currency must be a 3-letter code such as USD.');
  }

  let notes: string | null = null;
  if (raw.notes !== undefined && raw.notes !== null) {
    if (typeof raw.notes !== 'string') {
      errors.push('notes must be a string.');
    } else {
      const trimmed = raw.notes.trim();
      if (trimmed.length > 500) errors.push('notes must be 500 characters or fewer.');
      else if (trimmed.length > 0) notes = trimmed;
    }
  }

  if (errors.length > 0) return json({ error: 'Invalid ledger entry.', details: errors }, 400);

  const entry: RevenueLedgerEntry = {
    id: createId(),
    stream: streamRaw as RevenueStream,
    amount,
    currency,
    notes,
    logged_at: new Date().toISOString(),
  };
  if (raw.kind==='REFUND' && (amount>=0 || !notes)) return errorJson('Refunds require a negative amount and evidence.',400);
  await insertLedgerEntry(env.DB, entry, raw.kind==='REFUND');
  return json({ entry }, 201);
}

/**
 * POST /api/hq/agents/:id/reset — closes the circuit and sets the agent GREEN.
 * POST /api/hq/agents/:id/pause — opens the circuit and sets the agent RED.
 */
export async function handleAgentAction(
  request: Request,
  env: Env,
  agentId: string,
  action: 'reset' | 'pause',
): Promise<Response> {
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const id = agentId.trim().toLowerCase();
  if (!AGENT_ID_PATTERN.test(id)) return errorJson('Invalid agent id.', 400);

  const existing = await getAgentHealth(env.DB, id);
  if (!existing) return errorJson('Agent not found.', 404);

  const now = new Date().toISOString();
  if (action === 'reset') {
    await fixAgent(env.DB, id, now);
  } else {
    await setAgentKilled(env.DB, id, 'Paused by owner via Admin HQ', now);
  }
  const agent = await getAgentHealth(env.DB, id);
  return json({ action, agent });
}
