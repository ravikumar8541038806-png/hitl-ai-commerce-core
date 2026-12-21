import {requirements} from '../../../core/research';
import type {Env} from './env';
import { agents, engines, type Task } from '../../../core/framework';
import {runWatchdogRadar} from './watchdog';
import {runMissionTick} from './missions';

const dailyCap = 48;
const scanAgent = '04_deal_arbitrage';
export function enabled(env:Env) {
  return env.GLOBAL_PAUSE !== 'true' && env.DEALS_ENABLED === 'true' &&
    (env.STAGE === 'test' || env.STAGE === 'local');
}
export async function registry(env:Env) {
  const health = await env.DB.prepare("SELECT circuit_state FROM agents_health WHERE agent_id=?").bind(scanAgent).first();
  const usage = await env.DB.prepare("SELECT runs FROM usage_day WHERE day=date('now') AND engine='AFFILIATE'").first();
  return { agents, engines:engines.map(id=>({
    id, requirements:requirements[id], namespace:id.toLowerCase(), enabled:id==='AFFILIATE' && enabled(env) && health?.circuit_state!=='OPEN',
    cap:id==='AFFILIATE'?dailyCap:0, paidMinor:0, runs:id==='AFFILIATE'?Number(usage?.runs??0):0
  })) };
}
export async function enqueue(env:Env,key:string,priority:number) {
  if (!enabled(env)) return false;
  const result = await env.DB.prepare(`INSERT OR IGNORE INTO tasks(id,engine,agent,input_ref,priority,state)
    SELECT ?,'AFFILIATE',?,'configured_feed',?,'READY' WHERE NOT EXISTS
    (SELECT 1 FROM agents_health WHERE agent_id=? AND circuit_state='OPEN')`)
    .bind(key,scanAgent,priority,scanAgent).run();
  return result.meta.changes===1;
}
export async function claim(env:Env, requested:string|null=null):Promise<Task|null> {
  if (!enabled(env)) return null;
  const lease = crypto.randomUUID();
  const db = env.DB;
  await db.batch([
    db.prepare(`UPDATE tasks SET state=CASE WHEN attempts>=3 THEN 'FAILED' ELSE 'READY' END,
      outcome='LEASE_EXPIRED',lease=NULL WHERE engine='AFFILIATE' AND state='RUNNING' AND lease_until<=unixepoch()`),
    db.prepare(`UPDATE tasks SET state='RUNNING',lease=?,lease_until=unixepoch()+900,attempts=attempts+1
      WHERE id=(SELECT id FROM tasks WHERE state='READY' AND attempts<3 AND due<=unixepoch()
        AND engine='AFFILIATE' AND agent=? AND input_ref='configured_feed' AND (? IS NULL OR id=?)
        ORDER BY priority DESC,due,id LIMIT 1)
      AND NOT EXISTS(SELECT 1 FROM tasks WHERE state='RUNNING' AND engine='AFFILIATE')
      AND NOT EXISTS(SELECT 1 FROM agents_health WHERE agent_id=? AND circuit_state='OPEN')
      AND (SELECT coalesce(sum(runs),0) FROM usage_day WHERE day=date('now'))<?`)
      .bind(lease,scanAgent,requested,requested,scanAgent,dailyCap),
    db.prepare(`INSERT INTO usage_day SELECT date('now'),engine,1 FROM tasks WHERE lease=?
      ON CONFLICT(day,engine) DO UPDATE SET runs=runs+1`).bind(lease)
  ]);
  return db.prepare("SELECT * FROM tasks WHERE lease=? AND state='RUNNING'").bind(lease).first<Task>();
}
export async function finish(env:Env,t:Task,success:boolean,retryable:boolean) {
  const state = success?'DONE':retryable && t.attempts<3?'READY':'FAILED';
  return env.DB.prepare(`UPDATE tasks SET state=?,outcome=?,lease=NULL,lease_until=NULL,
    due=unixepoch()+?,finished_at=CASE WHEN ?<>'READY' THEN CURRENT_TIMESTAMP END
    WHERE id=? AND lease=? AND state='RUNNING' AND lease_until>unixepoch()`)
    .bind(state,success?'SUCCESS':'ERROR',60*2**t.attempts,state,t.id,t.lease).run();
}
export async function dispatch(env:Env,run:(t:Task)=>Promise<Response>,id:string|null=null) {
  const task = await claim(env,id);
  if (!task) return null;
  try {
    const response = await run(task);
    await finish(env,task,response.ok,[408,429,500,502,503,504].includes(response.status));
    return response;
  } catch (err) {
    await finish(env,task,false,true);
    throw err;
  }
}
export async function tick(env:Env,run:(t:Task)=>Promise<Response>) {
  const health = await runWatchdogRadar(env);
  try { await runMissionTick(env); }
  catch { console.error('Mission schedule unavailable'); }
  const interval = Number(env.SCAN_INTERVAL_MINUTES);
  if (enabled(env) && env.DEAL_FEED_URL && Number.isInteger(interval) && interval>=30 && interval<=1440) {
    await enqueue(env,'scheduled:'+Math.floor(Date.now()/(interval*60000)),1);
    await dispatch(env,run);
  }
  return health;
}
