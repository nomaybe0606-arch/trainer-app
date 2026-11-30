import { argv, env, stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LocalAssistant } from './assistant.ts';
import { UsageLedger } from './accounting.ts';
import { loadServerConfig, createProvider } from './config.ts';
import { createFixtures } from './fixtures.ts';
import { toCoachFlowPreview } from './coachflowBridge.ts';
import type { CoachTurn } from './contracts.ts';

const config=loadServerConfig(env),data=createFixtures();
const assistant=new LocalAssistant(data,createProvider(config),new UsageLedger(config.rates));
const message=(text:string)=>({source:'text' as const,text});
const date='2026-11-26';

async function demo() {
  const one=assistant.createConversation();
  const a=await assistant.turn(one.id,{kind:'generate',expectedRevision:0,targets:[{clientId:data.clients[0].id,date}],message:message('Следующая тренировка для первого клиента.')});
  const batch=assistant.createConversation();
  const b=await assistant.turn(batch.id,{kind:'generate',expectedRevision:0,targets:data.clients.map(c=>({clientId:c.id,date})),message:message('Составь пять индивидуальных тренировок с учётом истории и целей.')});
  const selected=[b.drafts[1].id,b.drafts[3].id];
  const unchanged=b.drafts.filter(d=>!selected.includes(d.id));
  const c=await assistant.turn(batch.id,{kind:'revise',expectedRevision:b.revision,draftIds:selected,message:message('Уменьши объём: на один подход меньше только в этих двух черновиках.')});
  const preserved=unchanged.every(d=>JSON.stringify(d)===JSON.stringify(c.drafts.find(next=>next.id===d.id)));
  if(!preserved)throw Error('Non-target drafts changed');
  const result={prototype:'coachflow-ai-stage-1-local-only',syntheticOnly:true,externalCalls:0,
    catalog:data.catalogSource,clients:data.clients.map(client=>({id:client.id,goal:client.goal,historyWorkouts:data.history.filter(w=>w.clientId===client.id).length})),
    scenarios:{A:a,B:b,C:c},unchangedDraftsPreserved:preserved,coachFlowPreviews:c.drafts.map(toCoachFlowPreview),usage:assistant.ledger.list(),totals:assistant.ledger.totals()};
  const file=argv[3]?resolve(argv[3]):fileURLToPath(new URL('../../../output/coachflow-ai-stage1/demo.json',import.meta.url));
  mkdirSync(resolve(file,'..'),{recursive:true});writeFileSync(file,JSON.stringify(result,null,2));
  console.log(JSON.stringify({status:'PASS',scenarioA:a.drafts.length,scenarioB:b.drafts.length,scenarioCChanged:c.changedDraftIds.length,
    unchangedDraftsPreserved:preserved,externalCalls:0,report:file,usage:assistant.ledger.list(),totals:assistant.ledger.totals()},null,2));
}
async function chat() {
  const conversation=assistant.createConversation();const rl=createInterface({input:stdin,output:stdout});
  console.log('Локальный mock, только вымышленные клиенты. Никаких API-вызовов или сохранения в CoachFlow.');
  console.log(data.clients.map(c=>`${c.id}: ${c.alias} · ${c.goal}`).join('\n'));
  console.log('/generate all|demo-client-a YYYY-MM-DD текст; /revise draft-id[,draft-id] текст; /list; /quit');
  rl.setPrompt('AI mock> ');rl.prompt();
  try {
    for await(const input of rl) {
      const line=input.trim();if(line==='/quit')break;
      if(line==='/list'){console.log(JSON.stringify(assistant.snapshot(conversation.id),null,2));rl.prompt();continue;}
      const generate=/^\/generate\s+(\S+)\s+(\S+)\s+(.+)$/.exec(line);
      const revise=/^\/revise\s+(\S+)\s+(.+)$/.exec(line);
      const revision=assistant.snapshot(conversation.id).revision;
      let turn:CoachTurn;
      if(generate)turn={kind:'generate',expectedRevision:revision,message:message(generate[3]),targets:(generate[1]==='all'?data.clients.map(c=>c.id):generate[1].split(',')).map(clientId=>({clientId,date:generate[2]}))};
      else if(revise)turn={kind:'revise',expectedRevision:revision,draftIds:revise[1].split(','),message:message(revise[2])};
      else{console.log('Укажите явные цели /generate или /revise. Mock-уточнения: «легче» или «уменьши объём».');rl.prompt();continue;}
      try{console.log(JSON.stringify(await assistant.turn(conversation.id,turn),null,2));}catch(error){console.log(error instanceof Error?error.message:'Request rejected');}
      rl.prompt();
    }
  }finally{rl.close();}
}
if(argv[2]==='demo')await demo();else if(argv[2]==='chat')await chat();else throw Error('Use demo or chat');
