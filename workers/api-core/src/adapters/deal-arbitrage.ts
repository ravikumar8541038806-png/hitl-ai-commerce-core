// D1 + Telegram adapters for the 04_deal_arbitrage agent.
// The agent owns discovery, compliance, and circuit breaking. This file only
// connects its storage ports to D1 and its notifier to Telegram.

import {
  DealArbitrageAgent,
  type ApprovalCardMessage,
  type ApprovalQueueStore,
  type TelegramApprovalNotifier,
} from '../../../../agents/04_deal_arbitrage';
import type { AgentHealthStore, DeadLetterStore } from '../../../../core/circuit_breaker';
import type {
  AgentHealth,
  ApprovalQueueInsert,
  DeadLetterItem,
} from '../../../../core/types';
import type { Task } from '../../../../core/framework';
import type { Env } from '../env';
import { sendTelegramApprovalCard } from '../telegram';

const MAX_FEED_CHARS = 500_000;
const FEED_TIMEOUT_MS = 10_000;

/** Error for a bad or unreachable DEAL_FEED_URL. Maps to HTTP 502 in the route. */
export class FeedLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FeedLoadError';
  }
}

export function createD1AgentHealthStore(db: D1Database): AgentHealthStore {
  return {
    async get(agentId: string): Promise<AgentHealth | null> {
      return db
        .prepare(
          `SELECT agent_id, status, last_heartbeat, error_count, circuit_state, last_error
           FROM agents_health
           WHERE agent_id = ?`,
        )
        .bind(agentId)
        .first<AgentHealth>();
    },
    async save(health: AgentHealth): Promise<void> {
      await db
        .prepare(
          `INSERT INTO agents_health
             (agent_id, status, last_heartbeat, error_count, circuit_state, last_error)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(agent_id) DO UPDATE SET
             status = excluded.status,
             last_heartbeat = excluded.last_heartbeat,
             error_count = excluded.error_count,
             circuit_state = excluded.circuit_state,
             last_error = excluded.last_error WHERE agents_health.circuit_state <> 'OPEN'`,
        )
        .bind(
          health.agent_id,
          health.status,
          health.last_heartbeat,
          health.error_count,
          health.circuit_state,
          health.last_error,
        )
        .run();
    },
  };
}

export function createD1DeadLetterStore(db: D1Database): DeadLetterStore {
  return {
    async insert(item: DeadLetterItem): Promise<void> {
      await db
        .prepare(
          `INSERT INTO dead_letter_queue
             (id, agent_id, task_payload_json, error_reason, retry_count, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          item.id,
          item.agent_id,
          item.task_payload_json,
          item.error_reason,
          item.retry_count,
          item.created_at,
        )
        .run();
    },
  };
}

export function createD1ApprovalQueueStore(db: D1Database, task?:Task): ApprovalQueueStore {
  return {
    async insert(item: ApprovalQueueInsert): Promise<void> {
      const inserted = await db
        .prepare(
          `INSERT INTO approval_queue
             (id, type, title, payload_json, compliance_status, status, created_at, decided_at, target, expires_at,task_id)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'STOREFRONT', datetime('now','+24 hours'),?
           WHERE ? IS NULL OR (EXISTS (SELECT 1 FROM tasks WHERE lease=? AND state='RUNNING' AND lease_until>unixepoch())
           AND NOT EXISTS (SELECT 1 FROM agents_health WHERE agent_id='04_deal_arbitrage' AND circuit_state='OPEN'))
           ON CONFLICT DO NOTHING`,
        )
        .bind(
          item.id,
          item.type,
          item.title,
          item.payload_json,
          item.compliance_status,
          item.status,
          item.created_at ?? new Date().toISOString(),
          item.decided_at ?? null, task?.id??null,task?.id??null,task?.lease??null,
        )
        .run();
      if (!inserted.meta.changes) throw Error('Duplicate or inactive proposal');
    },
  };
}

export function createTelegramNotifier(env: Env): TelegramApprovalNotifier {
  return {
    async sendApprovalCard(card: ApprovalCardMessage) {
      return sendTelegramApprovalCard(env, {
        id: card.id,
        type: card.type,
        title: card.title,
        summary: card.summary,
      });
    },
  };
}

export interface LoadedDealFeed {
  feed: unknown;
  source: 'live' | 'test';
  feed_url: string | null;
}

/**
 * Loads the price feed for the deal agent.
 * - DEAL_FEED_URL set: fetches that public/legal JSON feed (https).
 * - DEAL_FEED_URL empty or not set: fails closed.
 */
export async function loadDealFeed(env: Env): Promise<LoadedDealFeed> {
  const rawUrl = env.DEAL_FEED_URL?.trim();
  if (!rawUrl) {
    throw new FeedLoadError('Authorized feed required.');
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new FeedLoadError('DEAL_FEED_URL is not a valid URL.');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new FeedLoadError('DEAL_FEED_URL must use https.');
  }

  let response: Response;
  try {
    response = await fetch(url.href, {
      redirect: 'error', headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });
  } catch (error) {
    throw new FeedLoadError('Feed unavailable.');
  }

  if (!response.ok) {
    throw new FeedLoadError(`DEAL_FEED_URL returned HTTP ${response.status}.`);
  }

  const text = await response.text();
  if (text.length > MAX_FEED_CHARS) {
    throw new FeedLoadError('Deal feed is too large (max 500 KB).');
  }

  try {
    return { feed: JSON.parse(text) as unknown, source: 'live', feed_url: url.href };
  } catch {
    throw new FeedLoadError('Deal feed is not valid JSON.');
  }
}

/** Builds the deal agent with D1 stores and the Telegram approval card notifier. */
export function createDealArbitrageAgent(env: Env,task:Task): DealArbitrageAgent {
  return new DealArbitrageAgent({
    health: createD1AgentHealthStore(env.DB),
    deadLetters: createD1DeadLetterStore(env.DB),
    approvals: createD1ApprovalQueueStore(env.DB,task),
    notifier: env.PRIVATE_BOT_ENABLED === 'true' ? createTelegramNotifier(env) : undefined,
  });
}
