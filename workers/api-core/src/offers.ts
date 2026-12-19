import type {Env} from './env';
import {permittedMerchant} from './db';
import {findDealCandidates} from '../../../agents/04_deal_arbitrage';
import {buildDealDraft} from '../../../agents/03_content_drafter';
import {toApprovalQueueItem} from '../../../agents/02_compliance_filter';
import {json,errorJson,readJsonBody} from './http';

export interface Offer {
  source:string; merchant:string; product:string; name:string; category:string;
  priceMinor:number; referenceMinor:number; method:'partner-average';
  currency:'INR'|'USD'; referenceCurrency:string;
  url:string; observed:number; expires:number; available:boolean; rights:boolean;
}

const identifier = (v:unknown):v is string=>typeof v==='string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);
const positive = (v:unknown):v is number=>typeof v==='number' && Number.isSafeInteger(v) && v>0 && v<1e12;

// Isolated test adapter. Production needs an independently authorized provider.
export async function observe(env:Env,o:Offer) {
  const now = Math.floor(Date.now()/1000);
  if (env.STAGE!=='test' || o.source!==env.DEAL_SOURCE || !o.source ||
      !identifier(o.product) || !identifier(o.merchant) || !permittedMerchant(env,o.url) ||
      !new URL(o.url).hostname.endsWith('.test') || o.rights!==true || typeof o.available!=='boolean' ||
      typeof o.name!=='string' || !o.name.trim() || o.name.length>180 ||
      typeof o.category!=='string' || o.category.length>64 ||
      !positive(o.priceMinor) || !positive(o.referenceMinor) ||
      !['INR','USD'].includes(o.currency) || o.currency!==o.referenceCurrency ||
      o.method!=='partner-average' || !positive(o.observed) || o.observed>now ||
      o.observed<=now-86400 || !positive(o.expires) || o.expires<=o.observed)
    throw Error('Invalid observation');
  const key = JSON.stringify([o.source,o.merchant,o.product]);
  const snapshot = JSON.stringify(o,Object.keys(o).sort());
  const id = crypto.randomUUID();
  const db = env.DB;
  const threshold = Number(env.MIN_SAVING_PERCENT??15);
  if (!Number.isFinite(threshold) || threshold<1 || threshold>100) throw Error('Invalid threshold');
  const candidate = findDealCandidates([{product_name:o.name,category:o.category,source_name:o.source,
    cheapest_price:o.priceMinor/100,avg_price:o.referenceMinor/100,affiliate_url:o.url}],threshold)[0];
  const statements = [db.prepare('INSERT OR IGNORE INTO offer_versions VALUES (?,?,?,?,?,?,?)')
    .bind(id,key,o.observed,o.expires,o.currency,Number(o.available),snapshot)];
  if (candidate && o.available && o.expires>now) {
    const draft = buildDealDraft(candidate,o.currency);
    const {item} = toApprovalQueueItem(draft,{id});
    statements.push(db.prepare(`INSERT INTO approval_queue
      (id,type,title,payload_json,compliance_status,status,created_at,decided_at,target,expires_at)
      SELECT id,'DEAL',?,?,?,?,?,?,'STOREFRONT',datetime(min(expires,observed+86400),'unixepoch')
      FROM current_offers WHERE id=?`).bind(item.title,item.payload_json,item.compliance_status,
      item.status,item.created_at,item.decided_at??null,id));
  }
  await db.batch(statements);
  const row = await db.prepare('SELECT id,snapshot FROM offer_versions WHERE product_key=? AND observed=?')
    .bind(key,o.observed).first<{id:string;snapshot:string}>();
  if (row?.snapshot!==snapshot) throw Error('Conflicting observation');
  return row.id;
}

export async function attribution(request:Request,env:Env,path:string) {
  if (env.STAGE!=='test') return errorJson('Disabled.',403);
  if (request.method==='GET' && path==='/api/hq/commissions') {
    const rows = await env.DB.prepare(`WITH balances AS (
      SELECT v.currency,c.reference,c.minor,max(c.state='REVERSED') reversed,max(c.state='CONFIRMED') confirmed
      FROM commissions c JOIN click_events e ON e.id=c.click JOIN offer_versions v ON v.id=e.offer
      GROUP BY v.currency,c.reference,c.minor)
      SELECT currency,sum(minor*(1-reversed)*(1-confirmed)) pending_minor,
      sum(minor*(1-reversed)*confirmed) confirmed_minor,sum(minor*reversed) reversed_minor
      FROM balances GROUP BY currency`).all();
    return json({test_only:true,balances:rows.results});
  }
  if (request.method!=='POST') return errorJson('POST required.',405);
  const body = await readJsonBody<Record<string,unknown>>(request,1500);
  if (!body.ok) return errorJson('Invalid input.',400);
  const {offer,click,reference,state,minor,evidence,currency} = body.data;
  const visit = identifier(body.data.visit) ? body.data.visit : null;
  if (path==='/api/views' && identifier(offer) && visit) {
    await env.DB.prepare(`INSERT OR IGNORE INTO impressions(offer,visit) SELECT v.id,?
      FROM current_offers v JOIN deals d ON d.id=v.id WHERE v.id=? AND d.is_published=1`).bind(visit,offer).run();
    return json({ok:true});
  }
  if (path==='/api/clicks') {
    if (!identifier(offer) || env.DEALS_ENABLED!=='true' || env.EXECUTION_ENABLED!=='true' ||
        env.GLOBAL_PAUSE==='true') return errorJson('Invalid offer.',400);
    const id = crypto.randomUUID();
    const result = await env.DB.prepare(`INSERT INTO click_events(id,offer,visit)
      SELECT ?,v.id,? FROM current_offers v JOIN deals d ON d.id=v.id
      JOIN execution_outbox o ON o.approval_id=v.id WHERE v.id=? AND d.is_published=1 AND o.state='SUCCEEDED'`)
      .bind(id,visit,offer).run();
    return result.meta.changes ? json({click:id},201) : errorJson('Unavailable.',404);
  }
  if (!identifier(click) || !identifier(reference) || !identifier(evidence) || !positive(minor) ||
      !identifier(currency) || !identifier(state) || !['PENDING','CONFIRMED','REVERSED'].includes(state))
    return errorJson('Invalid report.',400);
  const result = await env.DB.prepare(`INSERT OR IGNORE INTO commissions(reference,click,minor,state,evidence)
    SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM click_events e JOIN offer_versions v ON v.id=e.offer
      WHERE e.id=? AND v.currency=?) AND
    ((?='PENDING' AND NOT EXISTS(SELECT 1 FROM commissions WHERE reference=?)) OR
     (?<>'PENDING' AND EXISTS(SELECT 1 FROM commissions WHERE reference=? AND click=? AND minor=? AND state=?)
       AND NOT EXISTS(SELECT 1 FROM commissions WHERE reference=? AND state='REVERSED')))`)
    .bind(reference,click,minor,state,evidence,click,currency,state,reference,state,reference,click,minor,
      state==='CONFIRMED'?'PENDING':'CONFIRMED',reference).run();
  return result.meta.changes ? json({state},201) : errorJson('Duplicate or inconsistent report.',409);
}
