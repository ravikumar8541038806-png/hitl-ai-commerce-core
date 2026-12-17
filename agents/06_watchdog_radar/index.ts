// 06_watchdog_radar — checks agent heartbeats, finds stale or RED agents,
// counts the dead-letter queue, and formats the Telegram /status summary.

import type { AgentHealth } from '../../core/types';

export const WATCHDOG_AGENT_ID = '06_watchdog_radar';
export const STALE_HEARTBEAT_MS = 15 * 60 * 1000;

export type OverallStatus = 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN';

export interface WatchdogSummary {
  overall: OverallStatus;
  counts: {
    green: number;
    yellow: number;
    red: number;
    open_circuits: number;
    stale: number;
  };
  stale_agents: string[];
  /** Agents with status RED or an OPEN circuit. */
  red_agents: string[];
  dead_letter_count: number;
  checked_at: string;
}

export interface WatchdogCheckResult extends WatchdogSummary {
  agents: AgentHealth[];
  /** Agents that this check changed to RED because their heartbeat is stale. */
  newly_marked_red: string[];
}

/** Storage port. Connect this to D1 in the Worker, or to memory in a dry run. */
export interface WatchdogStore {
  listAgents(): Promise<AgentHealth[]> | AgentHealth[];
  countDeadLetters(): Promise<number> | number;
  markStaleRed(agentId: string, reason: string): Promise<void> | void;
  touchHeartbeat(agentId: string, now: string): Promise<void> | void;
}

function toTime(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

/** Agents whose last heartbeat is older than `staleMs` (or has an invalid date). */
export function findStaleAgents(
  agents: AgentHealth[],
  now: Date | string = new Date(),
  staleMs: number = STALE_HEARTBEAT_MS,
): AgentHealth[] {
  const cutoff = toTime(now) - staleMs;
  return agents.filter((agent) => {
    const heartbeat = new Date(agent.last_heartbeat).getTime();
    return !Number.isFinite(heartbeat) || heartbeat < cutoff;
  });
}

/** Builds the health summary from agent rows and the dead-letter queue count. */
export function buildWatchdogSummary(
  agents: AgentHealth[],
  deadLetterCount: number,
  now: Date | string = new Date(),
  staleMs: number = STALE_HEARTBEAT_MS,
): WatchdogSummary {
  const checkedAt = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const staleAgents = findStaleAgents(agents, checkedAt, staleMs);

  const counts = { green: 0, yellow: 0, red: 0, open_circuits: 0, stale: staleAgents.length };
  const redIds = new Set<string>();

  for (const agent of agents) {
    if (agent.status === 'GREEN') counts.green += 1;
    else if (agent.status === 'YELLOW') counts.yellow += 1;
    else counts.red += 1;

    if (agent.circuit_state === 'OPEN') {
      counts.open_circuits += 1;
      redIds.add(agent.agent_id);
    }
    if (agent.status === 'RED') redIds.add(agent.agent_id);
  }

  let overall: OverallStatus;
  if (agents.length === 0) overall = 'UNKNOWN';
  else if (counts.red > 0 || counts.open_circuits > 0 || counts.stale > 0) overall = 'RED';
  else if (counts.yellow > 0) overall = 'YELLOW';
  else overall = 'GREEN';

  return {
    overall,
    counts,
    stale_agents: staleAgents.map((agent) => agent.agent_id),
    red_agents: Array.from(redIds),
    dead_letter_count: Math.max(0, Math.trunc(Number(deadLetterCount) || 0)),
    checked_at: checkedAt,
  };
}

function formatHeartbeat(iso: string, nowIso: string): string {
  const time = new Date(iso).getTime();
  const now = new Date(nowIso).getTime();
  if (!Number.isFinite(time) || !Number.isFinite(now)) return 'unknown';
  const diff = now - time;
  const abs = Math.abs(diff);
  if (abs < 45000) return 'just now';
  const suffix = diff >= 0 ? 'ago' : 'from now';
  const minutes = Math.round(abs / 60000);
  if (minutes < 60) return `${minutes} min ${suffix}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ${suffix}`;
  return `${Math.round(hours / 24)} d ${suffix}`;
}

/**
 * Concise plain-text health summary for the Telegram /status command.
 * Lists only agents that need attention, plus the dead-letter queue count.
 */
export function formatHealthSummaryForTelegram(
  summary: WatchdogSummary,
  agents: AgentHealth[],
): string {
  const lines: string[] = [];
  lines.push(`ClearDeal Hub status: ${summary.overall}`);
  lines.push(
    `Agents: ${summary.counts.green} GREEN, ${summary.counts.yellow} YELLOW, ${summary.counts.red} RED | Open circuits: ${summary.counts.open_circuits} | Stale: ${summary.counts.stale} | DLQ: ${summary.dead_letter_count}`,
  );

  const staleIds = new Set(summary.stale_agents);
  const attention = agents.filter(
    (agent) =>
      agent.status !== 'GREEN' ||
      agent.circuit_state === 'OPEN' ||
      staleIds.has(agent.agent_id),
  );

  if (agents.length === 0) {
    lines.push('No agent heartbeats recorded yet.');
  } else if (attention.length === 0) {
    lines.push('All agents are healthy.');
  } else {
    lines.push('Needs attention:');
    for (const agent of attention) {
      const parts = [
        `${agent.agent_id}: ${agent.status}`,
        `circuit ${agent.circuit_state}`,
        `errors ${agent.error_count}`,
        `heartbeat ${formatHeartbeat(agent.last_heartbeat, summary.checked_at)}`,
      ];
      if (staleIds.has(agent.agent_id)) parts.push('STALE');
      lines.push(`- ${parts.join(', ')}`);
      if (agent.last_error) lines.push(`  last error: ${agent.last_error}`);
    }
  }

  if (summary.dead_letter_count > 0) {
    lines.push(`Dead-letter queue: ${summary.dead_letter_count} task(s) waiting for retry.`);
  }

  return lines.join('\n');
}

/**
 * Runs one Watchdog Radar check:
 * - records the Watchdog's own heartbeat,
 * - marks stale agents RED (only agents that are not RED already),
 * - counts dead-letter tasks,
 * - returns the summary and the Telegram-ready text.
 */
export async function runWatchdogCheck(
  store: WatchdogStore,
  now: Date = new Date(),
  staleMs: number = STALE_HEARTBEAT_MS,
): Promise<WatchdogCheckResult> {
  const nowIso = now.toISOString();
  await store.touchHeartbeat(WATCHDOG_AGENT_ID, nowIso);

  let agents = await store.listAgents();
  const stale = findStaleAgents(agents, now, staleMs);
  const newlyMarked: string[] = [];

  for (const agent of stale) {
    if (agent.status !== 'RED') {
      await store.markStaleRed(
        agent.agent_id,
        `Watchdog Radar: heartbeat overdue since ${agent.last_heartbeat}`,
      );
      newlyMarked.push(agent.agent_id);
    }
  }

  if (newlyMarked.length > 0) {
    agents = await store.listAgents();
  }

  const deadLetterCount = await store.countDeadLetters();
  const summary = buildWatchdogSummary(agents, deadLetterCount, now, staleMs);

  return {
    ...summary,
    agents,
    newly_marked_red: newlyMarked,
  };
}
