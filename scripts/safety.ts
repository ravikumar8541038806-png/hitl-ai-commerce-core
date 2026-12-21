import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {Miniflare, convertV4MiniflareOptions} from 'miniflare';
import {runWatchdogRadar} from '../workers/api-core/src/watchdog';
import {mockQuote} from '../workers/api-core/src/services';
import {deliver,reconcile} from '../workers/api-core/src/distribution';
import {observe,type Offer} from '../workers/api-core/src/offers';
import {executeScan} from '../workers/api-core/src/handlers/deal-arbitrage';
import {enqueue,claim,finish,dispatch} from '../workers/api-core/src/orchestrator';
import {score,modelAllowed} from '../core/framework';
import {canPrepare,runMissionTick,missionReport} from '../workers/api-core/src/missions';
import {decideApproval} from '../workers/api-core/src/db';
import worker from '../workers/api-core/src/index';
import {createD1ApprovalQueueStore} from '../workers/api-core/src/adapters/deal-arbitrage';
import {buildDealDraft, findDealCandidates} from '../agents/04_deal_arbitrage';
import {toApprovalQueueItem} from '../core/compliance_guard';

const api = 'default' in worker ? worker.default as typeof worker : worker;
const mf = new Miniflare(convertV4MiniflareOptions({
  modules:true, script:'export default {}', d1Databases:['DB']
}));
try {
  const sqlite = new DatabaseSync(':memory:');
  const DB = await mf.getD1Database('DB');
  for (const path of ['db/schema.sql','db/migrations/0001_review.sql','db/migrations/0002_tasks.sql','db/migrations/0003_offers.sql','db/migrations/0004_distribution.sql','db/migrations/0005_services.sql','db/migrations/0006_evaluation.sql']) {
    if (path.endsWith('0001_review.sql')) {
      await DB.prepare("INSERT INTO approval_queue(id,type,title,payload_json,compliance_status) VALUES ('legacy','DEAL','Prior draft','{}','PASSED')").run();
      await DB.prepare("INSERT INTO deals(id,product_name,cheapest_price,disclosure_text,is_published) VALUES ('legacy','Synthetic legacy offer',1,'test',1)").run();
    }
    const sql = readFileSync(path,'utf8').replace(/^--.*$/gm,'');
    sqlite.exec(sql);
    for (const stmt of sql.split(/;\s*(?=CREATE|ALTER|$)/)) {
      if (stmt.trim()) await DB.prepare(stmt.trim()).run();
    }
  }
  const env = { DB, STAGE:'test' as const,MOCK_CHANNEL:'mock-local',TEST_SERVICES:'true', EXECUTION_ENABLED:'true', DEALS_ENABLED:'true',
    MERCHANT_ORIGIN:'https://shop.test', DEAL_SOURCE:'Local fixture', ADMIN_AUTH_SECRET:crypto.randomUUID(),
    PRIVATE_BOT_ENABLED:'true', TELEGRAM_OWNER_ID:'1', TELEGRAM_CHAT_ID:'1', TELEGRAM_WEBHOOK_SECRET:crypto.randomUUID() };
  const call = (path:string,body?:unknown,headers:Record<string,string>={}) =>
    api.fetch(new Request('https://worker.test/api/'+path,{method:body?'POST':'GET',headers,
      body:body ? JSON.stringify(body) : undefined}),env);
  const auth = {'x-admin-secret':env.ADMIN_AUTH_SECRET};
  const decide = (id:string,decision='APPROVE') => call('hq/approvals/'+id+'/decide',{decision},auth);
  const offers = async () => (await (await call('deals')).json()).deals;
  const get = (sql:string) => DB.prepare(sql).first();
  {
    const secret = crypto.randomUUID();
    const config = {...env, PUBLIC_BOT_ENABLED:'true', PUBLIC_BOT_WEBHOOK_SECRET:secret};
    const message = {from:{id:71,is_bot:false},chat:{id:71,type:'private'},text:'/start',date:Math.floor(Date.now()/1000)};
    const update = {update_id:11, message};
    const post = (body:unknown, key=secret, overrides={}) => api.fetch(new Request('https://worker.test/api/webhooks/telegram-public',{
      method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':key},body:JSON.stringify(body)
    }),{...config,...overrides});
    assert.equal((await call('webhooks/telegram-public',update)).status,404);
    assert.equal((await call('webhooks/telegram-public')).status,405);
    assert.equal((await post(update,env.TELEGRAM_WEBHOOK_SECRET)).status,401);
    assert.equal((await post(update,secret,{TELEGRAM_WEBHOOK_SECRET:secret})).status,404);
    assert.equal((await post({text:'x'.repeat(13000)})).status,400);
    assert.deepEqual(await (await post(update,secret,{GLOBAL_PAUSE:'true'})).json(),{ok:true});
    for(const data of [{text:'/approve'}, {text:'personal message'}, {text:'/start@OtherBot'},
      {date:message.date-180},{chat:{...message.chat,type:'group'}},{chat:{...message.chat,id:72}},
      {from:{id:71,is_bot:true}}]){
      assert.deepEqual(await (await post({...update,message:{...message,...data}})).json(),{ok:true});
    }
    assert.deepEqual(await (await post({update_id:11,callback_query:{data:'APPROVE'}})).json(),{ok:true});
    const pair = await Promise.all([post(update),post(update)]);
    const results = await Promise.all(pair.map(r=>r.json()));
    assert.equal(results.filter(r=>r.method==='sendMessage').length,1);
    const menu = results.find(r=>r.method==='sendMessage');
    assert.equal(menu.chat_id,71);
    assert.equal(menu.reply_markup.inline_keyboard[0][0].url,'https://stambhaone.pages.dev/#deals');
    let seq = 12;
    for(const text of ['/help','/deals','/compare','/services','/channel','/privacy@StambhaOneBot']){
      const reply = await (await post({update_id:seq++,message:{...message,text}})).json();
      assert.equal(reply.method,'sendMessage');
      assert.ok(!JSON.stringify(reply).includes(secret));
    }
    // Freeze the clock so the rate test cannot cross a minute boundary.
    const originalNow = Date.now;
    try {
      Date.now = () => message.date * 1000;
      for(let n=0;n<11;n++) {
        const response = await (await post({update_id:seq++,message:{...message,chat:{id:99,type:'private'},from:{id:99,is_bot:false}}})).json();
        assert.equal(response.method,n<10?'sendMessage':undefined);
      }
    } finally { Date.now = originalNow; }
    console.log('Public Telegram commands, isolation, replay, pause and throttling passed');
  }
  assert.equal((await call('hq/orders',undefined,{'x-admin-secret':crypto.randomUUID()})).status,401);
  assert.deepEqual(await (await call('health')).json(),{status:'ok'});
  assert.ok(await get("SELECT 1 FROM deals WHERE id='legacy'"));
  assert.equal((await decide('legacy')).status,409);
  assert.deepEqual(await offers(),[]);
  assert.equal((await api.fetch(new Request('https://worker.test/api/hq/orders',{headers:auth}),{...env,STAGE:'production'})).status,503);
  assert.equal((await call('orders',{request_details:'x'.repeat(15000)})).status,400);
  const lead = {customer_name:'Synthetic',contact:'qa@local.test',service_type:'Design',consent_version:'inquiry-v1'};
  assert.equal((await call('orders',lead)).status,400);
  assert.equal((await call('orders',{...lead,consent:true})).status,201);
  assert.ok(await get("SELECT 1 FROM orders_leads WHERE consent_version='inquiry-v1' AND consent_at IS NOT NULL"));
  const inquiry = await get("SELECT id FROM approval_queue WHERE type='QUOTE'");
  assert.equal((await decide(String(inquiry?.id))).status,409);
  assert.equal((await decide(String(inquiry?.id),'REJECT')).status,200);
  assert.ok(await get("SELECT 1 FROM orders_leads WHERE status='CANCELLED'"));
  console.log('Access, health, consent and inquiry isolation passed');
  const chat = {type:'private',id:1};
  const message = {chat,from:{id:1},text:'/status'};
  const bot = (update:unknown,secret=env.TELEGRAM_WEBHOOK_SECRET) =>
    call('webhooks/telegram',update,{'x-telegram-bot-api-secret-token':secret});
  const event = {update_id:1,message};
  for (const secret of ['',crypto.randomUUID()]) assert.equal((await bot(event,secret)).status,401);
  const saved = env.TELEGRAM_WEBHOOK_SECRET;
  env.TELEGRAM_WEBHOOK_SECRET='';
  assert.equal((await bot(event,saved)).status,401);
  env.TELEGRAM_WEBHOOK_SECRET=saved;
  for (const override of [{from:{id:2}},{chat:{...chat,type:'group'}}])
    assert.equal((await bot({...event,message:{...message,...override}})).status,403);
  assert.equal((await bot(event)).status,200);
  assert.deepEqual(await (await bot(event)).json(),{ignored:true});
  console.log('Private webhook and replay checks passed');
  const store = createD1ApprovalQueueStore(DB);
  const candidate = findDealCandidates([{product_name:'Desk light',category:'Home',avg_price:50,
    cheapest_price:35,affiliate_url:'https://shop.test/light',source_name:env.DEAL_SOURCE}])[0];
  const {item} = toApprovalQueueItem(buildDealDraft(candidate));
  assert.equal(item.compliance_status,'PASSED');
  await DB.prepare("INSERT INTO agents_health(agent_id,last_heartbeat) VALUES ('04_deal_arbitrage',CURRENT_TIMESTAMP)").run();
  for (const compliance_status of ['BLOCKED','PENDING'] as const) {
    await store.insert({...item,id:compliance_status,compliance_status});
    assert.equal((await decide(compliance_status)).status,409);
    assert.equal((await decide(compliance_status,'REJECT')).status,200);
  }
  await store.insert({...item,id:'bad',payload_json:'{'});
  assert.equal((await decide('bad')).status,409);
  await DB.prepare("INSERT INTO approval_queue(id,type,title,payload_json,compliance_status,target,expires_at) VALUES ('old','DEAL',?,?,'PASSED','STOREFRONT',datetime('now','-1 hour'))").bind(item.title,item.payload_json).run();
  assert.equal((await decide('old')).status,409);
  await store.insert(item);
  await assert.rejects(DB.prepare("UPDATE approval_queue SET payload_json='{}' WHERE id=?").bind(item.id).run());
  await call('hq/agents/04_deal_arbitrage/pause',{},auth);
  assert.equal((await decide(item.id)).status,409);
  await call('hq/agents/04_deal_arbitrage/reset',{},auth);
  await DB.prepare("CREATE TRIGGER injected BEFORE INSERT ON execution_outbox BEGIN SELECT RAISE(ABORT,'test'); END").run();
  assert.equal((await decide(item.id)).status,500);
  assert.equal(await get("SELECT 1 FROM deals WHERE id<>'legacy'"),null);
  assert.equal((await DB.prepare('SELECT status FROM approval_queue WHERE id=?').bind(item.id).first())?.status,'PENDING');
  await DB.prepare('DROP TRIGGER injected').run();
  const callback = {update_id:2,callback_query:{id:crypto.randomUUID(),data:'approve:'+item.id,from:{id:1},message:{chat,message_id:1}}};
  await Promise.all([decide(item.id),bot(callback)]);
  assert.equal((await decide(item.id)).status,409);
  assert.equal((await offers()).length,1);
  assert.deepEqual(await get('SELECT count(*) AS total FROM execution_outbox'),{total:1});
  assert.deepEqual(await (await api.fetch(new Request('https://worker.test/api/deals'),{...env,STAGE:'production'})).json(),{deals:[]});
  const scan = 'hq/agents/deal-arbitrage/run';
  assert.equal((await call(scan,{},auth)).status,502);
  assert.equal((await call(scan+'?retry=feed-load',{},auth)).status,502);
  assert.equal((await call(scan+'?retry=feed-load',{},auth)).status,409);
  assert.deepEqual(await get('SELECT count(*) AS n FROM retry_history'),{n:1});
  assert.equal((await call('hq/health',undefined,auth)).status,200);
  const quotesSent:string[]=[];
  const quotePort={deliver:async (key:string,destination:string,payload:string)=>{
    quotesSent.push(payload);
    return {key,destination,receipt:crypto.randomUUID()};
  }};
  const order=(await (await call('orders',{...lead,service_type:'Design & Content',request_details:'Promo Starter',consent:true})).json()).order.id;
  const inbox = await call('hq/orders',undefined,auth);
  assert.equal(inbox.status,200);
  const received = (await inbox.json()).orders.find((row:{id:string})=>row.id===order);
  assert.equal(received.contact,lead.contact);
  assert.equal(received.request_details,'Promo Starter');
  const quote={order,qualified:true,scope:'Promo Starter video and two designs',terms:'One revision',days:5,minor:149900,currency:'INR',ownerContact:'owner@local.test'};
  assert.equal((await call('hq/quotes',{...quote,days:-1},auth)).status,400);
  const draft=await (await call('hq/quotes',quote,auth)).json();
  assert.ok(draft.id,draft.error);
  assert.equal(await mockQuote(env,draft.id,quotePort),false);
  const revision=await (await call('hq/quotes',{...quote,days:3},auth)).json();
  assert.equal(revision.draft.metadata.order,order);
  assert.equal(revision.draft.metadata.minor,149900);
  assert.equal(revision.draft.metadata.days,3);
  assert.equal((await decide(draft.id)).status,409);
  assert.equal((await decide(revision.id)).status,200);
  const confirmations={proofApproved:true,paymentVerified:true,filesReceived:true};
  const fulfill=(checks:Record<string,boolean>=confirmations)=>call('hq/fulfillment',{order,status:'FULFILLED',...checks},auth);
  assert.equal((await fulfill()).status,409);
  assert.ok(await mockQuote(env,revision.id,quotePort));
  assert.equal(quotesSent.at(-1),JSON.stringify(revision.draft));
  assert.equal(await mockQuote(env,revision.id,quotePort),false);
  assert.equal((await fulfill({})).status,409);
  assert.equal((await fulfill({...confirmations,paymentVerified:false})).status,409);
  assert.equal(await DB.prepare('SELECT status FROM orders_leads WHERE id=?').bind(order).first('status'),'APPROVED');
  console.log('No-payment rehearsal passed through founder review and mock quote. Fulfillment blocked without settlement.');
  for (const key of Object.keys(confirmations))
    assert.equal((await fulfill({...confirmations,[key]:false})).status,409);
  assert.equal((await fulfill()).status,200);
  assert.equal((await fulfill()).status,409);
  assert.equal((await call('hq/fulfillment',{order,status:'CLOSED'},auth)).status,200);
  assert.equal((await call('hq/products',{title:'Test checklist'},auth)).status,400);
  assert.equal((await call('hq/products',{title:'Test checklist',content:'Review source, price and expiry',rights:'test-original',support:'owner review'},auth)).status,201);
  assert.equal((await get('SELECT status FROM product_drafts'))?.status,'DRAFT');
  for (const amount of [3.25,-1.12])
    assert.equal((await call('hq/ledger',{amount,stream:'B2B',currency:'INR',notes:'Synthetic record'},auth)).status,201);
  assert.equal((await (await call('hq/ledger',undefined,auth)).json()).totals[0].total,2.13);
  console.log('Synthetic consent, revised quote, approval, exact delivery, fulfillment, draft catalog and manual ledger passed');
  for (let i=0;i<5;i++) await call('orders',{});
  assert.equal((await call('orders',{})).status,429);
  assert.equal((await call('hq/orders',undefined,{...auth,origin:'https://unrelated.test'})).status,403);
  assert.equal(score({value:100,demand:100,reliability:100,conversion:100,competition:0,effort:0,risk:0}).total,100);
  assert.equal(score({value:90}).total,null);
  assert.equal(modelAllowed({generate:async()=>assert.fail()},{paidMinor:0,runs:1}),false);
  assert.equal(await enqueue({...env,GLOBAL_PAUSE:'true'},'paused',1),false);
  for (const key of ['manual:repeat','scheduled:repeat']) {
    assert.ok(await enqueue(env,key,20));
    assert.equal(await enqueue(env,key,20),false);
    let runs=0;
    const run = async () => {runs++;return new Response()};
    await Promise.all([dispatch(env,run,key),dispatch(env,run,key)]);
    assert.equal(runs,1);
  }
  await enqueue(env,'expired',30);
  const stale = await claim(env,'expired');
  assert.ok(stale);
  await DB.prepare("UPDATE tasks SET lease_until=0 WHERE id='expired'").run();
  const replacement = await claim(env,'expired');
  assert.equal(replacement?.attempts,2);
  assert.equal((await finish(env,stale,true,false)).meta.changes,0);
  await finish(env,replacement!,false,true);
  assert.equal(await claim(env,'expired'),null);
  await DB.prepare("UPDATE tasks SET due=0 WHERE id='expired'").run();
  await finish(env,(await claim(env,'expired'))!,false,true);
  assert.equal((await get("SELECT state FROM tasks WHERE id='expired'"))?.state,'FAILED');
  await enqueue(env,'trace',10);
  const scanned = await dispatch(env,t=>executeScan(env,t,{load:async()=>({
    feed:{items:[{...candidate,product_name:'Reading lamp'}]},source:'test',feed_url:null
  })}),'trace');
  assert.equal(scanned?.status,200);
  const traced = await get("SELECT q.id FROM tasks t JOIN run_history r ON r.task_id=t.id JOIN approval_queue q ON q.task_id=t.id WHERE t.state='DONE' AND t.id='trace'");
  assert.ok(traced?.id);
  assert.equal((await decide(String(traced.id))).status,200);
  assert.ok(await get("SELECT 1 FROM execution_outbox o JOIN approval_queue q ON q.id=o.approval_id WHERE q.task_id='trace'"));
  await enqueue(env,'budget',10);
  await DB.prepare('UPDATE usage_day SET runs=48').run();
  assert.equal(await claim(env,'budget'),null);
  {
    const prep = {...env, MISSION_PREP_ENABLED:'true'};
    const production = {...prep, STAGE:'production' as const};
    assert.equal(canPrepare(env),false);
    assert.equal(canPrepare(production),false);
    const grant = {...production,MISSION_PREP_AUTHORIZATION:'internal-v1:approval_014:1800000000:1800003600'};
    assert.equal(canPrepare(grant,1800000100000),true);
    assert.equal(canPrepare(grant,1800003600000),false);
    assert.equal(canPrepare({...grant,GLOBAL_PAUSE:'true'},1800000100000),false);
    assert.equal((await call('hq/missions')).status,401);
    await runMissionTick(production);
    assert.equal((await missionReport(prep)).recent.length,0);
    await runMissionTick(prep);
    assert.equal((await missionReport(prep)).recent.filter(t=>t.state==='READY').length,4);
    assert.equal((await missionReport(prep)).review.length,0);
    await DB.prepare("UPDATE usage_day SET runs=0").run();
    await DB.prepare("INSERT INTO orders_leads(id,customer_name,contact,service_type,consent_at,consent_version) VALUES ('review-fit','Synthetic','private@example.test','B2B Automation',CURRENT_TIMESTAMP,'inquiry-v1'),('no-consent','Synthetic','private@example.test','B2B Automation',NULL,NULL)").run();
    await DB.prepare("CREATE TRIGGER fail_prep BEFORE UPDATE OF state ON tasks WHEN NEW.engine='prep:DIGITAL_PRODUCTS' AND NEW.state='DONE' BEGIN SELECT RAISE(ABORT,'injected'); END").run();
    await Promise.all([runMissionTick(prep),runMissionTick(prep)]);
    const report = await missionReport(prep);
    assert.equal(report.recent.filter(t=>t.state==='DONE').length,3);
    assert.equal(report.review.length,6);
    assert.equal(report.usage.filter(r=>String(r.engine).startsWith('prep:')).every(r=>r.runs===1),true);
    assert.match(JSON.stringify(report),/review-fit/);
    assert.doesNotMatch(JSON.stringify(report),/private@example|no-consent/);
    const retry = "SELECT * FROM tasks WHERE engine='prep:DIGITAL_PRODUCTS'";
    assert.equal((await get(retry))?.outcome,'PREP_FAILED');
    await runMissionTick(prep);
    assert.equal((await get(retry))?.attempts,1);
    for (let i=0;i<2;i++) {
      await DB.prepare("UPDATE tasks SET due=0 WHERE engine='prep:DIGITAL_PRODUCTS'").run();
      await runMissionTick(prep);
    }
    assert.equal((await get(retry))?.state,'FAILED');
    await DB.prepare('DROP TRIGGER fail_prep').run();
    await DB.prepare("UPDATE tasks SET state='RUNNING',lease='abandoned',lease_until=0,due=0,attempts=1 WHERE engine='prep:DIGITAL_PRODUCTS'").run();
    await runMissionTick(prep);
    assert.equal((await get(retry))?.state,'DONE');
    assert.match(String((await get(retry))?.outcome),/REVIEW_RIGHTS_AND_TERMS/);
    await runMissionTick(prep);
    assert.equal((await missionReport(prep)).review.length,6);
    assert.ok((await missionReport(prep)).recent.every(t=>/^prep:[A-Z0-9_]+:\d+$/.test(String(t.id))));
    const post = 'editorial:v1:instagram';
    assert.equal((await decideApproval(production,post,'APPROVED','HQ')).updated,false);
    assert.equal((await decideApproval(prep,post,'APPROVED','TELEGRAM')).updated,false);
    const hq = (path:string,method='GET')=>api.fetch(new Request('https://worker.test/api/hq/'+path,{
      method,headers:auth,body:method==='POST'?JSON.stringify({decision:'APPROVE'}):undefined
    }),prep);
    assert.equal((await (await hq('missions')).json()).externalPublishing,false);
    assert.equal((await hq('approvals/'+encodeURIComponent(post)+'/decide','POST')).status,200);
    assert.equal((await decideApproval(prep,post,'APPROVED','HQ')).updated,false);
    assert.equal(await get("SELECT 1 FROM execution_outbox WHERE approval_id LIKE 'editorial:%'"),null);
    console.log('Mission authorization, concurrency, caps, retry exhaustion, lead isolation and Instagram review passed');
  }
  const now = Math.floor(Date.now()/1000);
  const offer:Offer = {product:'book',merchant:'shop',name:'Reading guide',category:'Books',
    priceMinor:15000,referenceMinor:20000,currency:'INR',referenceCurrency:'INR',method:'partner-average',
    url:'https://shop.test/book',source:env.DEAL_SOURCE,observed:now-10,expires:now+500,available:true,rights:true};
  for (const override of [{referenceCurrency:'USD'},{url:'https://other.test/'},{source:'other'},{priceMinor:-1}])
    await assert.rejects(observe(env,{...offer,...override}));
  const offerId = await observe(env,offer);
  assert.equal(await observe(env,offer),offerId);
  assert.equal((await decide(offerId)).status,200);
  const visible = (await offers()).filter(d=>d.id===offerId);
  assert.equal(visible.length,1);
  assert.equal(visible[0].currency,'INR');
  const view={offer:offerId,visit:crypto.randomUUID()};
  await call('views',view);
  await call('views',view);
  const click = (await (await call('clicks',view)).json()).click;
  const brief=await (await call('hq/briefing',undefined,auth)).json();
  assert.equal(brief.views,1);
  assert.equal(brief.ctr,1);
  const post = async (prior?:string) => (await (await call('hq/posts',{
    subject:offerId,style:prior?'detail':'brief',prior,when:new Date().toISOString()
  },auth)).json());
  const first=await post();
  assert.ok(first.id);
  const sent:string[]=[];
  const port={deliver:async (key:string,destination:string,payload:string)=>{
    sent.push(payload);
    return {key,destination,receipt:crypto.randomUUID()};
  }};
  assert.equal(await deliver(env,first.id,port),false);
  assert.equal((await decide(first.id)).status,200);
  const revised=await post(first.id);
  assert.equal(await deliver(env,first.id,port),false);
  assert.equal((await decide(revised.id)).status,200);
  assert.equal(await deliver({...env,MOCK_CHANNEL:'mock-other'},revised.id,port),false);
  assert.equal(await deliver({...env,GLOBAL_PAUSE:'true'},revised.id,port),false);
  await Promise.all([deliver(env,revised.id,port),deliver(env,revised.id,port)]);
  assert.deepEqual(sent,[JSON.stringify(revised.draft)]);
  const ambiguous=await post();
  await decide(ambiguous.id);
  await deliver(env,ambiguous.id,{deliver:async()=>{throw Error('timeout')}});
  assert.equal(await deliver(env,ambiguous.id,port),false);
  assert.ok(await reconcile(env,ambiguous.id,{key:ambiguous.id,destination:env.MOCK_CHANNEL,receipt:crypto.randomUUID()}));
  console.log('Exact mock delivery, revisions, destination, pause, reconciliation and briefing passed');
  assert.ok(click);
  const report = {click,currency:'INR',reference:'test-order',minor:125,evidence:'fixture'};
  assert.equal((await call('hq/commissions',report)).status,401);
  for (const state of ['PENDING','CONFIRMED','REVERSED']) {
    assert.equal((await call('hq/commissions',{...report,state},auth)).status,201);
    assert.equal((await call('hq/commissions',{...report,state},auth)).status,409);
    const balance = (await (await call('hq/commissions',undefined,auth)).json()).balances[0];
    const daily=await (await call('hq/briefing',undefined,auth)).json();
    assert.equal(daily.balances[0].confirmed,balance.confirmed_minor);
    assert.equal(daily.balances[0].pending,balance.pending_minor);
    assert.equal(balance.confirmed_minor,state==='CONFIRMED'?125:0);
    assert.equal(balance[state.toLowerCase()+'_minor'],125);
  }
  const insights = await (await call('hq/insights',undefined,auth)).json();
  assert.equal(insights.categories[0].reversed_minor,125);
  assert.equal(insights.categories[0].mean_confirmed_minor,null);
  assert.equal(insights.manual[0].net_minor,213);
  assert.equal(insights.manual[0].expenses_minor,112);
  const second=await observe(env,{...offer,product:'book2',name:'Guide B'});
  const comparison={hypothesis:'Compare listing CTR',baseline:offerId,variant:second,starts:now+120,ends:now+300,minimum:30};
  assert.equal((await call('hq/experiments',{...comparison,minimum:1},auth)).status,400);
  assert.equal((await call('hq/experiments',comparison,auth)).status,201);
  const evaluate=async()=> (await (await call('hq/experiments',undefined,auth)).json()).experiments[0];
  assert.equal((await evaluate()).advice,'Window open');
  await DB.prepare("UPDATE experiments SET starts=unixepoch()-600,ends=unixepoch()-5").run();
  assert.equal((await evaluate()).advice,'Insufficient sample');
  console.log('Linked metrics, expense separation and experiment guards passed');
  const withdrawn=await post();
  await decide(withdrawn.id);
  const changed = await observe(env,{...offer,observed:now-5,priceMinor:12000});
  assert.equal(await deliver(env,withdrawn.id,port),false);
  assert.ok(!(await offers()).some(d=>d.id===offerId));
  await observe(env,{...offer,observed:now-4,available:false});
  assert.equal((await decide(changed)).status,409);
  const expired = await observe(env,{...offer,product:'expired',expires:now-1});
  assert.equal((await decide(expired)).status,404);
  console.log('Local INR observation, refresh, stock, expiry, click and commission reconciliation passed');
  const evidence = {source:'Synthetic survey',date:'2020-01-01',rights:'test only',segment:'test',sample:40,interested:10};
  const research = (observations:unknown[])=>call('hq/research',{engine:'POD',observations},auth);
  assert.equal((await research([evidence,evidence])).status,400);
  assert.equal((await research([{...evidence,rights:''}])).status,400);
  const assessment=await (await research([evidence,{...evidence,date:'2020-02-01',interested:20}])).json();
  assert.equal(assessment.change,0.25);
  assert.equal(assessment.score.total,null);
  assert.equal(assessment.decision,'REVIEW_ONLY');
  const engines=(await (await call('hq/health',undefined,auth)).json()).registry.engines;
  assert.equal(engines.filter(e=>e.enabled && e.id!=='AFFILIATE').length,0);
  console.log('Research attribution, comparable demand samples and disabled expansion passed');
  console.log('Scoring, duplicate dispatch, lease recovery, retry bounds and budget passed');
  console.log('Feed DLQ, retry audit, throttling and origin checks passed');
  const start=new Date();
  await runWatchdogRadar(env,start);
  const delayed=await runWatchdogRadar(env,new Date(start.getTime()+1200000));
  assert.deepEqual(delayed.newly_stale_agents,['06_watchdog_radar']);
  assert.deepEqual((await runWatchdogRadar(env,new Date(start.getTime()+1500000))).newly_stale_agents,[]);
  assert.equal(sqlite.prepare('PRAGMA integrity_check').get()?.integrity_check,'ok');
  sqlite.close();
  assert.equal(await get("SELECT 1 FROM execution_outbox o LEFT JOIN approval_queue q ON q.id=o.approval_id WHERE q.status IS NOT 'APPROVED' OR o.payload_json<>q.payload_json"),null);
  assert.equal(await get('PRAGMA foreign_key_check'),null);
  console.log('Legacy migration, production lock, watchdog and integrity checks passed');
  console.log('Compliance, expiration, immutability, pause, rollback, concurrent decisions and production exclusion passed');
} finally { await mf.dispose(); }
