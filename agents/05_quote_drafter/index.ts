import { checkDraft,type OutgoingDraft } from '../../core/compliance_guard';

export function quote(input:Record<string,unknown>,order:string,version:number) {
  const {scope,terms,days,minor,currency,ownerContact}=input;
  if (typeof scope!=='string'||!scope.trim()||scope.length>700||
      typeof terms!=='string'||!terms.trim()||terms.length>700||
      typeof days!=='number'||!Number.isInteger(days)||days<1||days>365||
      typeof minor!=='number'||!Number.isSafeInteger(minor)||minor<=0||minor>1e10||
      (currency!=='INR'&&currency!=='USD')||typeof ownerContact!=='string'||
      !/^[^@\s]+@[^@\s]+\.test$/.test(ownerContact)) return null;
  const draft:OutgoingDraft = {
    type:'QUOTE',title:'Service proposal v'+version,
    body:[scope,currency+' '+(minor/100).toFixed(2),days+' days',terms,ownerContact,'Privacy: https://portal.test/legal.html#privacy','Terms: https://portal.test/legal.html#terms'].join('\n'),
    flags:{hasPrivacyPolicyLink:true,hasTermsLink:true},
    metadata:{order,version,scope,terms,days,minor,currency,ownerContact}
  };
  return checkDraft(draft).passed ? draft : null;
}
