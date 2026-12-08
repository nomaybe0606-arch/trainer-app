import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {verifiedPayment,reconcilePayment,verifiedRefund,reconcileRefund} from '../../server/billing/yookassa-preparation.mjs';
import {getProPrice} from '../../src/lib/subscriptionConfig.ts';

const order={id:'synthetic-order',trainer_id:'synthetic-trainer',provider_payment_id:'synthetic-payment',amount_kopecks:13900,currency:'RUB'};
const paid={id:order.provider_payment_id,metadata:{order_id:order.id,trainer_id:order.trainer_id},amount:{value:'139.00',currency:'RUB'},paid:true,status:'succeeded',test:false};
test('approved display prices match server prices; yearly is not offered',async()=>{
 assert.equal(getProPrice('monthly',true).total,139);assert.equal(getProPrice('monthly').total,199);
 assert.equal(getProPrice('semiannual',true).total,597);assert.equal(getProPrice('semiannual').total,597);
 assert.doesNotMatch(await readFile('src/lib/subscriptionConfig.ts','utf8'),/yearly/);
 const sql=await readFile('supabase/migrations/20261208110000_subscription_payment_referrals.sql','utf8');
 const p=JSON.parse(await readFile('src/lib/subscription-policy.json','utf8'));
 assert.ok(sql.includes(`VALUES(true,'${p.version}','${p.currency}',${p.monthlyKopecks},${p.firstMonthlyKopecks},${p.semiannualKopecks},${p.monthlyDiscountPercent},${p.semiannualDiscountPercent},${p.referralDays},false)`));
 assert.doesNotMatch(sql,/95500/);
});

const refund={id:'refund-fixture',payment_id:order.provider_payment_id,status:'succeeded',amount:{value:'139.00',currency:'RUB'}};
test('refund verifies fetched parent payment mode; refund itself has no test flag',()=>{
 assert.equal(verifiedRefund(order,refund,{payment:paid}).amountKopecks,13900);
 assert.throws(()=>verifiedRefund(order,refund,{payment:{...paid,test:true}}));
 assert.throws(()=>verifiedRefund(order,{...refund,payment_id:'foreign'},{payment:paid}));
 assert.throws(()=>verifiedRefund(order,{...refund,amount:{value:'140.00',currency:'RUB'}},{payment:paid}));
 assert.throws(()=>verifiedRefund(order,refund));
});
test('refund notification cannot forge success; both provider resources are read once',async()=>{
 let reads=0,commits=0;
 const result=await reconcileRefund({order,notification:{object:{id:refund.id,status:'succeeded'}},retrieveRefund:async()=>{reads++;return {...refund,status:'pending'};},retrievePayment:async()=>{reads++;return paid;},commitVerified:async v=>{commits++;return v;}});
 assert.equal(result.status,'pending');assert.equal(reads,2);assert.equal(commits,1);
 await assert.rejects(reconcileRefund({order,notification:{object:{id:refund.id}},retrieveRefund:async()=>{throw Error('offline');},retrievePayment:async()=>{throw Error('must not fetch');},commitVerified:async()=>{throw Error('must not commit');}}),/offline/);
});
test('provider confirmation requires exact identity, currency, amount, mode and paid status',()=>{
 assert.equal(verifiedPayment(order,paid).amountKopecks,13900);
 for(const patch of [{id:'foreign'},{metadata:{order_id:order.id,trainer_id:'foreign'}},{amount:{currency:'USD',value:'139.00'}},{amount:{currency:'RUB',value:'1.00'}},{test:true},{paid:false},{amount:{currency:'RUB',value:'1.39e2'}}])assert.throws(()=>verifiedPayment(order,{...paid,...patch}));
});
test('forged success notification cannot activate access; result is fetched independently',async()=>{
 let commits=0,reads=0;
 const result=await reconcilePayment({order,notification:{object:{id:order.provider_payment_id,status:'succeeded'}},retrievePayment:async()=>{reads++;return {...paid,status:'pending',paid:false};},commitVerified:async v=>{commits++;return v;}});
 assert.equal(result.status,'pending');assert.equal(reads,1);assert.equal(commits,1);
 await assert.rejects(reconcilePayment({order,notification:{object:{id:'foreign'}},retrievePayment:async()=>{throw Error('must not fetch');},commitVerified:async()=>{throw Error('must not commit');}}),/stored order/);
});
test('provider unavailability never commits a guessed result or retries payment',async()=>{
 let reads=0,commits=0;
 await assert.rejects(reconcilePayment({order,notification:{object:{id:order.provider_payment_id}},retrievePayment:async()=>{reads++;throw Error('network');},commitVerified:async()=>{commits++;}}),/network/);
 assert.equal(reads,1);assert.equal(commits,0);
});
