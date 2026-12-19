// POST /api/hq/agents/deal-arbitrage/run — manual trigger for 04_deal_arbitrage.

import {
  type LoadedDealFeed,
  FeedLoadError,
  createDealArbitrageAgent,
  loadDealFeed,
} from '../adapters/deal-arbitrage';
import { inspectFeed } from '../../../../agents/01_scout';
import type { Task, SourceAdapter } from '../../../../core/framework';
import { dispatch, enqueue, enabled } from '../orchestrator';
import type { Env } from '../env';
import { errorJson, json, requireAdmin } from '../http';

export async function handleRunDealArbitrage(request: Request, env: Env): Promise<Response> {
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  if (!enabled(env) ||
      await env.DB.prepare("SELECT 1 FROM agents_health WHERE agent_id='04_deal_arbitrage' AND circuit_state='OPEN'").first())
    return errorJson('Scan disabled.',409);
  const retry = new URL(request.url).searchParams.get('retry');
  const run = crypto.randomUUID();
  if (retry) {
    // Only replay ingestion failures. Never replay old business payloads.
    const [claim] = await env.DB.batch([
      env.DB.prepare(`UPDATE dead_letter_queue SET retry_count=retry_count+1
        WHERE id=? AND agent_id='04_deal_arbitrage' AND task_payload_json='{"action":"load_feed"}'
        AND retry_count<3 AND NOT EXISTS(SELECT 1 FROM retry_history WHERE letter_id=?
        AND attempted_at>datetime('now','-1 minute'))`).bind(retry,retry),
      env.DB.prepare("INSERT INTO retry_history(id,letter_id,actor) SELECT ?,?,'HQ' WHERE changes()=1").bind(run,retry)
    ]);
    if (!claim.meta.changes) return errorJson('Retry unavailable.',409);
  }
  const key = retry ? 'retry:'+run : 'manual:'+Math.floor(Date.now()/60000);
  if (!await enqueue(env,key,10)) return errorJson('Scan already requested or paused.',409);
  return await dispatch(env,task=>executeScan(env,task),key) ?? errorJson('Queued. Check budget and running tasks.',409);
}

export async function executeScan(env:Env,task:Task,source:SourceAdapter<LoadedDealFeed>={load:()=>loadDealFeed(env)}):Promise<Response> {
  const run = task.lease;
  await env.DB.prepare("INSERT INTO run_history(id,agent_id,outcome,task_id) VALUES (?,'04_deal_arbitrage','RUNNING',?)").bind(run,task.id).run();
  let loaded;
  try {
    loaded = await source.load();
    if (!inspectFeed(loaded.feed)) throw new FeedLoadError('Invalid or oversized feed.');
  } catch (error) {
    await env.DB.batch([
      env.DB.prepare("UPDATE run_history SET outcome='FEED_FAILED',completed=CURRENT_TIMESTAMP WHERE id=?").bind(run),
      env.DB.prepare(`INSERT OR IGNORE INTO dead_letter_queue VALUES ('feed-load','04_deal_arbitrage',
        '{"action":"load_feed"}','Feed unavailable',0,CURRENT_TIMESTAMP)`),
      env.DB.prepare(`INSERT INTO agents_health VALUES ('04_deal_arbitrage','RED',?,1,'CLOSED','Feed unavailable')
      ON CONFLICT(agent_id) DO UPDATE SET status='RED', error_count=error_count+1,last_error='Feed unavailable',
      last_heartbeat=excluded.last_heartbeat WHERE circuit_state='CLOSED'`).bind(new Date().toISOString())
    ]);
    if (error instanceof FeedLoadError) return errorJson(error.message, 502);
    throw error;
  }

  const agent = createDealArbitrageAgent(env,task);
  const result = await agent.run(loaded.feed);
  const missed = env.PRIVATE_BOT_ENABLED === 'true'
    ? result.drafts.filter(d => d.status === 'PENDING_APPROVAL' && !d.telegram_notified).length : 0;
  await env.DB.batch([
    env.DB.prepare("UPDATE run_history SET outcome=?,delivery_failures=?,completed=CURRENT_TIMESTAMP WHERE id=?")
      .bind(result.failed_count ? 'FAILED' : 'SUCCESS',missed,run),
    env.DB.prepare("DELETE FROM dead_letter_queue WHERE id='feed-load'"),
    ...result.drafts.filter(d => d.status === 'FAILED' && !d.dead_letter_id).map(() =>
      env.DB.prepare(`INSERT INTO dead_letter_queue VALUES (?,'04_deal_arbitrage','{"action":"review_scan"}',
        'Draft failed. Inspect before rescanning.',0,CURRENT_TIMESTAMP)`).bind(crypto.randomUUID()))
  ]);

  if (result.failed_count) return errorJson('Draft failures recorded in HQ.',422);
  return json({
    feed: { source: loaded.source },
    result,
  });
}
