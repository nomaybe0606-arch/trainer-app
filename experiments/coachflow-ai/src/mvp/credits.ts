export type AiOperation='generate'|'revise'|'discuss'|'client_capture';
export type CreditPrices=Record<AiOperation,number|null>;
export const TEST_PRICES:CreditPrices={generate:12,revise:4,discuss:2,client_capture:null};
interface Lot {id:string;kind:'monthly'|'additional';remaining:number;expiresAt:number}
interface Hold {operation:AiOperation;credits:number;allocations:Array<{lotId:string;credits:number}>;status:'held'|'charged'|'released';settledCredits?:number}
/** Test wallet only. Monthly credits expire, top-ups last 90 days; no real payment endpoints. */
export class TestCreditWallet {
 private lots:Lot[]=[];private holds=new Map<string,Hold>();private period='';
 readonly prices:CreditPrices;readonly clock:()=>number;
 constructor(prices=TEST_PRICES,clock=Date.now){
  for(const n of Object.values(prices))if(n!==null&&(!Number.isSafeInteger(n)||n<0))throw Error('Invalid credit price');
  this.prices={...prices};this.clock=clock;this.refresh();
  this.lots.push({id:'test-top-up',kind:'additional',remaining:100,expiresAt:clock()+90*86400000});
 }
 private refresh(){const now=new Date(this.clock()),period=now.toISOString().slice(0,7);if(this.period!==period){
  this.period=period;this.lots.push({id:'monthly:'+period,kind:'monthly',remaining:1500,expiresAt:Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1)});
 }}
 snapshot(){this.refresh();const active=this.lots.filter(l=>l.expiresAt>this.clock());
  const available=(l:Lot)=>l.remaining-[...this.holds.values()].filter(h=>h.status==='held').flatMap(h=>h.allocations).filter(a=>a.lotId===l.id).reduce((n,a)=>n+a.credits,0);
  const monthly=active.filter(l=>l.kind==='monthly').reduce((n,l)=>n+available(l),0),additional=active.filter(l=>l.kind==='additional').reduce((n,l)=>n+available(l),0);
  return{testOnly:true,monthly,additional,total:monthly+additional,prices:this.prices,additionalExpiresAt:active.find(l=>l.kind==='additional')?.expiresAt??null,
   monthlyExpiresAt:active.find(l=>l.kind==='monthly')?.expiresAt??null,subscription:{rubPerMonth:490,monthlyCredits:1500,topUps:[{credits:100,rub:49},{credits:250,rub:109}],additionalDays:90}};
 }
 reserve(id:string,operation:AiOperation,quotedCredits?:number){if(this.holds.has(id))throw Error('Credit operation already exists');
  const credits=quotedCredits??this.prices[operation]??0;if(!Number.isSafeInteger(credits)||credits<0)throw Error('Invalid credit quote');if(this.snapshot().total<credits)throw Error('Недостаточно тестовых AI-кредитов.');
  let left=credits;const allocations:Hold['allocations']=[];
  for(const lot of this.lots.filter(l=>l.expiresAt>this.clock()).sort((a,b)=>Number(a.kind==='additional')-Number(b.kind==='additional')||a.expiresAt-b.expiresAt)){
   const held=[...this.holds.values()].filter(h=>h.status==='held').flatMap(h=>h.allocations).filter(a=>a.lotId===lot.id).reduce((n,a)=>n+a.credits,0);
   const amount=Math.min(left,lot.remaining-held);if(amount>0)allocations.push({lotId:lot.id,credits:amount});left-=amount;if(!left)break;
  }
  if(left)throw Error('Credit reservation conflict');this.holds.set(id,{operation,credits,allocations,status:'held'});return credits;
 }
 finish(id:string,success:boolean|number){const h=this.holds.get(id);if(!h)throw Error('Unknown credit hold');
  if(h.status!=='held')return h.settledCredits??0;
  const charge=typeof success==='number'?success:success?h.credits:0;if(!Number.isSafeInteger(charge)||charge<0||charge>h.credits)throw Error('Invalid credit settlement');
  let left=charge;for(const a of h.allocations){const amount=Math.min(left,a.credits);this.lots.find(l=>l.id===a.lotId)!.remaining-=amount;left-=amount;}
  h.settledCredits=charge;h.status=charge>0?'charged':'released';return charge;
 }
 journal(){return structuredClone([...this.holds].map(([id,h])=>({id,...h})));}
 setInitialTopUp(amount:number){if(!Number.isSafeInteger(amount)||amount<0||this.holds.size)throw Error('Invalid initial balance');this.lots=this.lots.map(l=>l.id==='test-top-up'?{...l,remaining:amount}:l);}
 exportState(){return structuredClone({version:1,lots:this.lots,holds:[...this.holds],period:this.period});}
 importState(state:ReturnType<TestCreditWallet['exportState']>){if(state.version!==1||!Array.isArray(state.lots)||!Array.isArray(state.holds)||state.lots.some(l=>!Number.isSafeInteger(l.remaining)||l.remaining<0))throw Error('Invalid wallet state');this.lots=structuredClone(state.lots);this.holds=new Map(structuredClone(state.holds));this.period=state.period;}
}
