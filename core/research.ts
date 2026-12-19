import {engines,type Engine,score} from './framework';

export const requirements: Record<Engine,string[]> = {
  AFFILIATE:['Partner rights','Fresh price and stock','Disclosure'],
  B2B:['Service capacity','Consent','Quote terms'],
  DIGITAL_PRODUCTS:['Original rights','Support','Refund terms'],
  CONTENT:['Sources','Editorial review','Authorized distribution'],
  LEAD_GENERATION:['First-party consent','Opt-out suppression'],
  NEWSLETTER:['Subscription consent','Working unsubscribe','Approved sender'],
  MICRO_SAAS:['Demand','Access controls','Usage limits','Support'],
  POD:['Artwork rights','Supplier','Fulfillment','Returns']
};

interface Observation {
  source:string; date:string; rights:string; segment:string; sample:number; interested:number;
}

export function evaluate(engine:Engine,observations:Observation[],today=Date.now()) {
  if (!engines.includes(engine)||!Array.isArray(observations)||observations.length>50)
    throw Error('Invalid research scope');
  const seen = new Set<string>();
  const evidence = observations.map(o=>{
    const epoch=Date.parse(o.date);
    if (![o.source,o.rights,o.segment].every(v=>typeof v==='string' && v.trim() && v.length<=120) ||
        !Number.isFinite(epoch)||epoch>today||!Number.isSafeInteger(o.sample)||o.sample<1||
        !Number.isSafeInteger(o.interested)||o.interested<0||o.interested>o.sample)
      throw Error('Invalid evidence');
    const key=JSON.stringify([o.source,epoch,o.segment]);
    if (seen.has(key)) throw Error('Duplicate evidence');
    seen.add(key);
    return {source:o.source,rights:o.rights,segment:o.segment,epoch,sample:o.sample,
      rate:o.interested/o.sample,caution:o.sample<30?'Small sample':null};
  }).sort((a,b)=>a.epoch-b.epoch);
  const latest=evidence.at(-1);
  const prior=latest && evidence.slice(0,-1).reverse().find(e=>e.segment===latest.segment && e.source===latest.source);
  return {engine,evidence,requirements:requirements[engine],decision:'REVIEW_ONLY',
    change:latest && prior && !prior.caution && !latest.caution ? latest.rate-prior.rate:null,
    score:score(latest && !latest.caution ? {demand:latest.rate*100}:{})};
}
