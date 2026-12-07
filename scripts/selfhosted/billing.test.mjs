import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {verifiedPayment,reconcilePayment} from '../../server/billing/yookassa-preparation.mjs';
import {getProPrice} from '../../src/lib/subscriptionConfig.ts';

const order={id:'synthetic-order',trainer_id:'synthetic-trainer',provider_payment_id:'synthetic-payment',amount_kopecks:13900};
const paid={id:order.provider_payment_id,metadata:{order_id:order.id,trainer_id:order.trainer_id},amount:{value:'139.00',currency:'RUB'},paid:true,status:'succeeded',test:false};
test('approved display prices match server prices; yearly is not offered',async()=>{
 assert.equal(getProPrice('monthly',true).total,139);assert.equal(getProPrice('monthly').total,199);
 assert.equal(getProPrice('semiannual',true).total,597);assert.equal(getProPrice('semiannual').total,955);
 assert.doesNotMatch(await readFile('src/lib/subscriptionConfig.ts','utf8'),/yearly/);
 const sql=await readFile('supabase/billing/preview.sql','utf8');for(const price of [13900,19900,59700,95500])assert.ok(sql.includes(String(price)));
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
