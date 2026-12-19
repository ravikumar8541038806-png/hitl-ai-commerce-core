// Watchdog Radar: runs on the Cron Trigger every 5 minutes.
// Marks agents with an old heartbeat as RED and sends one Telegram alert.

import { listStaleAgents, markAgentStaleRed, touchHeartbeat } from './db';
import type { Env } from './env';
import { sendTelegramMessage } from './telegram';

export const WATCHDOG_AGENT_ID = '06_watchdog_radar';

/** An agent heartbeat older than this is stale. The cron runs every 5 minutes. */
export const STALE_HEARTBEAT_MS = 15 * 60 * 1000;

export interface WatchdogResult {
  checked_at: string;
  stale_agents: string[];
  newly_stale_agents: string[];
  alerted: boolean;
}

export async function runWatchdogRadar(
  env: Env,
  now: Date = new Date(),
): Promise<WatchdogResult> {
  const nowIso = now.toISOString();
  const cutoffIso = new Date(now.getTime() - STALE_HEARTBEAT_MS).toISOString();

  await env.DB.prepare('DELETE FROM request_limits WHERE minute < ?').bind(Math.floor(now.getTime()/60000)-2).run();
  const stale = await listStaleAgents(env.DB, cutoffIso);
  await touchHeartbeat(env.DB, WATCHDOG_AGENT_ID, nowIso);
  const newlyStale = stale.filter((agent) => agent.status !== 'RED');

  for (const agent of newlyStale) {
    await markAgentStaleRed(
      env.DB,
      agent.agent_id,
      `Watchdog Radar: heartbeat overdue since ${agent.last_heartbeat}`,
    );
  }

  let alerted = false;
  if (newlyStale.length > 0) {
    const lines = [
      'Watchdog Radar alert: agent heartbeat overdue.',
      ...newlyStale.map(
        (agent) => `- ${agent.agent_id}: last heartbeat ${agent.last_heartbeat} (was ${agent.status})`,
      ),
      '',
      'These agents are now RED. Check Admin HQ, then use /fix <agent> after review.',
    ];
    const result = await sendTelegramMessage(env, lines.join('\n'));
    alerted = result.ok;
  }

  await env.DB.prepare("INSERT INTO run_history(id,agent_id,outcome,completed,delivery_failures) VALUES (?,?,'SUCCESS',CURRENT_TIMESTAMP,?)")
    .bind(crypto.randomUUID(),WATCHDOG_AGENT_ID,newlyStale.length && !alerted ? 1 : 0).run();
  return {
    checked_at: nowIso,
    stale_agents: stale.map((agent) => agent.agent_id),
    newly_stale_agents: newlyStale.map((agent) => agent.agent_id),
    alerted,
  };
}
