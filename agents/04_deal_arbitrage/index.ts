// 04_deal_arbitrage — finds deals that are at least 15% below the average price.
//
// Flow for each candidate:
//   1. Build a DEAL draft with the required affiliate disclosure.
//   2. Run the draft through core/compliance_guard.ts.
//   3. Insert it into approval_queue (PENDING when it passes, REJECTED when blocked).
//   4. Send a Telegram approval card (when a notifier is connected).
//
// Every candidate runs inside core/circuit_breaker.ts. Errors are recorded in
// agents_health and failed tasks go to dead_letter_queue.

import { AFFILIATE_DISCLOSURE_TEXT, toApprovalQueueItem } from '../../core/compliance_guard';
import type { OutgoingDraft } from '../../core/compliance_guard';
import { CircuitBreaker } from '../../core/circuit_breaker';
import type { AgentHealthStore, DeadLetterStore } from '../../core/circuit_breaker';
import type {
  ApprovalQueueInsert,
  ApprovalType,
  CircuitState,
} from '../../core/types';
import { createId } from '../../core/types';

export const AGENT_ID = '04_deal_arbitrage';
export const MIN_SAVING_PERCENT = 15;

// ---------------------------------------------------------------------------
// Feed types and validation
// ---------------------------------------------------------------------------

export interface NormalizedFeedItem {
  product_name: string;
  category: string | null;
  cheapest_price: number;
  avg_price: number;
  affiliate_url: string | null;
  source_name: string | null;
}

export interface RejectedFeedItem {
  index: number;
  reason: string;
}

export interface NormalizedPriceFeed {
  source: string;
  items: NormalizedFeedItem[];
  rejected: RejectedFeedItem[];
}

export interface DealCandidate extends NormalizedFeedItem {
  saving_amount: number;
  saving_percent: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function optionalText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Validates a public/legal JSON price feed.
 * Bad items are skipped and listed in `rejected`; they do not stop the run.
 */
export function normalizePriceFeed(raw: unknown): NormalizedPriceFeed {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      source: 'unknown',
      items: [],
      rejected: [{ index: -1, reason: 'Feed must be a JSON object.' }],
    };
  }

  const feed = raw as Record<string, unknown>;
  const source = optionalText(feed.source) ?? 'unknown';

  if (!Array.isArray(feed.items)) {
    return {
      source,
      items: [],
      rejected: [{ index: -1, reason: 'Feed must have an items array.' }],
    };
  }

  const items: NormalizedFeedItem[] = [];
  const rejected: RejectedFeedItem[] = [];

  feed.items.forEach((entry, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      rejected.push({ index, reason: 'Item must be an object.' });
      return;
    }
    const item = entry as Record<string, unknown>;

    const productName = optionalText(item.product_name);
    if (!productName) {
      rejected.push({ index, reason: 'product_name is required.' });
      return;
    }

    const cheapest = typeof item.cheapest_price === 'number' ? item.cheapest_price : Number.NaN;
    const average = typeof item.avg_price === 'number' ? item.avg_price : Number.NaN;
    if (!Number.isFinite(cheapest) || cheapest < 0) {
      rejected.push({ index, reason: 'cheapest_price must be a number >= 0.' });
      return;
    }
    if (!Number.isFinite(average) || average <= 0) {
      rejected.push({ index, reason: 'avg_price must be a number > 0.' });
      return;
    }

    let affiliateUrl: string | null = null;
    if (item.affiliate_url !== undefined && item.affiliate_url !== null) {
      const rawUrl = optionalText(item.affiliate_url);
      if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
        rejected.push({ index, reason: 'affiliate_url must be an http(s) URL.' });
        return;
      }
      affiliateUrl = rawUrl;
    }

    items.push({
      product_name: productName,
      category: optionalText(item.category),
      cheapest_price: round2(cheapest),
      avg_price: round2(average),
      affiliate_url: affiliateUrl,
      source_name: optionalText(item.source_name),
    });
  });

  return { source, items, rejected };
}

// ---------------------------------------------------------------------------
// Deal discovery
// ---------------------------------------------------------------------------

/** Returns items where cheapest_price is at least `minSavingPercent` below avg_price. */
export function findDealCandidates(
  items: NormalizedFeedItem[],
  minSavingPercent: number = MIN_SAVING_PERCENT,
): DealCandidate[] {
  const candidates: DealCandidate[] = [];

  for (const item of items) {
    if (!(item.avg_price > 0) || item.cheapest_price >= item.avg_price) continue;
    const savingAmount = item.avg_price - item.cheapest_price;
    const savingPercentRaw = (savingAmount / item.avg_price) * 100;
    if (savingPercentRaw + 1e-9 < minSavingPercent) continue;

    candidates.push({
      ...item,
      saving_amount: round2(savingAmount),
      saving_percent: Math.round(savingPercentRaw * 10) / 10,
    });
  }

  candidates.sort((a, b) => b.saving_percent - a.saving_percent);
  return candidates;
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
}

/** Builds the DEAL draft. The affiliate disclosure is attached here, before the guard runs. */
export function buildDealDraft(candidate: DealCandidate, currency: 'INR'|'USD'='USD'): OutgoingDraft {
  const money = currency === 'USD' ? formatUsd :
    (amount:number) => new Intl.NumberFormat('en-IN',{style:'currency',currency}).format(amount);
  const title = `Deal: ${candidate.product_name} at ${money(candidate.cheapest_price)} (save ${candidate.saving_percent}%)`.slice(
    0,
    200,
  );
  const source = candidate.source_name ?? 'approved partner source';
  const body = [
    `${candidate.product_name} is ${candidate.saving_percent}% below the average price.`,
    `Cheapest price: ${money(candidate.cheapest_price)}. Average price: ${money(candidate.avg_price)}. You save about ${money(candidate.saving_amount)}.`,
    `Source: ${source}.`,
    'Prices and availability can change. Check the price on the seller page before you buy.',
    '',
    AFFILIATE_DISCLOSURE_TEXT,
    'Privacy policy and terms: see the ClearDeal Hub legal page.',
  ].join('\n');

  return {
    type: 'DEAL',
    title,
    body,
    affiliateUrl: candidate.affiliate_url,
    flags: { hasPrivacyPolicyLink: true, hasTermsLink: true },
    metadata: {
      ...(currency === "INR" ? { currency } : {}),
      product_name: candidate.product_name,
      category: candidate.category,
      cheapest_price: candidate.cheapest_price,
      avg_price: candidate.avg_price,
      affiliate_url: candidate.affiliate_url,
      source_name: candidate.source_name,
      disclosure_text: AFFILIATE_DISCLOSURE_TEXT,
    },
  };
}

// ---------------------------------------------------------------------------
// Storage ports (connect these to D1 and Telegram in the Worker)
// ---------------------------------------------------------------------------

export interface ApprovalQueueStore {
  insert(item: ApprovalQueueInsert): Promise<void> | void;
}

export interface ApprovalCardMessage {
  id: string;
  type: ApprovalType;
  title: string;
  summary?: string;
}

export interface TelegramApprovalNotifier {
  sendApprovalCard(
    card: ApprovalCardMessage,
  ): Promise<{ ok: boolean; description?: string }> | { ok: boolean; description?: string };
}

export interface DealArbitrageDeps {
  health: AgentHealthStore;
  deadLetters: DeadLetterStore;
  approvals: ApprovalQueueStore;
  notifier?: TelegramApprovalNotifier;
  now?: () => string;
  nextId?: () => string;
}

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export type DealDraftStatus = 'PENDING_APPROVAL' | 'BLOCKED' | 'FAILED';

export interface DealDraftResult {
  product_name: string;
  status: DealDraftStatus;
  approval_id: string | null;
  title: string | null;
  saving_percent: number;
  telegram_notified: boolean;
  compliance_violations: string[];
  error?: string;
  dead_letter_id?: string | null;
}

export interface DealArbitrageRunResult {
  agent_id: string;
  feed_source: string;
  items_checked: number;
  rejected_items: RejectedFeedItem[];
  candidates_found: number;
  drafts: DealDraftResult[];
  pending_count: number;
  blocked_count: number;
  failed_count: number;
  circuit_state: CircuitState;
}

// ---------------------------------------------------------------------------
// Agent
// ---------------------------------------------------------------------------

export class DealArbitrageAgent {
  private readonly breaker: CircuitBreaker;
  private readonly approvals: ApprovalQueueStore;
  private readonly notifier?: TelegramApprovalNotifier;
  private readonly now: () => string;
  private readonly nextId: () => string;

  constructor(deps: DealArbitrageDeps) {
    this.breaker = new CircuitBreaker({
      health: deps.health,
      deadLetters: deps.deadLetters,
      now: deps.now,
      nextId: deps.nextId,
    });
    this.approvals = deps.approvals;
    this.notifier = deps.notifier;
    this.now = deps.now ?? (() => new Date().toISOString());
    this.nextId = deps.nextId ?? createId;
  }

  async run(rawFeed: unknown): Promise<DealArbitrageRunResult> {
    const feed = normalizePriceFeed(rawFeed);
    const candidates = findDealCandidates(feed.items);
    const drafts: DealDraftResult[] = [];

    for (const candidate of candidates) {
      const taskPayload = {
        action: 'draft_deal',
        product_name: candidate.product_name,
        cheapest_price: candidate.cheapest_price,
        avg_price: candidate.avg_price,
      };

      const outcome = await this.breaker.execute(AGENT_ID, taskPayload, () =>
        this.processCandidate(candidate),
      );

      if (outcome.ok) {
        drafts.push(outcome.value);
      } else {
        drafts.push({
          product_name: candidate.product_name,
          status: 'FAILED',
          approval_id: null,
          title: null,
          saving_percent: candidate.saving_percent,
          telegram_notified: false,
          compliance_violations: [],
          error: outcome.error,
          dead_letter_id: outcome.dead_letter ? outcome.dead_letter.id : null,
        });
      }
    }

    // With no candidates there is no task to run, but the agent is still alive.
    if (candidates.length === 0) {
      await this.breaker.recordSuccess(AGENT_ID);
    }

    const health = await this.breaker.getHealth(AGENT_ID);

    return {
      agent_id: AGENT_ID,
      feed_source: feed.source,
      items_checked: feed.items.length,
      rejected_items: feed.rejected,
      candidates_found: candidates.length,
      drafts,
      pending_count: drafts.filter((draft) => draft.status === 'PENDING_APPROVAL').length,
      blocked_count: drafts.filter((draft) => draft.status === 'BLOCKED').length,
      failed_count: drafts.filter((draft) => draft.status === 'FAILED').length,
      circuit_state: health ? health.circuit_state : 'CLOSED',
    };
  }

  private async processCandidate(candidate: DealCandidate): Promise<DealDraftResult> {
    const draft = buildDealDraft(candidate);
    const { item, compliance } = toApprovalQueueItem(draft, {
      id: this.nextId(),
      now: this.now(),
    });

    // Store the row first. Passing drafts are PENDING; blocked drafts are REJECTED.
    await this.approvals.insert(item);

    if (!compliance.passed) {
      return {
        product_name: candidate.product_name,
        status: 'BLOCKED',
        approval_id: item.id,
        title: item.title,
        saving_percent: candidate.saving_percent,
        telegram_notified: false,
        compliance_violations: compliance.violations.map((violation) => violation.rule),
      };
    }

    let notified = false;
    if (this.notifier) {
      try {
        const result = await this.notifier.sendApprovalCard({
          id: item.id,
          type: 'DEAL',
          title: item.title,
          summary: `Save ${candidate.saving_percent}% vs average: ${formatUsd(candidate.cheapest_price)} vs ${formatUsd(candidate.avg_price)}`,
        });
        notified = result.ok === true;
      } catch {
        // The approval row is already saved. A Telegram failure must not lose it.
        notified = false;
      }
    }

    return {
      product_name: candidate.product_name,
      status: 'PENDING_APPROVAL',
      approval_id: item.id,
      title: item.title,
      saving_percent: candidate.saving_percent,
      telegram_notified: notified,
      compliance_violations: [],
    };
  }
}
