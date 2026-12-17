// Dry run: deal discovery -> compliance check -> approval queue -> Telegram card (fake)
// -> Watchdog Radar health check -> /status text. No network calls are made.
//
// Run with: npm run test:dry-run

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AGENT_ID as DEAL_AGENT_ID,
  DealArbitrageAgent,
  MIN_SAVING_PERCENT,
} from '../agents/04_deal_arbitrage';
import type {
  ApprovalCardMessage,
  ApprovalQueueStore,
  TelegramApprovalNotifier,
} from '../agents/04_deal_arbitrage';
import {
  STALE_HEARTBEAT_MS,
  WATCHDOG_AGENT_ID,
  formatHealthSummaryForTelegram,
  runWatchdogCheck,
} from '../agents/06_watchdog_radar';
import type { WatchdogStore } from '../agents/06_watchdog_radar';
import type { AgentHealthStore, DeadLetterStore } from '../core/circuit_breaker';
import type {
  AgentHealth,
  ApprovalQueueInsert,
  DeadLetterItem,
} from '../core/types';

// ---------------------------------------------------------------------------
// In-memory stores (stand-ins for D1 and Telegram)
// ---------------------------------------------------------------------------

class MemoryHealthStore implements AgentHealthStore {
  readonly rows = new Map<string, AgentHealth>();

  get(agentId: string): AgentHealth | null {
    const row = this.rows.get(agentId);
    return row ? { ...row } : null;
  }

  save(health: AgentHealth): void {
    this.rows.set(health.agent_id, { ...health });
  }

  list(): AgentHealth[] {
    return Array.from(this.rows.values())
      .map((row) => ({ ...row }))
      .sort((a, b) => a.agent_id.localeCompare(b.agent_id));
  }
}

class MemoryDeadLetterStore implements DeadLetterStore {
  readonly items: DeadLetterItem[] = [];

  insert(item: DeadLetterItem): void {
    this.items.push({ ...item });
  }
}

class MemoryApprovalStore implements ApprovalQueueStore {
  readonly items: ApprovalQueueInsert[] = [];

  insert(item: ApprovalQueueInsert): void {
    this.items.push({ ...item });
  }
}

class FailingApprovalStore implements ApprovalQueueStore {
  insert(): void {
    throw new Error('Simulated database write failure.');
  }
}

class FakeTelegramNotifier implements TelegramApprovalNotifier {
  readonly cards: ApprovalCardMessage[] = [];

  sendApprovalCard(card: ApprovalCardMessage): { ok: boolean } {
    this.cards.push({ ...card });
    return { ok: true };
  }
}

function makeWatchdogStore(
  health: MemoryHealthStore,
  deadLetters: MemoryDeadLetterStore,
): WatchdogStore {
  return {
    listAgents: () => health.list(),
    countDeadLetters: () => deadLetters.items.length,
    markStaleRed: (agentId, reason) => {
      const agent = health.rows.get(agentId);
      if (!agent) return;
      health.rows.set(agentId, {
        ...agent,
        status: 'RED',
        last_error: agent.status === 'RED' ? agent.last_error : reason,
      });
    },
    touchHeartbeat: (agentId, nowIso) => {
      const agent = health.rows.get(agentId);
      if (agent) {
        health.rows.set(agentId, { ...agent, last_heartbeat: nowIso });
      } else {
        health.rows.set(agentId, {
          agent_id: agentId,
          status: 'GREEN',
          last_heartbeat: nowIso,
          error_count: 0,
          circuit_state: 'CLOSED',
          last_error: null,
        });
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Fixed clock and seed data
// ---------------------------------------------------------------------------

const NOW = new Date('2026-12-17T12:00:00.000Z');

function minutesAgo(minutes: number): string {
  return new Date(NOW.getTime() - minutes * 60000).toISOString();
}

function seedAgents(health: MemoryHealthStore): void {
  const rows: AgentHealth[] = [
    { agent_id: '01_scout', status: 'GREEN', last_heartbeat: minutesAgo(2), error_count: 0, circuit_state: 'CLOSED', last_error: null },
    { agent_id: '02_compliance_filter', status: 'GREEN', last_heartbeat: minutesAgo(40), error_count: 0, circuit_state: 'CLOSED', last_error: null },
    { agent_id: '03_content_drafter', status: 'YELLOW', last_heartbeat: minutesAgo(5), error_count: 1, circuit_state: 'CLOSED', last_error: 'Draft request timed out.' },
    { agent_id: '05_quote_drafter', status: 'RED', last_heartbeat: minutesAgo(30), error_count: 3, circuit_state: 'OPEN', last_error: 'Quote service returned HTTP 500.' },
    { agent_id: WATCHDOG_AGENT_ID, status: 'GREEN', last_heartbeat: minutesAgo(1), error_count: 0, circuit_state: 'CLOSED', last_error: null },
  ];
  for (const row of rows) health.save(row);
}

function heading(title: string): void {
  console.log('\n' + '='.repeat(64));
  console.log(title);
  console.log('='.repeat(64));
}

function formatCardText(card: ApprovalCardMessage): string {
  const lines = [`Approval needed: ${card.type}`, card.title];
  if (card.summary) lines.push(card.summary);
  lines.push(`ID: ${card.id}`, '', 'Buttons: [Approve] [Reject]');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Part 1: main loop
// ---------------------------------------------------------------------------

async function runMainLoop(): Promise<void> {
  heading('1. Deal discovery -> compliance -> approval queue -> Telegram card');

  const feedPath = new URL('../agents/04_deal_arbitrage/sample-feed.json', import.meta.url);
  const feed: unknown = JSON.parse(readFileSync(feedPath, 'utf8'));

  const health = new MemoryHealthStore();
  const deadLetters = new MemoryDeadLetterStore();
  const approvals = new MemoryApprovalStore();
  const notifier = new FakeTelegramNotifier();
  seedAgents(health);

  let idCounter = 0;
  const agent = new DealArbitrageAgent({
    health,
    deadLetters,
    approvals,
    notifier,
    now: () => NOW.toISOString(),
    nextId: () => `dryrun-deal-${++idCounter}`,
  });

  const result = await agent.run(feed);

  console.log(`Agent: ${result.agent_id}`);
  console.log(`Feed: ${result.feed_source}`);
  console.log(`Items checked: ${result.items_checked} | Rejected items: ${result.rejected_items.length}`);
  console.log(`Minimum saving: ${MIN_SAVING_PERCENT}% | Candidates found: ${result.candidates_found}`);
  console.log(`Drafts: ${result.pending_count} pending, ${result.blocked_count} blocked, ${result.failed_count} failed`);
  console.log(`Circuit state: ${result.circuit_state}`);

  console.log('\nDrafts:');
  for (const draft of result.drafts) {
    console.log(
      `- ${draft.product_name}: ${draft.status}, save ${draft.saving_percent}%, approval ${draft.approval_id}, telegram ${draft.telegram_notified ? 'sent (fake)' : 'not sent'}`,
    );
  }

  console.log('\nApproval queue rows:');
  for (const item of approvals.items) {
    console.log(
      `- ${item.id} | ${item.type} | status=${item.status} | compliance=${item.compliance_status} | ${item.title}`,
    );
  }

  console.log('\nSample approval row payload (first item):');
  console.log(approvals.items[0]?.payload_json ?? '(none)');

  console.log('\nFake Telegram approval card (first item):');
  console.log(notifier.cards[0] ? formatCardText(notifier.cards[0]) : '(none)');

  // Assertions for the main loop.
  assert.equal(result.candidates_found, 6, 'Expected 6 deals at least 15% below average');
  assert.equal(result.pending_count, 6, 'All 6 drafts should be PENDING');
  assert.equal(result.blocked_count, 0, 'No draft should be blocked');
  assert.equal(result.failed_count, 0, 'No draft should fail');
  assert.equal(approvals.items.length, 6, 'Six rows should be in approval_queue');
  assert.equal(notifier.cards.length, 6, 'Six Telegram cards should be sent');
  assert.equal(deadLetters.items.length, 0, 'No dead letters expected');
  for (const item of approvals.items) {
    assert.equal(item.status, 'PENDING');
    assert.equal(item.compliance_status, 'PASSED');
    assert.match(item.payload_json, /affiliate/i, 'Draft must include the affiliate disclosure');
    assert.match(item.payload_json, /commission/i, 'Draft must include the commission wording');
  }
  const dealHealth = health.get(DEAL_AGENT_ID);
  assert.ok(dealHealth, 'Deal agent should have a health row');
  assert.equal(dealHealth.status, 'GREEN');
  assert.equal(dealHealth.circuit_state, 'CLOSED');

  // -------------------------------------------------------------------------
  // Part 2: Watchdog Radar check and /status text
  // -------------------------------------------------------------------------

  heading('2. Watchdog Radar health check + Telegram /status text');

  const watchdogStore = makeWatchdogStore(health, deadLetters);
  const check = await runWatchdogCheck(watchdogStore, NOW);

  console.log(`Checked at: ${check.checked_at}`);
  console.log(`Overall: ${check.overall}`);
  console.log(`Counts: ${JSON.stringify(check.counts)}`);
  console.log(`Stale agents: ${check.stale_agents.join(', ') || '(none)'}`);
  console.log(`Red agents: ${check.red_agents.join(', ') || '(none)'}`);
  console.log(`Newly marked RED: ${check.newly_marked_red.join(', ') || '(none)'}`);
  console.log(`Dead-letter queue count: ${check.dead_letter_count}`);

  const statusText = formatHealthSummaryForTelegram(check, check.agents);
  console.log('\nTelegram /status message:');
  console.log(statusText);

  assert.ok(check.stale_agents.includes('02_compliance_filter'), 'Stale GREEN agent must be detected');
  assert.ok(check.stale_agents.includes('05_quote_drafter'), 'Stale RED agent must be detected');
  assert.ok(check.newly_marked_red.includes('02_compliance_filter'), 'Stale GREEN agent must be marked RED');
  assert.equal(check.overall, 'RED');
  assert.equal(check.dead_letter_count, 0);
  assert.equal(health.get('02_compliance_filter')?.status, 'RED');
  assert.ok(statusText.includes('ClearDeal Hub status: RED'));
  assert.ok(statusText.includes('DLQ: 0'));
  assert.ok(statusText.includes('05_quote_drafter'));
}

// ---------------------------------------------------------------------------
// Part 3: failure drill (isolated stores) — breaker opens and tasks go to DLQ
// ---------------------------------------------------------------------------

async function runFailureDrill(): Promise<void> {
  heading('3. Failure drill (isolated): breaker opens after 3 failures -> dead_letter_queue');

  const health = new MemoryHealthStore();
  const deadLetters = new MemoryDeadLetterStore();
  seedAgents(health);

  let idCounter = 0;
  const agent = new DealArbitrageAgent({
    health,
    deadLetters,
    approvals: new FailingApprovalStore(),
    now: () => NOW.toISOString(),
    nextId: () => `dryrun-fail-${++idCounter}`,
  });

  const singleItemFeed = {
    source: 'Failure drill feed',
    items: [
      {
        product_name: 'Failure Drill Sample Product',
        category: 'Test',
        cheapest_price: 50,
        avg_price: 100,
        affiliate_url: 'https://example.com/deals/failure-drill',
        source_name: 'Test Source',
      },
    ],
  };

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const result = await agent.run(singleItemFeed);
    const row = health.get(DEAL_AGENT_ID);
    console.log(
      `Attempt ${attempt}: failed=${result.failed_count}, circuit=${result.circuit_state}, status=${row?.status}, errors=${row?.error_count}, DLQ=${deadLetters.items.length}`,
    );
  }

  const afterThree = health.get(DEAL_AGENT_ID);
  assert.ok(afterThree);
  assert.equal(afterThree.circuit_state, 'OPEN', 'Circuit must open after 3 failures');
  assert.equal(afterThree.status, 'RED');
  assert.equal(deadLetters.items.length, 1, 'The third failed task must go to dead_letter_queue');
  assert.equal(deadLetters.items[0].agent_id, DEAL_AGENT_ID);
  assert.equal(deadLetters.items[0].retry_count, 0);

  // A fourth call must not run the task; it goes straight to the dead-letter queue.
  const fourth = await agent.run(singleItemFeed);
  console.log(
    `Attempt 4 (circuit OPEN): failed=${fourth.failed_count}, circuit=${fourth.circuit_state}, DLQ=${deadLetters.items.length}`,
  );
  assert.equal(fourth.failed_count, 1);
  assert.equal(deadLetters.items.length, 2, 'A task blocked by an OPEN circuit must go to dead_letter_queue');
  assert.ok(deadLetters.items[1].error_reason.includes('Circuit is OPEN'));

  console.log('\nDead-letter queue rows:');
  for (const item of deadLetters.items) {
    console.log(`- ${item.id} | ${item.agent_id} | ${item.error_reason} | payload=${item.task_payload_json}`);
  }
}

async function main(): Promise<void> {
  console.log('ClearDeal Hub dry run — no external posts, no real Telegram messages, no network calls.');
  console.log(`Stale heartbeat threshold: ${STALE_HEARTBEAT_MS / 60000} minutes`);

  await runMainLoop();
  await runFailureDrill();

  heading('Dry run passed');
  console.log('Deal discovery, compliance guard, approval queue, Telegram card (fake), and Watchdog Radar all work.');
}

main().catch((error) => {
  console.error('\nDry run FAILED:');
  console.error(error);
  process.exitCode = 1;
});
