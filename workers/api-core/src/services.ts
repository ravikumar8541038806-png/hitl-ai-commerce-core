import type {Env} from './env';
import type {ApprovalQueueItem} from '../../../core/types';
import {quote} from '../../../agents/05_quote_drafter';
import {readJsonBody,errorJson,json} from './http';
import type {DeliveryPort} from './distribution';
import {findBlockedPhrases} from '../../../core/compliance_guard';

function active(env:Env) {
  return env.STAGE==='test' && env.TEST_SERVICES==='true' &&
    env.GLOBAL_PAUSE!=='true' && env.EXECUTION_ENABLED==='true';
}

export async function services(env:Env,request:Request,path:string) {
  if (!active(env)) return errorJson('Service sandbox disabled.',403);
  const db = env.DB;
  if (path==='/api/hq/products' && request.method==='GET')
    return json({test_only:true,products:(await db.prepare('SELECT * FROM product_drafts LIMIT 50').all()).results});
  if (request.method!=='POST') return errorJson('POST required.',405);
  const input = await readJsonBody<Record<string,unknown>>(request,4000);
  if (!input.ok) return errorJson('Invalid request.',400);
  const id = crypto.randomUUID();
  if (path==='/api/hq/products') {
    const fields = ['title','content','rights','support'].map(k=>input.data[k]);
    if (!fields.every(v=>typeof v==='string' && v.trim() && v.length<=1500 && !findBlockedPhrases(v).length))
      return errorJson('Original content, rights and support required.',400);
    await db.prepare('INSERT INTO product_drafts(id,title,content,rights_ref,support) VALUES (?,?,?,?,?)').bind(id,...fields).run();
    return json({id,status:'DRAFT',test_only:true},201);
  }
  const {order,status}=input.data;
  if (typeof order!=='string') return errorJson('Lead required.',400);
  if (path==='/api/hq/fulfillment') {
    // A quote receipt alone is insufficient. These are owner attestations in the test-only desk.
    if (status==='FULFILLED' && (input.data.proofApproved!==true ||
        input.data.paymentVerified!==true || input.data.filesReceived!==true)) {
      return errorJson('Confirm proof approval, payment and file receipt.',409);
    }
    const transitions = new Map([['FULFILLED','APPROVED'],['CLOSED','FULFILLED'],['CANCELLED','APPROVED']]);
    if (typeof status!=='string'||!transitions.has(status)) return errorJson('Invalid transition.',400);
    const [changed]=await db.batch([
      db.prepare(`UPDATE orders_leads SET status=? WHERE id=? AND status=? AND
        (?='CANCELLED' OR EXISTS(SELECT 1 FROM quote_links l JOIN execution_outbox o ON o.approval_id=l.approval_id
         WHERE l.lead=? AND o.state='SUCCEEDED'))`).bind(status,order,transitions.get(status),status,order),
      db.prepare('INSERT INTO service_history(id,lead,status) SELECT ?,?,? WHERE changes()=1').bind(id,order,status)
    ]);
    return changed.meta.changes?json({status}):errorJson('Transition denied.',409);
  }
  const version = Number(await db.prepare('SELECT count(*)+1 AS n FROM quote_links WHERE lead=?').bind(order).first('n'));
  const draft = quote(input.data,order,version);
  if (!draft||input.data.qualified!==true) return errorJson('Review fit, scope, price, timeline and terms.',400);
  const [created]=await db.batch([
    db.prepare(`INSERT INTO approval_queue(id,type,title,payload_json,compliance_status,target,expires_at)
      SELECT ?,'QUOTE',?,?,'PASSED','mock-lead-'||id,datetime('now','+1 day')
      FROM orders_leads WHERE id=? AND status IN ('NEW','QUOTED') AND consent_at IS NOT NULL
      AND consent_version='inquiry-v1' AND contact LIKE '%@%.test'`).bind(id,draft.title,JSON.stringify(draft),order),
    db.prepare('INSERT INTO quote_links SELECT id,?,? FROM approval_queue WHERE id=?').bind(order,version,id),
    db.prepare("UPDATE orders_leads SET status='QUOTED' WHERE id=? AND EXISTS(SELECT 1 FROM quote_links WHERE approval_id=?)").bind(order,id),
    db.prepare(`UPDATE approval_queue SET status='REJECTED',decision_source='SUPERSEDED',decided_at=CURRENT_TIMESTAMP
      WHERE type='QUOTE' AND status='PENDING' AND id<>? AND EXISTS(SELECT 1 FROM quote_links WHERE approval_id=?)
      AND (id IN (SELECT approval_id FROM quote_links WHERE lead=?) OR
        CASE WHEN json_valid(payload_json) THEN json_extract(payload_json,'$.order_id')=? END)`).bind(id,id,order,order)
  ]);
  return created.meta.changes ? json({id,draft},201):errorJson('Eligible synthetic inquiry required.',409);
}

function valid(item:ApprovalQueueItem) {
  try {
    const m = JSON.parse(item.payload_json).metadata;
    return JSON.stringify(quote(m,m.order,m.version))===item.payload_json;
  } catch { return false; }
}
const eligible = `q.type='QUOTE' AND q.compliance_status='PASSED' AND unixepoch(q.expires_at)>unixepoch()
 AND EXISTS(SELECT 1 FROM quote_links l JOIN orders_leads s ON s.id=l.lead
 WHERE l.approval_id=q.id AND s.consent_version='inquiry-v1' AND s.consent_at IS NOT NULL
 AND q.target='mock-lead-'||s.id AND s.contact LIKE '%@%.test' AND s.status=?)`;

export async function approveQuote(env:Env,item:ApprovalQueueItem) {
  if (!active(env)||!valid(item)) return false;
  const nonce=crypto.randomUUID();
  const [result]=await env.DB.batch([
    env.DB.prepare(`UPDATE approval_queue AS q SET status='APPROVED',decision_id=?,decided_by='OWNER',
      decision_source='HQ',decided_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING' AND ${eligible}`).bind(nonce,item.id,'QUOTED'),
    env.DB.prepare(`INSERT INTO execution_outbox(approval_id,target,payload_json,state)
      SELECT id,target,payload_json,'QUEUED' FROM approval_queue WHERE decision_id=?`).bind(nonce),
    env.DB.prepare(`UPDATE orders_leads SET status='APPROVED',quote_amount=? WHERE id IN
      (SELECT lead FROM quote_links JOIN approval_queue ON id=approval_id WHERE decision_id=?)`)
      .bind(JSON.parse(item.payload_json).metadata.minor/100,nonce)
  ]);
  return result.meta.changes===1;
}

export async function mockQuote(env:Env,id:string,port:DeliveryPort) {
  if (!active(env)) return false;
  const row=await env.DB.prepare("SELECT * FROM approval_queue WHERE id=?").bind(id).first<ApprovalQueueItem & {target:string}>();
  if (!row||!valid(row)) return false;
  const result=await env.DB.prepare(`UPDATE execution_outbox SET state='EXECUTING',attempts=1,claimed_at=unixepoch()
    WHERE approval_id=? AND state='QUEUED' AND target=? AND payload_json=? AND EXISTS
    (SELECT 1 FROM approval_queue q WHERE q.id=? AND q.status='APPROVED' AND ${eligible})`)
    .bind(id,row.target,row.payload_json,id,'APPROVED').run();
  if (!result.meta.changes) return false;
  let receipt:string|null=null;
  try {
    const r=await port.deliver(id,row.target,row.payload_json);
    if (r.key===id && r.destination===row.target && r.receipt) receipt=r.receipt;
  } catch { /* reconcile ambiguity manually */ }
  await env.DB.prepare(`UPDATE execution_outbox SET state=?,receipt=?,completed_at=CURRENT_TIMESTAMP WHERE approval_id=?`)
    .bind(receipt?'SUCCEEDED':'UNKNOWN',receipt,id).run();
  return !!receipt;
}
