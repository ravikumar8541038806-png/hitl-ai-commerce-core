import type {Env} from './env';
import type {ApprovalQueueItem} from '../../../core/types';
import type {Task} from '../../../core/framework';
import {checkDraft} from '../../../core/compliance_guard';

const plans = {
  AFFILIATE: {agent:'04_deal_arbitrage', interval:360, cap:6},
  CONTENT: {agent:'03_content_drafter', interval:1440, cap:3},
  DIGITAL_PRODUCTS: {agent:'02_compliance_filter', interval:720, cap:4},
  B2B: {agent:'05_quote_drafter', interval:120, cap:15}
} as const;
type Mission = keyof typeof plans;
const keys = Object.keys(plans) as Mission[];
const targets = {
  instagram: 'Carousel caption',
  youtube: 'Short script',
  facebook: 'Page post',
  pinterest: 'Pin description',
  x: 'Short post',
  telegram: 'Channel post'
};
type Channel = keyof typeof targets;
const site = 'https://stambhaone.pages.dev';
const namespace = 'prep:';
const maxAttempts = 3;

// A time-bounded production grant only permits internal preparation.
// Neither this grant nor editorial approval gives a transport permission to send.
export function canPrepare(env:Env, now = Date.now()) {
  if (env.GLOBAL_PAUSE === 'true' || env.MISSION_PREP_ENABLED !== 'true') return false;
  if (env.STAGE === 'local' || env.STAGE === 'test') return true;
  if (env.STAGE !== 'production') return false;
  const match = /^internal-v1:([A-Za-z0-9_-]{8,64}):(\d{10}):(\d{10})$/.exec(env.MISSION_PREP_AUTHORIZATION ?? '');
  if (!match) return false;
  const start = Number(match[2]), end = Number(match[3]);
  return start <= now/1000 && now/1000 < end && end-start <= 7*86400;
}

function editorial(channel:Channel) {
  const link = site + '/#compare';
  const copy = {
    instagram: 'Swipe to compare two offers. 1. Add delivery and tax. 2. Check return costs. 3. Compare both totals in one currency.',
    youtube: 'Which price wins after shipping? Open the calculator, enter each delivered total and check the difference before you decide.',
    facebook: 'Comparing two sellers? Check that the models and warranties match, then compare both prices including tax and delivery.',
    pinterest: 'Shopping checklist: match the model, check the warranty and compare delivered prices in one currency.',
    x: 'Compare delivered totals, including tax and shipping. Try our two-price calculator.',
    telegram: 'Before checkout, compare both offers including shipping and tax. The calculator works on your device.'
  };
  const draft = {
    type:'POST' as const, title:'Review only | '+channel+' | '+targets[channel],
    body:[copy[channel], link, site+'/legal.html#privacy', site+'/legal.html#terms'].join('\n'),
    flags:{hasPrivacyPolicyLink:true,hasTermsLink:true},
    metadata:{channel,format:targets[channel],source:link,reviewOnly:true,version:1}
  };
  if (!checkDraft(draft).passed || (channel==='x' && draft.body.length>280)) throw Error('Editorial policy');
  return draft;
}

export function campaignDrafts() {
  return (Object.keys(targets) as Channel[]).map(editorial);
}

export async function approveEditorialReview(env:Env, item:ApprovalQueueItem) {
  if (!canPrepare(env) || !['test','local'].includes(env.STAGE ?? '')) return false;
  const channel = (Object.keys(targets) as Channel[]).find(c => JSON.stringify(editorial(c))===item.payload_json);
  if (!channel) return false;
  const result = await env.DB.prepare(`UPDATE approval_queue SET status='APPROVED',decision_source='HQ',
    decided_at=CURRENT_TIMESTAMP,decided_by='OWNER',decision_id=?
    WHERE id=? AND status='PENDING' AND type='POST' AND compliance_status='PASSED'
    AND target=? AND payload_json=? AND unixepoch(expires_at)>unixepoch()
    AND EXISTS(SELECT 1 FROM tasks WHERE id=approval_queue.task_id AND state='DONE' AND engine='prep:CONTENT')`)
    .bind(crypto.randomUUID(),item.id,'review:'+channel,item.payload_json).run();
  return result.meta.changes===1;
}

type Job = Pick<Task,'id'|'lease'|'attempts'> & {engine:string};
async function reserve(env:Env, mission:Mission) {
  const db = env.DB;
  const {agent,interval,cap} = plans[mission];
  const engine = namespace+mission;
  const lease = crypto.randomUUID();
  const seconds = interval*60;
  // Use the database clock for all workers. Expire abandoned slots instead of
  // replaying an unbounded backlog after an outage.
  await db.batch([
    db.prepare(`UPDATE tasks SET state='FAILED',outcome='STALE_SLOT',finished_at=CURRENT_TIMESTAMP,lease=NULL,lease_until=NULL
      WHERE engine=? AND state IN ('RUNNING','READY') AND id<>?||':'||CAST(unixepoch() / ? AS INTEGER)`).bind(engine,engine,seconds),
    db.prepare(`UPDATE tasks SET state=CASE WHEN attempts>=? THEN 'FAILED' ELSE 'READY' END,
      finished_at=CASE WHEN attempts>=? THEN CURRENT_TIMESTAMP END,lease=NULL,lease_until=NULL,outcome='LEASE_EXPIRED'
      WHERE engine=? AND state='RUNNING' AND lease_until<=unixepoch()`).bind(maxAttempts,maxAttempts,engine),
    db.prepare(`INSERT OR IGNORE INTO tasks(id,engine,agent,input_ref,priority,state)
      VALUES(?||':'||CAST(unixepoch() / ? AS INTEGER),?,?,'internal-v1',1,'READY')`).bind(engine,seconds,engine,agent),
    db.prepare(`UPDATE tasks SET state='RUNNING',lease=?,lease_until=unixepoch()+120,attempts=attempts+1
      WHERE id=?||':'||CAST(unixepoch() / ? AS INTEGER) AND engine=? AND agent=? AND input_ref='internal-v1'
      AND state='READY' AND due<=unixepoch() AND attempts<? AND budget=0
      AND NOT EXISTS(SELECT 1 FROM agents_health WHERE agent_id=? AND circuit_state='OPEN')
      AND (SELECT coalesce(sum(runs),0) FROM usage_day WHERE day=date('now'))<48
      AND NOT EXISTS(SELECT 1 FROM usage_day WHERE day=date('now') AND engine=? AND runs>=?)`)
      .bind(lease,engine,seconds,engine,agent,maxAttempts,agent,engine,cap),
    db.prepare(`INSERT INTO usage_day SELECT date('now'),engine,1 FROM tasks WHERE lease=?
      ON CONFLICT(day,engine) DO UPDATE SET runs=runs+1`).bind(lease)
  ]);
  return db.prepare("SELECT id,engine,attempts,lease FROM tasks WHERE lease=? AND state='RUNNING'").bind(lease).first<Job>();
}

async function prepare(env:Env, mission:Mission, job:Job) {
  const db = env.DB;
  const writes:D1PreparedStatement[] = [];
  let result:unknown;
  if (mission==='CONTENT') {
    for (const draft of campaignDrafts()) {
      const channel = draft.metadata.channel;
      // One immutable review per template version and destination.
      writes.push(db.prepare(`INSERT INTO approval_queue(id,type,title,payload_json,compliance_status,target,expires_at,task_id)
        SELECT ?,'POST',?,?,'PASSED',?,datetime('now','+7 days'),id FROM tasks
        WHERE id=? AND lease=? AND state='RUNNING' AND lease_until>unixepoch()
        ON CONFLICT(id) DO NOTHING`).bind('editorial:v1:'+channel,draft.title,JSON.stringify(draft),'review:'+channel,job.id,job.lease));
    }
    result = {campaign:'price-comparison-v1',channels:Object.keys(targets),delivery:'disabled'};
  } else if (mission==='B2B') {
    result = (await db.prepare(`SELECT id FROM orders_leads WHERE status='NEW' AND consent_at IS NOT NULL
      AND consent_version='inquiry-v1' AND service_type='B2B Automation'
      ORDER BY consent_at,id LIMIT 25`).all()).results;
  } else if (mission==='DIGITAL_PRODUCTS') {
    result = (await db.prepare(`SELECT id, CASE WHEN trim(rights_ref)='' OR trim(support)='' THEN 'INCOMPLETE'
      ELSE 'REVIEW_RIGHTS_AND_TERMS' END AS action FROM product_drafts WHERE status='DRAFT'
      UNION ALL SELECT id, 'REVIEW_SCOPE_AND_CAPACITY' FROM orders_leads
      WHERE status='NEW' AND consent_at IS NOT NULL AND consent_version='inquiry-v1'
      AND service_type IN ('Design & Content','Print-on-Demand & Custom Order')
      ORDER BY id LIMIT 25`).all()).results;
  } else {
    result = (await db.prepare(`SELECT v.id,v.expires FROM current_offers v JOIN approval_queue q ON q.id=v.id
      WHERE q.type='DEAL' AND q.status='PENDING' AND q.compliance_status='PASSED'
      AND unixepoch(q.expires_at)>unixepoch() ORDER BY v.expires LIMIT 25`).all()).results;
  }
  if (!canPrepare(env)) return;
  writes.push(db.prepare(`UPDATE tasks SET state='DONE',outcome=?,finished_at=CURRENT_TIMESTAMP,lease=NULL,lease_until=NULL
    WHERE id=? AND state='RUNNING' AND lease=? AND lease_until>unixepoch()`).bind(JSON.stringify(result),job.id,job.lease));
  await db.batch(writes);
}

export async function runMissionTick(env:Env) {
  if (!canPrepare(env)) return;
  // One indexed read for idle ticks. The atomic reservation remains authoritative.
  const db = env.DB;
  const slots = keys.map(() => "(? || ':' || CAST(unixepoch() / ? AS INTEGER))").join(',');
  const args = keys.flatMap(k => [namespace+k, plans[k].interval*60]);
  const idle = await db.prepare(`SELECT engine FROM tasks WHERE id IN (${slots})
    AND (state IN ('DONE','FAILED') OR (state='RUNNING' AND lease_until>unixepoch())
    OR (state='READY' AND due>unixepoch()))`).bind(...args).all<{engine:string}>();
  const skip = new Set(idle.results.map(row=>row.engine));
  for (const mission of keys) {
    if (skip.has(namespace+mission) || !canPrepare(env)) continue;
    try {
      const job = await reserve(env,mission);
      if (!job) continue;
      try {
        await prepare(env,mission,job);
      } catch {
        await env.DB.prepare(`UPDATE tasks SET state=CASE WHEN attempts>=? THEN 'FAILED' ELSE 'READY' END,
          due=unixepoch()+?,outcome='PREP_FAILED',lease=NULL,lease_until=NULL,
          finished_at=CASE WHEN attempts>=? THEN CURRENT_TIMESTAMP END WHERE id=? AND state='RUNNING'
          AND lease=? AND lease_until>unixepoch()`).bind(maxAttempts,300*2**(job.attempts-1),maxAttempts,job.id,job.lease).run();
        console.warn('Mission preparation failed',mission,job.attempts);
      }
    } catch { console.error('Mission reservation or recovery failed',mission); }
  }
}

export async function missionReport(env:Env) {
  const db = env.DB;
  const [usage,recent,review] = await db.batch([
    db.prepare("SELECT engine,runs FROM usage_day WHERE day=date('now')"),
    db.prepare(`SELECT id,engine,state,attempts,due,lease_until,finished_at,outcome FROM tasks
      WHERE engine LIKE 'prep:%' ORDER BY rowid DESC LIMIT 40`),
    db.prepare(`SELECT target,status,expires_at FROM approval_queue WHERE target LIKE 'review:%' ORDER BY rowid DESC LIMIT 30`)
  ]);
  return {enabled:canPrepare(env),plans,targets,paidMinorLimit:0,totalDailyLimit:48,externalPublishing:false,
    usage:usage.results,recent:recent.results,review:review.results};
}
