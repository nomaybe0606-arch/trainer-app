import { appendFile,mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProvider,loadServerConfig } from '../config.ts';
import type { AdapterOptions } from '../timeweb/adapter.ts';
import { PersistentBudget, MAX_EXPERIMENT_BUDGET_RUB } from '../timeweb/budget.ts';
import { UsageLedger } from '../accounting.ts';
import type { UsageRecord } from '../contracts.ts';
import type { UsageReceiptRepository } from './ports.ts';
import { ProgramMockProvider } from './service.ts';

export const LUNA_MODEL='openai/gpt-6-luna';
export const SHARED_BUDGET=fileURLToPath(new URL('../../../../output/coachflow-ai-stage2/budget-ledger.json',import.meta.url));
export interface ServerConfig {
  provider:'mock'|'timeweb';maxCompletionTokens:number;outputMode:'local'|'json_object'|'json_schema';
  reasoningHeadroom:number;visibleAnswerBudget:number;temperature?:number;reasoningEffort?:string;
  paidEnabled:boolean;requestReserveRub:number;budgetRub:number;
}
export function serverConfig(env:Readonly<Record<string,string|undefined>>):ServerConfig {
  if(Object.entries(env).some(([k,v])=>v&&/^(VITE_|PUBLIC_|NEXT_PUBLIC_).*(AI|TIMEWEB).*(KEY|TOKEN|SECRET)/.test(k)))throw Error('Public AI secrets forbidden');
  const provider=env.AI_SERVER_PROVIDER??'mock';if(!['mock','timeweb'].includes(provider))throw Error('Unsupported server provider');
  if(env.AI_SERVER_MODEL&&env.AI_SERVER_MODEL!==LUNA_MODEL)throw Error('Stage 3 model must be GPT-6 Luna');
  if(['AI_SERVER_MAX_COMPLETION_TOKENS','AI_SERVER_REASONING_HEADROOM','AI_SERVER_VISIBLE_TOKENS','AI_SERVER_TEMPERATURE','AI_BUDGET_RUB','AI_SERVER_REQUEST_RESERVE_RUB']
    .some(k=>env[k]!==undefined&&!env[k]!.trim()))throw Error('Empty numeric configuration is unknown, not zero');
  const maxCompletionTokens=Number(env.AI_SERVER_MAX_COMPLETION_TOKENS??8192),reasoningHeadroom=Number(env.AI_SERVER_REASONING_HEADROOM??4096),visibleAnswerBudget=Number(env.AI_SERVER_VISIBLE_TOKENS??4096);
  if(![maxCompletionTokens,reasoningHeadroom,visibleAnswerBudget].every(Number.isSafeInteger)||maxCompletionTokens<256||maxCompletionTokens>32768
    ||reasoningHeadroom<0||visibleAnswerBudget<256||reasoningHeadroom+visibleAnswerBudget>maxCompletionTokens)throw Error('Invalid combined reasoning/output budget');
  const outputMode=env.AI_SERVER_OUTPUT_MODE??'local';if(!['local','json_object','json_schema'].includes(outputMode))throw Error('Unknown structured output mode');
  const temperature=env.AI_SERVER_TEMPERATURE===undefined?undefined:Number(env.AI_SERVER_TEMPERATURE);
  if(temperature!==undefined&&(!Number.isFinite(temperature)||temperature<0||temperature>2))throw Error('Invalid temperature');
  const reasoningEffort=env.AI_SERVER_REASONING_EFFORT||undefined;
  if(reasoningEffort!==undefined&&!['none','minimal','low','medium','high'].includes(reasoningEffort))throw Error('Invalid reasoning effort');
  const budgetRub=Number(env.AI_BUDGET_RUB??18),requestReserveRub=Number(env.AI_SERVER_REQUEST_RESERVE_RUB??2);
  if(!(budgetRub>0&&budgetRub<=MAX_EXPERIMENT_BUDGET_RUB&&requestReserveRub>0&&requestReserveRub<=budgetRub))throw Error('Invalid primary experiment spending limits');
  return{provider:provider as ServerConfig['provider'],maxCompletionTokens,reasoningHeadroom,visibleAnswerBudget,
    outputMode:outputMode as ServerConfig['outputMode'],temperature,reasoningEffort,paidEnabled:env.AI_SERVER_ENABLE_PAID==='true',requestReserveRub,budgetRub};
}
export class FileUsageReceipts implements UsageReceiptRepository {
  readonly file:string;
  constructor(file:string){this.file=file;}
  async append(receipt:Readonly<UsageRecord>){await mkdir(dirname(this.file),{recursive:true});await appendFile(this.file,JSON.stringify({recordedAt:new Date().toISOString(),...receipt})+'\n',{mode:0o600});}
}
export class BudgetUsageReceipts implements UsageReceiptRepository {
  readonly store:UsageReceiptRepository;readonly budget:PersistentBudget;readonly maximumOutputTokens:number;
  constructor(store:UsageReceiptRepository,budget:PersistentBudget,maximumOutputTokens=32768){this.store=store;this.budget=budget;this.maximumOutputTokens=maximumOutputTokens;}
  async append(receipt:Readonly<UsageRecord>){
    await this.store.append(receipt); // Durable receipt before parsing/validation, including failed calls.
    if(receipt.provider!=='timeweb')return;
    const entry=(await this.budget.snapshot()).entries.find(e=>e.id===receipt.requestId);
    if(!entry)return; // Authorization/preflight denied before any reservation or HTTP.
    const known=receipt.source==='provider'&&receipt.inputTokens!==null&&receipt.outputTokens!==null&&receipt.estimatedCost!==null;
    const within=known&&receipt.outputTokens!<=this.maximumOutputTokens&&Math.ceil(receipt.estimatedCost!*1e6)<=entry.reservedMicros;
    await this.budget.mark(receipt.requestId,within?'completed':'uncertain');
    if(!within)throw Error('Unknown or excessive request charge; reservation retained');
  }
}
export const lunaLedger=()=>new UsageLedger({[`timeweb/${LUNA_MODEL}`]:{
  currency:'RUB',inputPerMillion:17.5,outputPerMillion:68,
  note:'Conservative experiment estimate: full input at 125% of owner rate 14; cache discounts ignored; reasoning already in output. Not API invoice.'}});
export function serverProvider(config:ServerConfig,env:Readonly<Record<string,string|undefined>>,overrides:Partial<AdapterOptions>={}) {
  if(config.provider==='mock')return new ProgramMockProvider();
  if(!env.AI_API_KEY?.trim())throw Error('Server-only AI_API_KEY required');
  const budget=new PersistentBudget(SHARED_BUDGET,config.budgetRub);
  return createProvider(loadServerConfig({AI_PROVIDER:'timeweb',AI_MODEL:LUNA_MODEL}),{...overrides,apiKey:env.AI_API_KEY,baseUrl:env.AI_BASE_URL,model:LUNA_MODEL,
    generation:{maxCompletionTokens:config.maxCompletionTokens,outputMode:config.outputMode,temperature:config.temperature,reasoningEffort:config.reasoningEffort},
    beforeRequest:overrides.beforeRequest??(async body=>{
      if(!config.paidEnabled)throw Error('Paid calls disabled; owner authorization required');
      const snapshot=await budget.snapshot();
      if(snapshot.entries.some(e=>e.status!=='completed'))throw Error('Previous uncertain spending requires owner reconciliation; no reset performed');
      const payload=JSON.parse(body.messages[1].content) as {requestId?:string};
      if(!payload.requestId)throw Error('Request identity missing');
      await budget.reserve(payload.requestId,Math.ceil(config.requestReserveRub*1e6));
      // Kept reserved until a separately reconciled billing outcome; automatic retries are forbidden.
    })});
}
