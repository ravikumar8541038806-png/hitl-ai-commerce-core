import type { ApprovalQueueInsert } from './types';
import type { ComplianceResult, OutgoingDraft } from './compliance_guard';

export type PolicyResult = ComplianceResult;
export type Proposal = ApprovalQueueInsert;
export type Draft = OutgoingDraft;
export type ApprovalReference = { id:string; target:string; expiresAt:string };
export type ExecutionResult = { approval:ApprovalReference; state:'SUCCEEDED'|'FAILED'|'UNKNOWN' };
export interface Budget { runs:number; paidMinor:number }
export interface SourceAdapter<T> { load():Promise<T> }
export interface ModelProvider { generate(prompt:string):Promise<unknown> }
export interface Agent<I,O> { run(input:I):Promise<O> }
export interface Task { id:string; engine:Engine; agent:keyof typeof agents; attempts:number; lease:string }
export interface Run { id:string; task_id:string; outcome:string }

export const agents = {
  '01_scout':'Feed validation', '02_compliance_filter':'Rules',
  '03_content_drafter':'Deal template', '04_deal_arbitrage':'Scan',
  '05_quote_drafter':'Synthetic quote template', '06_watchdog_radar':'Scheduled health'
} as const;
export const engines = ['AFFILIATE','B2B','DIGITAL_PRODUCTS','CONTENT','LEAD_GENERATION','NEWSLETTER','MICRO_SAAS','POD'] as const;
export type Engine = typeof engines[number];

// No paid provider registered. Never invoke a provider before a durable reservation exists.
export function modelAllowed(_provider:ModelProvider, _budget:Budget):boolean { return false; }

export const weights = { value:25,demand:20,reliability:15,conversion:15,competition:10,effort:10,risk:5 };
type Factor = keyof typeof weights;
export function score(input:Partial<Record<Factor,number>>, policy=weights) {
  const factors = Object.keys(weights) as Factor[];
  if (factors.some(k=>!Number.isFinite(policy[k]) || policy[k]<0) ||
      factors.reduce((n,k)=>n+policy[k],0)!==100) throw Error('Invalid weights');
  const rationale = factors.map(k=>{
    const v = input[k];
    if (v === undefined) return { factor:k, points:null };
    if (!Number.isFinite(v) || v<0 || v>100) throw Error('Invalid evidence');
    return {factor:k,points:policy[k]*(['competition','effort','risk'].includes(k)?100-v:v)/100};
  });
  const total = rationale.some(r=>r.points===null) ? null : rationale.reduce((n,r)=>n+(r.points??0),0);
  return {total,rationale,band:total===null?'unmeasured':total>=80?'priority':total>=60?'normal':total>=40?'backlog':'discard'};
}
