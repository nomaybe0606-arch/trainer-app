import {requestProfile} from '../beta/requestContext.ts';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ProviderRequest } from '../contracts.ts';
import type { ContextScope, ContextSource, SourceData } from './context.ts';

const ROOT = new URL('../../knowledge/CoachFlow-AI-Knowledge-v1.0/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), 'utf8').trim();
const digest = (text: string) => createHash('sha256').update(text).digest('hex');
const manifest = JSON.parse(read('manifest.json')) as {version: string; professional_sections: number; expert_cases: number};
const index = JSON.parse(read('knowledge-index.json')) as Record<string, unknown>;
if (manifest.professional_sections !== 8 || manifest.expert_cases !== 12) throw Error('Unexpected knowledge package');

export const CORE_PROFESSIONAL_POLICY = read('core-policy.md');
export const KNOWLEDGE_VERSION = manifest.version;
export const MAX_KNOWLEDGE_BYTES = 24_000;
export type KnowledgeMode = 'CREATE' | 'EDIT' | 'ANALYZE' | 'PLAN' | 'LOG' | 'Q&A';
export interface KnowledgeDocument { id: string; version: string; source: string; sha256: string; text: string }
export interface SourceReview {
  id: string; citation_allowed: boolean; status: string; metadata_verified: boolean;
  claim_review: string; reuse_review: string; allowed_claims: string[]; section_candidates: number[];
  title: string; url: string;
}
const reviewText = read('../source-review.json');
const review = JSON.parse(reviewText) as {version: string; sources: SourceReview[]};
const originals = JSON.parse(read('sources.json')) as {sources: Array<{id: string; status: string}>};
if (review.sources.length !== originals.sources.length || new Set(review.sources.map(s => s.id)).size !== originals.sources.length
  || originals.sources.some(s => !review.sources.some(r => r.id === s.id))) throw Error('Incomplete source review');

/** Metadata identity alone never authorizes a claim or full-text reuse. */
export function citationAllowed(source: SourceReview): boolean {
  return source.id !== 'S23' && source.id !== 'S24' && source.citation_allowed === true
    && source.status === 'verified_for_citation' && source.metadata_verified === true
    && source.claim_review === 'verified' && source.reuse_review === 'verified'
    && source.allowed_claims.length > 0;
}
export const sourceReviewSnapshot = () => structuredClone(review);
const sectionFiles = ['01-methodology', '02-biomechanics', '03-anatomy', '04-muscle-physiology',
  '05-fatigue', '06-periodization', '07-adaptation', '08-sport-physiology'];
const document = (id: string, source: string): KnowledgeDocument => {
  const text = read(source), sha256 = digest(text);
  return {id, version: `${KNOWLEDGE_VERSION}/${sha256}`, source: `CoachFlow-AI-Knowledge-v1.0/${source}`, sha256, text};
};
const sections = sectionFiles.map((name, i) => document(`CF-KB-${String(i + 1).padStart(2, '0')}`, `professional/${name}.md`));
const examples = Array.from({length: 12}, (_, i) => document(`CF-CASE-${String(i + 1).padStart(2, '0')}`, `expert-cases/${String(i + 1).padStart(2, '0')}.md`));
const unique = (values: number[]) => [...new Set(values)];

export function knowledgeMode(request: Readonly<ProviderRequest>): KnowledgeMode {
  if(request.context.source==='authorized'&&request.system.includes('ПРОФЕССИОНАЛЬНЫЙ ДИАЛОГ'))return requestProfile(request.message.text)==='analysis'?'ANALYZE':'Q&A';
  // LOG has no implementation in the workout-draft contract. Recognized log intents fail closed.
  if (/^\s*(?:запиши|записать|зафиксируй|зафиксировать|сохрани\s+результат|заверши\s+тренировку|завершить\s+тренировку|log\b|record\s+results)/iu.test(request.message.text)) return 'LOG';
  if (request.kind === 'revise') return 'EDIT';
  if (/план\s+на|долгосроч|микроцикл|мезоцикл|periodiz|long.term/iu.test(request.message.text)) return 'PLAN';
  return 'CREATE';
}

/** Deterministic topic routing, not an LLM classifier. Only the current authorized clients are inspected. */
export function selectProfessionalKnowledge(request: Readonly<ProviderRequest>, mode = knowledgeMode(request)) {
  if (mode === 'LOG') return {mode, sectionIds: [] as number[], caseIds: [] as number[], topics: [] as string[]};
  const requestedIds = new Set(request.targets.length?request.targets.map(t=>t.clientId):request.context.source==='authorized'?request.context.clients.map(c=>c.id):[]);
  const clients = request.context.clients.filter(c => requestedIds.has(c.id));
  const text = mode==='Q&A'?request.message.text:[request.message.text, ...clients.flatMap(c => [c.goal, c.experience, c.notes])].join('\n');
  const matched: number[] = [], cases: number[] = [], topics: string[] = [];
  const match = (pattern: RegExp, topic: string, ids: number[], caseIds: number[]) => {
    if (pattern.test(text)) { topics.push(topic); matched.push(...ids); cases.push(...caseIds); }
  };
  match(/бол[ьи]|резк|дискомфорт|ограничен|противопоказ|поясниц|колен|плеч.*боль|pain|constraint/iu, 'limitations', [7, 2], [4]);
  match(/устал|утом|восстанов|засто|сон|недосып|fatigue|plateau|sleep/iu, 'fatigue', [5, 4, 6], [2, 3]);
  match(/нович|первое занятие|начинающ|beginner|first.session/iu, 'beginner', [1, 7], [5]);
  match(/прогресс|шаг веса|повыс|progress/iu, 'progression', [6, 4], [8]);
  match(/приоритет|плечи и руки|priority/iu, 'priorities', [1, 2], [1]);
  match(/квадрицеп|бедр|изометр|амплитуд|анатом|биомех|длин[аыеу]|сгибани.*ног|разгибани.*рук|anatom|biomech/iu, 'mechanics', [2, 3], [12]);
  match(/периодизац|долгосроч|микроцикл|мезоцикл|periodiz/iu, 'periodization', [6, 5], [6]);
  match(/энерг|лактат|аэроб|кардио|бел[ок]|дефицит|гликоген|energy|aerobic|protein/iu, 'physiology', [8, 4], []);
  match(/методолог|стиль тренера|предпочтени.*тренер|methodology/iu, 'methodology', [1], [7]);
  if (new Set(request.targets.map(t => t.clientId)).size > 1) { cases.unshift(10); topics.push('batch'); }
  if (mode === 'EDIT') cases.unshift(9);
  if (mode === 'PLAN') cases.push(6);
  const base = Array.isArray(index[mode]) ? index[mode] as number[] : [];
  return {mode, sectionIds: unique([...matched, ...base]).slice(0, 6), caseIds: unique(cases).slice(0, 3), topics};
}

export class LocalProfessionalSource implements ContextSource {
  readonly kind: 'knowledge' | 'examples';
  constructor(kind: 'knowledge' | 'examples') { this.kind = kind; }
  async load(_scope: ContextScope, request?: Readonly<ProviderRequest>): Promise<SourceData> {
    if (!request) throw Error('Knowledge selection requires an authorized request');
    const selection = selectProfessionalKnowledge(request);
    if (selection.mode === 'LOG') throw Error('LOG is not supported by the v2 draft endpoint; no results recorded');
    const chosenSections = selection.sectionIds.map(id => sections[id - 1]);
    const chosenExamples = selection.caseIds.map(id => examples[id - 1]);
    if (Buffer.byteLength(JSON.stringify([chosenSections, chosenExamples]), 'utf8') > MAX_KNOWLEDGE_BYTES) throw Error('Knowledge context exceeds local byte budget');
    const documents = this.kind === 'knowledge' ? chosenSections : chosenExamples;
    const allowed = review.sources.filter(s => citationAllowed(s) && s.section_candidates.some(id => selection.sectionIds.includes(id)));
    const references = this.kind === 'knowledge' ? allowed.map(s => ({id: s.id, version: review.version, source: s.url}))
      : documents.map(({id, version, source}) => ({id, version, source}));
    return {version: `${KNOWLEDGE_VERSION}/review:${digest(reviewText)}`, source: 'local-editorial-knowledge/CoachFlow-AI-Knowledge-v1.0',
      available: documents.length > 0, ownerTrainerId: null, published: true, clientIds: [], references,
      content: documents.length ? {selection, documents, evidenceStatus: 'editorial-material-not-a-reviewed-claim-map',
        ...(this.kind === 'knowledge' ? {citations: allowed.map(s => ({id: s.id, title: s.title, url: s.url, allowedClaims: s.allowed_claims}))}
          : {usage: 'Illustrative examples only; never client history or mandatory numeric templates'})} : []};
  }
}
