import {json,readJsonBody,errorJson} from './http';
import type {Env} from './env';

export async function experiments(env:Env,request:Request) {
  if(request.method==='POST'){
    const value=await readJsonBody<Record<string,unknown>>(request,1600);
    if(!value.ok) return errorJson('Invalid experiment.',400);
    const {hypothesis,baseline,variant,starts,ends,minimum}=value.data;
    if(typeof hypothesis!=='string'||!hypothesis.trim()||hypothesis.length>400||
       typeof baseline!=='string'||typeof variant!=='string'||baseline===variant||
       typeof starts!=='number'||typeof ends!=='number'||typeof minimum!=='number'||
       ![starts,ends,minimum].every(Number.isSafeInteger)||starts>=ends||minimum<30||
       starts<Math.floor(Date.now()/1000)||ends-starts>90*86400) return errorJson('Invalid comparison window or sample.',400);
    const id=crypto.randomUUID();
    const result=await env.DB.prepare(`INSERT INTO experiments SELECT ?,?,'CTR',?,?,?,?,?
      WHERE (SELECT count(*) FROM current_offers WHERE id IN (?,?))=2`)
      .bind(id,hypothesis,baseline,variant,starts,ends,minimum,baseline,variant).run();
    return result.meta.changes?json({id},201):errorJson('Two current observations required.',409);
  }
  if(request.method!=='GET') return errorJson('Method unavailable.',405);
  const results=await env.DB.prepare(`WITH samples AS (
    SELECT x.id,x.hypothesis,x.minimum,x.ends,x.baseline,x.variant,i.offer,i.visit,
      EXISTS(SELECT 1 FROM click_events e WHERE e.offer=i.offer AND e.visit=i.visit
        AND unixepoch(e.created_at)>=unixepoch(i.seen) AND unixepoch(e.created_at)<x.ends) clicked
    FROM experiments x LEFT JOIN impressions i ON i.offer IN (x.baseline,x.variant)
      AND unixepoch(i.seen)>=x.starts AND unixepoch(i.seen)<x.ends)
    SELECT id,hypothesis,minimum,ends,count(CASE WHEN offer=baseline THEN visit END) n1,
      count(CASE WHEN offer=variant THEN visit END) n2,
      avg(CASE WHEN offer=baseline THEN clicked END) rate1,
      avg(CASE WHEN offer=variant THEN clicked END) rate2
    FROM samples GROUP BY id ORDER BY ends DESC LIMIT 25`).all<{
      n1:number;n2:number;minimum:number;ends:number;rate1:number;rate2:number
    }>();
  return json({experiments:results.results.map(row=>({...row,advice:
    row.ends>Date.now()/1000?'Window open':Math.min(row.n1,row.n2)<row.minimum?'Insufficient sample':
    row.rate2>row.rate1?'Review higher variant CTR for selection bias before changing weights':
    'No observed CTR improvement. Retain the current settings.'}))});
}

export async function insights(env:Env) {
  const [reviews,categories,manual,delivery,security]=await env.DB.batch<Record<string,unknown>>([
    env.DB.prepare(`SELECT type,status,compliance_status,count(*) n,
      avg(unixepoch(decided_at)-unixepoch(created_at)) review_seconds
      FROM approval_queue GROUP BY type,status,compliance_status`),
    env.DB.prepare(`WITH attributed AS (
      SELECT e.id,e.offer,c.reference,c.minor,c.state,
        row_number() OVER(PARTITION BY e.id,c.reference ORDER BY c.rowid DESC) seq
      FROM click_events e LEFT JOIN commissions c ON c.click=e.id)
      SELECT d.category,v.currency,count(DISTINCT a.id) clicks,
        count(DISTINCT CASE WHEN a.state='CONFIRMED' THEN a.id END) converted_clicks,
        avg(CASE WHEN a.state='CONFIRMED' THEN a.minor END) mean_confirmed_minor,
        sum(CASE WHEN a.state='CONFIRMED' THEN a.minor END) confirmed_minor,
        sum(CASE WHEN a.state='REVERSED' THEN a.minor END) reversed_minor
      FROM attributed a JOIN deals d ON a.offer=d.id JOIN offer_versions v ON v.id=d.id
      WHERE seq=1 GROUP BY d.category,v.currency`),
    env.DB.prepare(`SELECT stream,currency,sum(minor) net_minor,
      -sum(CASE WHEN kind='EXPENSE' THEN minor END) expenses_minor,
      -sum(CASE WHEN kind='REFUND' THEN minor END) refunds_minor
      FROM revenue_ledger WHERE provenance='MANUAL_HQ' GROUP BY stream,currency`),
    env.DB.prepare(`SELECT target,state,count(*) n,avg(unixepoch(completed_at)-claimed_at) seconds
      FROM execution_outbox GROUP BY target,state LIMIT 100`),
    env.DB.prepare(`SELECT action,received_at FROM webhook_events ORDER BY rowid DESC LIMIT 20`)
  ]);
  const failed=delivery.results.filter(row=>row.state==='UNKNOWN'||row.state==='FAILED');
  return json({period:'All recorded events',reviews:reviews.results,categories:categories.results,
    manual:manual.results,delivery:delivery.results,security:security.results,
    recommendation:failed.length?'Review failed or ambiguous receipts before another send.':
      categories.results.length?'Compare confirmed conversions by category before revising scoring weights.':
      'No attributed clicks measured yet. Keep current weights.'});
}
