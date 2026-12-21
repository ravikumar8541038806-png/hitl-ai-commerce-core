// GET /api/health — overall system status and per-agent health.

import type { AgentHealth } from '../../../../core/types';
import { listAgentHealth } from '../db';
import type { Env } from '../env';
import { registry } from '../orchestrator';
import { missionReport, canPrepare } from '../missions';
import { json } from '../http';

export type OverallStatus = 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN';

export interface HealthSummary {
  status: OverallStatus;
  counts: {
    green: number;
    yellow: number;
    red: number;
    open_circuits: number;
  };
}

export function summarizeHealth(agents: AgentHealth[]): HealthSummary {
  const counts = { green: 0, yellow: 0, red: 0, open_circuits: 0 };
  for (const agent of agents) {
    if (agent.status === 'GREEN') counts.green += 1;
    if (agent.status === 'YELLOW') counts.yellow += 1;
    if (agent.status === 'RED') counts.red += 1;
    if (agent.circuit_state === 'OPEN') counts.open_circuits += 1;
  }

  let status: OverallStatus;
  if (agents.length === 0) {
    status = 'UNKNOWN';
  } else if (counts.red > 0 || counts.open_circuits > 0) {
    status = 'RED';
  } else if (counts.yellow > 0) {
    status = 'YELLOW';
  } else {
    status = 'GREEN';
  }

  return { status, counts };
}

export async function handleHealth(env: Env): Promise<Response> {
  const agents = await listAgentHealth(env.DB);
  const summary = summarizeHealth(agents);
  const runs = await env.DB.prepare('SELECT * FROM run_history ORDER BY rowid DESC LIMIT 20').all();
  const watchdog = agents.find(a => a.agent_id === '06_watchdog_radar');
  if (!watchdog || Date.parse(watchdog.last_heartbeat) < Date.now()-900000) summary.status = 'RED';
  return json({
    status: summary.status,
    generated_at: new Date().toISOString(),
    counts: summary.counts,
    registry: await registry(env),
    missions: canPrepare(env) ? await missionReport(env) : null,
    expected: { manual:['04_deal_arbitrage'], scheduled:['06_watchdog_radar'] },
    recent_runs:runs.results,
    agents,
  });
}
