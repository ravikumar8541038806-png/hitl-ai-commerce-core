import type { Env } from './env';
import type { ApprovalQueueItem } from '../../../core/types';
import {checkDraft,type OutgoingDraft} from '../../../core/compliance_guard';
import {json,errorJson,readJsonBody} from './http';

export interface DeliveryPort {
  deliver(key:string,destination:string,payload:string):Promise<{key:string;destination:string;receipt:string}>;
}

function allowed(env:Env) {
  return env.STAGE==='test' && env.GLOBAL_PAUSE!=='true' && env.EXECUTION_ENABLED==='true' &&
    env.DEALS_ENABLED==='true' && /^mock-[a-z0-9-]{1,40}$/.test(env.MOCK_CHANNEL??'') &&
    env.MOCK_CHANNEL!==env.TELEGRAM_CHAT_ID;
}

async function compose(env:Env,subject:string,style:string,due:number) {
  if (!allowed(env) || !['brief','detail'].includes(style) || !Number.isSafeInteger(due)) return null;
  const row = await env.DB.prepare(`SELECT q.payload_json,v.expires FROM current_offers v
    JOIN approval_queue q ON v.id=q.id JOIN deals d ON d.id=q.id
    WHERE q.id=? AND d.is_published=1 AND q.status='APPROVED' AND q.compliance_status='PASSED'
    AND min(v.expires,v.observed+86400)>?`).bind(subject,due).first<{payload_json:string}>();
  if (!row) return null;
  const source:OutgoingDraft = JSON.parse(row.payload_json);
  if (!source.affiliateUrl || new URL(source.affiliateUrl).origin!==env.MERCHANT_ORIGIN ||
      source.metadata?.source_name!==env.DEAL_SOURCE) return null;
  const body = [style==='detail'?source.body:source.title+'\n'+source.metadata?.disclosure_text,
    source.affiliateUrl,'Privacy and terms: https://portal.test/legal.html'].join('\n');
  const draft:OutgoingDraft = {type:'POST',title:source.title,body,affiliateUrl:source.affiliateUrl,
    flags:source.flags,metadata:{subject,style,due,destination:env.MOCK_CHANNEL}};
  return body.length<=4096 && checkDraft(draft).passed ? draft : null;
}

export async function preparePost(env:Env,request:Request) {
  const input = await readJsonBody<Record<string,unknown>>(request,1500);
  if (!input.ok) return errorJson('Invalid draft.',400);
  const {subject,style,when,prior=null}=input.data;
  if (typeof subject!=='string'||typeof style!=='string'||typeof when!=='string'||
      !/(Z|[+-]\d\d:\d\d)$/.test(when)||(prior!==null && typeof prior!=='string'))
    return errorJson('Include an explicit time zone.',400);
  const due = Math.floor(Date.parse(when)/1000);
  const draft = await compose(env,subject,style,due);
  if (!draft) return errorJson('Offer or channel unavailable.',409);
  const id = crypto.randomUUID();
  const db = env.DB;
  const [insert] = await db.batch([
    db.prepare(`INSERT INTO approval_queue(id,type,title,payload_json,compliance_status,target,expires_at)
      SELECT ?,'POST',?,?,'PASSED',?,expires_at FROM approval_queue WHERE id=? AND
      (? IS NULL OR EXISTS(SELECT 1 FROM revisions r WHERE r.id=? AND r.subject=?
      AND NOT EXISTS(SELECT 1 FROM revisions WHERE prior=r.id)
      AND NOT EXISTS(SELECT 1 FROM execution_outbox WHERE approval_id=r.id AND state<>'QUEUED')))`)
      .bind(id,draft.title,JSON.stringify(draft),env.MOCK_CHANNEL,subject,prior,prior,subject),
    db.prepare('INSERT INTO revisions SELECT id,?,?,? FROM approval_queue WHERE id=?').bind(subject,prior,due,id),
    db.prepare("UPDATE execution_outbox SET state='FAILED' WHERE approval_id=? AND EXISTS(SELECT 1 FROM revisions WHERE id=?)").bind(prior,id),
    db.prepare(`UPDATE approval_queue SET status='REJECTED',decision_source='SUPERSEDED',decided_at=CURRENT_TIMESTAMP
      WHERE status='PENDING' AND id=? AND EXISTS(SELECT 1 FROM revisions WHERE id=?)`).bind(prior,id)
  ]);
  return insert.meta.changes ? json({id,draft},201) : errorJson('Revision unavailable.',409);
}

async function current(env:Env,item:ApprovalQueueItem) {
  try {
    const {subject,style,due} = JSON.parse(item.payload_json).metadata;
    const draft = await compose(env,subject,style,due);
    return !!draft && JSON.stringify(draft)===item.payload_json;
  } catch { return false; }
}

const gate = `q.compliance_status='PASSED' AND unixepoch(q.expires_at)>unixepoch()
  AND NOT EXISTS(SELECT 1 FROM revisions WHERE prior=q.id)
  AND EXISTS(SELECT 1 FROM revisions r JOIN current_offers v ON r.subject=v.id WHERE r.id=q.id)
  AND EXISTS(SELECT 1 FROM agents_health WHERE agent_id='04_deal_arbitrage' AND circuit_state='CLOSED')`;

export async function approveDelivery(env:Env,item:ApprovalQueueItem) {
  if (!await current(env,item)) return false;
  const nonce = crypto.randomUUID();
  const [approved] = await env.DB.batch([
    env.DB.prepare(`UPDATE approval_queue AS q SET status='APPROVED',decision_id=?,decided_by='OWNER',
      decision_source='HQ',decided_at=CURRENT_TIMESTAMP WHERE q.id=? AND q.status='PENDING' AND q.target=? AND ${gate}`)
      .bind(nonce,item.id,env.MOCK_CHANNEL),
    env.DB.prepare(`INSERT INTO execution_outbox(approval_id,target,payload_json,state)
      SELECT id,target,payload_json,'QUEUED' FROM approval_queue WHERE decision_id=?`).bind(nonce)
  ]);
  return approved.meta.changes===1;
}

// Only called by the isolated test harness. No live transport is wired.
export async function deliver(env:Env,id:string,port:DeliveryPort) {
  const item = await env.DB.prepare("SELECT * FROM approval_queue WHERE id=? AND type='POST'").bind(id).first<ApprovalQueueItem>();
  if (!item || !await current(env,item)) return false;
  const db = env.DB;
  const claim = await db.prepare(`UPDATE execution_outbox SET state='EXECUTING',attempts=attempts+1,claimed_at=unixepoch()
    WHERE approval_id=? AND state='QUEUED' AND target=? AND payload_json=?
    AND EXISTS(SELECT 1 FROM approval_queue q JOIN revisions r ON r.id=q.id
    WHERE q.id=? AND q.status='APPROVED' AND r.due<=unixepoch() AND ${gate})`)
    .bind(id,env.MOCK_CHANNEL,item.payload_json,id).run();
  if (!claim.meta.changes) return false;
  try {
    const result = await port.deliver(id,env.MOCK_CHANNEL!,item.payload_json);
    if (await reconcile(env,id,result)) return true;
  } catch { /* no automatic resend on ambiguous outcomes */ }
  await db.prepare("UPDATE execution_outbox SET state='UNKNOWN' WHERE approval_id=? AND state='EXECUTING'").bind(id).run();
  return false;
}

export async function reconcile(env:Env,id:string,result:{key:string;destination:string;receipt:string}) {
  if (env.STAGE!=='test'||result.key!==id||!result.receipt||result.destination!==env.MOCK_CHANNEL) return false;
  const updated = await env.DB.prepare(`UPDATE execution_outbox SET state='SUCCEEDED',receipt=?,completed_at=CURRENT_TIMESTAMP
    WHERE approval_id=? AND target=? AND state IN ('EXECUTING','UNKNOWN')`).bind(result.receipt,id,result.destination).run();
  return updated.meta.changes===1;
}

export async function briefing(env:Env) {
  const metrics = await env.DB.prepare(`SELECT
    (SELECT count(*) FROM impressions WHERE seen>=date('now')) AS views,
    (SELECT count(*) FROM impressions i WHERE seen>=date('now') AND EXISTS
      (SELECT 1 FROM click_events e WHERE e.offer=i.offer AND e.visit=i.visit AND e.created_at>=date('now'))) AS unique_clicks,
    (SELECT count(*) FROM approval_queue WHERE status='PENDING') AS backlog,
    (SELECT count(*) FROM execution_outbox WHERE state IN ('UNKNOWN','FAILED')) AS failures`)
    .first<{views:number;unique_clicks:number}>();
  const balances = await env.DB.prepare(`SELECT currency,
    sum(CASE WHEN state='PENDING' THEN minor ELSE 0 END) pending,
    sum(CASE WHEN state='CONFIRMED' THEN minor ELSE 0 END) confirmed
    FROM (SELECT v.currency,c.minor,c.state,row_number() OVER(PARTITION BY c.reference ORDER BY c.rowid DESC) AS seq
      FROM commissions c JOIN click_events e ON e.id=c.click JOIN offer_versions v ON v.id=e.offer)
    WHERE seq=1 GROUP BY currency`).all();
  return json({period:'UTC today',testOnly:env.STAGE==='test',balances:balances.results,...metrics,ctr:metrics?.views ? metrics.unique_clicks/metrics.views:null});
}
