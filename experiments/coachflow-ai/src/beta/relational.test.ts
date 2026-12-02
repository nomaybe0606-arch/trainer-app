import test from 'node:test';import assert from 'node:assert/strict';
import {encodeState,decodeState,stateMetadata,compactResult} from './records.ts';
import {LocalMvp} from '../mvp/service.ts';import {initialBetaState} from './storage.ts';
import {HostedDomain,initialDomainState} from './domain.ts';import {Database,owner} from './testingDomain.ts';
import {requestProfile} from './requestContext.ts';
globalThis.fetch=async()=>{throw Error('No external network in record tests');};
test('draft-only program requests retain the program path after the single-submit migration',()=>{assert.equal(requestProfile('Предложи тренировку'),'program');assert.equal(requestProfile('Набросай программу'),'program');});
async function fixture(){const app=await LocalMvp.create({domain:new HostedDomain(new Database() as any,owner,initialDomainState(),async()=>{}),testTopUp:0}),p={trainerId:owner,subject:'offline'},v=await app.createChat(p),state=initialBetaState();state.fieldApp=await app.checkpoint();state.wallet=state.fieldApp.wallet;state.domain=initialDomainState();return{app,p,v,state};}
test('record codec reconstructs conversations, messages, wallet and scope without the diagnostic archive',async()=>{
 const {state,v}=await fixture();state.fieldApp!.chats[0][1].messages.push({id:'m1',role:'user',text:'Исходный запрос'});state.artifacts['raw-original']='x'.repeat(1_000_000);
 const rows=encodeState(state,undefined,{legacy:true}),read=rows.filter(r=>!['diagnostics','versions'].includes(r.kind)),restored=decodeState(stateMetadata(state),read,100e6);
 assert.deepEqual(restored.fieldApp!.chats,state.fieldApp!.chats);assert.equal(restored.fieldApp!.sessions[0].snapshot.id,v.chat.id);assert.deepEqual(restored.wallet,state.wallet);assert.deepEqual(restored.artifacts,{});assert(!JSON.stringify(read).includes('raw-original'));
});
test('archive growth does not change any operational record or its write representation',async()=>{
 const {state}=await fixture(),normal=()=>encodeState(state).filter(r=>r.kind!=='diagnostics');const before=normal();state.artifacts['very-old-response']='y'.repeat(2_000_000);assert.deepEqual(normal(),before);
});
test('compact results contain current changes instead of the full dialogue and old programs',async()=>{
 const {v}=await fixture(),before=structuredClone(v);before.chat.messages.push({id:'old',role:'user',text:'old'});const next=structuredClone(before);next.chat.messages.push({id:'new',role:'assistant',text:'done'});next.chat.revision++;
 const result=compactResult(next,'operation-1',before);assert.equal(result.kind,'operation-result');assert.deepEqual(result.messages.map((m:any)=>m.id),['new']);assert(!Object.hasOwn(result.chat,'messages'));assert(!Object.hasOwn(result,'conversation'));assert.equal(result.conversationRevision,v.conversation.revision);
});
test('migration preserves duplicate legacy receipt events individually while runtime keeps one current usage row',async()=>{
 const {state}=await fixture();const receipt:any={requestId:'same',userRequestId:'request',estimatedCost:.1,validation:'accepted'};state.receipts=[receipt,structuredClone(receipt)];const rows=encodeState(state,undefined,{legacy:true});assert.equal(rows.filter(r=>r.kind==='usage'&&r.key==='same').length,1);assert.equal(rows.filter(r=>r.kind==='diagnostics'&&r.key.startsWith('legacy-receipt-event:')).length,2);
});
