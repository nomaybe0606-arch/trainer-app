import {targetView} from '../beta/contextPlan.ts';
import type { AiProvider, ProviderRequest, ProviderResult } from '../contracts.ts';
import { ProviderFailure } from '../providerFailure.ts';
import {readSse} from './stream.ts';

export const BASE_URL = 'https://api.timeweb.ai/v1';
export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }
export interface Generation { model: string; messages: ChatMessage[]; stream: boolean; temperature?: number;
  max_tokens?: number; max_completion_tokens?: number; [key: string]: unknown }
export interface DetailedUsage {
  inputTokens: number | null; outputTokens: number | null; reasoningTokens: number | null;
  cacheReadTokens: number | null; cacheWriteTokens: number | null; valid: boolean;
}
const object = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const count = (v: unknown): number | null => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;
export function redactSecret(value: unknown, secret: string): unknown {
  if (typeof value === 'string') return value.split(secret).join('[REDACTED]');
  if (Array.isArray(value)) return value.map(v => redactSecret(v, secret));
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k.split(secret).join('[REDACTED]'), redactSecret(v, secret)]));
  return value;
}
export function normalizeUsage(value: unknown): DetailedUsage {
  const u = object(value), p = object(u.prompt_tokens_details), c = object(u.completion_tokens_details);
  const inputTokens = count(u.prompt_tokens), outputTokens = count(u.completion_tokens);
  const reasoningTokens = count(c.reasoning_tokens);
  const cacheReadTokens = count(p.cached_tokens) ?? count(u.cache_read_input_tokens);
  const cacheWriteTokens = count(p.cache_write_tokens) ?? count(u.cache_creation_input_tokens);
  const aliasConflict = (count(p.cached_tokens) !== null && count(u.cache_read_input_tokens) !== null && p.cached_tokens !== u.cache_read_input_tokens)
    || (count(p.cache_write_tokens) !== null && count(u.cache_creation_input_tokens) !== null && p.cache_write_tokens !== u.cache_creation_input_tokens);
  const valid = inputTokens !== null && outputTokens !== null && !aliasConflict
    && (cacheReadTokens ?? 0) + (cacheWriteTokens ?? 0) <= inputTokens && (reasoningTokens ?? 0) <= outputTokens;
  return { inputTokens, outputTokens, reasoningTokens, cacheReadTokens, cacheWriteTokens, valid };
}
export interface ChatResult {
  model: string; text: string; finishReason: string | null; usage: DetailedUsage; elapsedMs: number;
  requestId: string | null; raw: unknown; apiCostRub: null;
  streamTiming?:import('../contracts.ts').StreamTiming;
}
export class GatewayError extends ProviderFailure {
  readonly code: string; readonly status: number | null;
  constructor(code: string, status: number | null = null, usage?: DetailedUsage) {
    super(`Timeweb request failed: ${code}`, usage ? { ...usage, source: usage.valid ? 'provider' : 'unknown' } : undefined);
    this.code = code; this.status = status;
  }
}
export interface StructuredGeneration {
  maxCompletionTokens: number; outputMode: 'local' | 'json_object' | 'json_schema';
  temperature?: number; reasoningEffort?: string;
}
export interface AdapterOptions {
  apiKey: string; baseUrl?: string; model: string;
  // Mandatory authorization callback runs before EVERY POST. It must durably reserve money.
  beforeRequest: (body: Readonly<Generation>) => Promise<void>;
  fetch?: typeof fetch; timeoutMs?: number;
  generation?: StructuredGeneration;
  /** Server-only grant after ownership checks and the privacy projection. Default remains synthetic-only. */
  authorizeContext?: (request:Readonly<ProviderRequest>)=>void|Promise<void>;
  onStreamEvent?:(event:unknown)=>void;
}
export function structuredChatRequest(request:Readonly<ProviderRequest>,model:string,g:StructuredGeneration):Generation {
  // Stable schema and public knowledge precede all per-call IDs, dialogue and client data.
  // No response/client-data cache is maintained by CoachFlow.
  const payload=request.contextBlocks ? {responseContract:request.responseContract,
    contextBlocks:[...request.contextBlocks.filter(b=>b.kind==='knowledge'||b.kind==='examples'),...request.contextBlocks.filter(b=>!['system','knowledge','examples'].includes(b.kind))],
    kind:request.kind,targets:request.context.source==='authorized'?targetView(request.targets):request.targets,message:request.message} : request;
  return {model,stream:false,...(model.startsWith('openai/')?{max_completion_tokens:g.maxCompletionTokens}:{max_tokens:g.maxCompletionTokens}),
    ...(g.temperature===undefined?{}:{temperature:g.temperature}),...(g.reasoningEffort===undefined?{}:{reasoning_effort:g.reasoningEffort}),
    ...(g.outputMode==='json_schema'?{response_format:{type:'json_schema',json_schema:{name:'coachflow_workout',strict:true,schema:request.responseContract}}}
      :g.outputMode==='json_object'?{response_format:{type:'json_object'}}:{}),
    messages:[{role:'system',content:request.system},{role:'user',content:JSON.stringify(payload)}]};
}
/** Timeweb's official OpenAPI requires include_usage for a final streaming usage chunk. */
export function streamingChatRequest(request:Readonly<ProviderRequest>,model:string,g:StructuredGeneration):Generation{
 return{...structuredChatRequest(request,model,g),stream:true,stream_options:{include_usage:true}};
}
export class TimewebProvider implements AiProvider {
  readonly id = 'timeweb' as const; readonly model: string;
  #key: string; #fetch: typeof fetch; #options: AdapterOptions;
  constructor(options: AdapterOptions) {
    if (options.baseUrl !== undefined && options.baseUrl !== BASE_URL) throw Error('Only official Timeweb endpoint allowed');
    if (!options.apiKey.trim() || /[\r\n]/.test(options.apiKey) || !options.model.trim()) throw Error('Server key and model are required');
    const g=options.generation;
    if(g&&(!Number.isSafeInteger(g.maxCompletionTokens)||g.maxCompletionTokens<1||g.maxCompletionTokens>32768
      ||!['local','json_object','json_schema'].includes(g.outputMode)))throw Error('Invalid structured generation configuration');
    this.#key = options.apiKey; this.model = options.model; this.#options = {...options,generation:options.generation?structuredClone(options.generation):undefined}; this.#fetch = options.fetch ?? globalThis.fetch;
  }
  async chat(body: Generation, signal?: AbortSignal): Promise<ChatResult> {
    const cap = body.max_tokens ?? body.max_completion_tokens;
    if (body.model !== this.model || body.stream !== false || !body.messages.length
      || (body.max_tokens !== undefined && body.max_completion_tokens !== undefined)
      || !Number.isSafeInteger(cap) || cap! < 1 || cap! > (this.#options.generation?.maxCompletionTokens ?? 2400)) throw Error('Invalid bounded chat request');
    // Clone prevents a caller changing a request after its budget was authorized.
    const request = structuredClone(body);
    await this.#options.beforeRequest(structuredClone(request));
    const start = performance.now();
    try {
      const response = await this.#fetch(BASE_URL + '/chat/completions', { method: 'POST', redirect: 'error',
        headers: { Authorization: `Bearer ${this.#key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(request),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(this.#options.timeoutMs ?? 90_000)]) : AbortSignal.timeout(this.#options.timeoutMs ?? 90_000) });
      if (!response.ok) throw new GatewayError('http_error', response.status);
      // Redact even a malicious upstream echo before any result reaches an artifact/logger.
      const raw = redactSecret(JSON.parse(await response.text()), this.#key), r = object(raw);
      const choice = object(Array.isArray(r.choices) ? r.choices[0] : undefined), msg = object(choice.message);
      if (typeof msg.content !== 'string' || typeof r.model !== 'string') throw new GatewayError('invalid_response', null, normalizeUsage(r.usage));
      return { model: r.model, text: msg.content, finishReason: msg.refusal?'refusal':typeof choice.finish_reason === 'string' ? choice.finish_reason : null,
        usage: normalizeUsage(r.usage), elapsedMs: Math.round(performance.now() - start), raw,
        requestId: typeof r.id === 'string' ? r.id : null, apiCostRub: null };
    } catch (e) { if (e instanceof GatewayError) throw e; throw new GatewayError('transport_timeout_or_invalid_json'); }
  }
  async generate(request: Readonly<ProviderRequest>, options: { signal?: AbortSignal }): Promise<ProviderResult> {
    if(request.context.source!=='synthetic'){if(request.context.source!=='authorized'||!this.#options.authorizeContext)throw Error('Only synthetic context allowed');await this.#options.authorizeContext(request);}
    const g=this.#options.generation??{maxCompletionTokens:2400,outputMode:'local' as const};
    const result = await this.chat(structuredChatRequest(request,this.model,g), options.signal);
    // Model JSON is deliberately NOT parsed here. The caller journals usage first.
    return { output:result.text, model:result.model,finishReason:result.finishReason,elapsedMs:result.elapsedMs,maxOutputTokens:g.maxCompletionTokens,
      usage:{...result.usage,source:result.usage.valid?'provider':'unknown'} };
  }
  /** One POST, no fallback/retry. The final usage event is required by the caller's financial guard. */
  async generateStream(request:Readonly<ProviderRequest>,options:{signal?:AbortSignal;onContent:(text:string,elapsedMs:number)=>void}):Promise<ProviderResult>{
    if(request.context.source!=='synthetic'){if(request.context.source!=='authorized'||!this.#options.authorizeContext)throw Error('Only synthetic context allowed');await this.#options.authorizeContext(request);}
    const g=this.#options.generation??{maxCompletionTokens:2400,outputMode:'local' as const},body=streamingChatRequest(request,this.model,g);
    await this.#options.beforeRequest(structuredClone(body));const start=performance.now();
    let text='',model:string|undefined,finish:string|null=null,usage:DetailedUsage=normalizeUsage(null),firstContentMs:number|null=null,done=false;
    try{
      const response=await this.#fetch(BASE_URL+'/chat/completions',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${this.#key}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(this.#options.timeoutMs??90000)]):AbortSignal.timeout(this.#options.timeoutMs??90000)});
      if(!response.ok)throw new GatewayError('http_error',response.status);
      if(!response.body||!response.headers.get('content-type')?.includes('text/event-stream'))throw new GatewayError('stream_content_type');
      await readSse(response.body,data=>{
        if(done)throw new GatewayError('data_after_stream_end');if(data==='[DONE]'){done=true;return;}
        const r=object(JSON.parse(data));this.#options.onStreamEvent?.(redactSecret(r,this.#key));
        if(r.error)throw new GatewayError('stream_provider_error');
        if(typeof r.model==='string'){if(r.model!==this.model||model&&model!==r.model)throw new GatewayError('stream_model_mismatch');model=r.model;}
        if(r.usage!==undefined&&r.usage!==null)usage=normalizeUsage(r.usage);
        const choices=r.choices;if(!Array.isArray(choices)||choices.length>1)throw new GatewayError('invalid_stream_choices');
        const choice=object(choices[0]),delta=object(choice.delta);
        if(delta.refusal)throw new GatewayError('refusal');
        if(typeof delta.content==='string'&&delta.content){if(finish!==null)throw new GatewayError('content_after_finish');firstContentMs??=Math.round(performance.now()-start);text+=delta.content;if(text.length>100000)throw new GatewayError('oversized_stream_content');options.onContent(text,Math.round(performance.now()-start));}
        if(typeof choice.finish_reason==='string')finish=choice.finish_reason;
      });
      if(!done||!model||!finish)throw new GatewayError('incomplete_stream',null,usage);
      const elapsedMs=Math.round(performance.now()-start),streamTiming={firstContentMs,firstVisibleMs:null,generationMs:elapsedMs,outputTokensPerSecond:usage.outputTokens===null||elapsedMs===0?null:usage.outputTokens*1000/elapsedMs};
      return{output:redactSecret(text,this.#key),model,finishReason:finish,elapsedMs,maxOutputTokens:g.maxCompletionTokens,streamTiming,usage:{...usage,source:usage.valid?'provider':'unknown'}};
    }catch(e){if(e instanceof GatewayError)throw e;throw new GatewayError('stream_transport_or_invalid_event',null,usage);}
  }
}
