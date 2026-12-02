export type ProviderId = 'mock' | 'openai' | 'deepseek' | 'gemini' | 'timeweb';
export type Measurement = 'reps' | 'time';
export type Unit = 'kg' | 'lb';
export type Goal = 'strength' | 'hypertrophy' | 'fitness' | 'return' | 'beginner';
/** Optional server-owned metadata; no equipment limits are inferred. */
export interface LoadProfile {
  kind: 'external' | 'bodyweight' | 'assisted' | 'unknown'; source: string; version: string;
  limits?: { unit: 'kg'; minimum: number; maximum: number; increment: number | null };
}
export interface CatalogExercise {
  id: string; name: string; muscleGroup: string; equipment: string;
  pattern: string; goal: string; safetyTags: string[];
  variationType: 'none' | 'grip_width' | 'stance_width'; measurement: Measurement;
  seedNumber: number;
  loadProfile?: LoadProfile;
}
export interface DemoClient {
  id: string; alias: string; goal: Goal; experience: string;
  preferredUnit: Unit; preferredExerciseIds: string[]; availableEquipment: string[];
  equipmentAvailability?: 'known' | 'unknown';
  excludedExerciseIds: string[]; notes: string;
}
export interface ObservedSet {
  id: string; exerciseId: string; measurement: Measurement; weightKg: number | null;
  reps: number | null; seconds: number | null; rpe: number | null; completed: boolean;
  variationValue?: 'narrow' | 'medium' | 'wide' | null;
  rir?: number | null;
}
export interface HistoryWorkout { id: string; clientId: string; date: string; sets: ObservedSet[] }
export interface LocalTemplate { id: string; name: string; exerciseIds: string[]; entries?:unknown[];groups?:unknown[] }
export interface FixtureData {
  source: 'synthetic' | 'authorized'; asOf: string; trainerId: string;
  catalogSource: { file: string; sha256: string; identity: 'repository-seed-not-live-verified' | 'authenticated-database' };
  catalog: CatalogExercise[]; clients: DemoClient[]; history: HistoryWorkout[]; templates: LocalTemplate[];
}
export type ReasonCode = 'repeat_last_load' | 'small_progression' | 'reduce_load' | 'first_exposure';
export interface ProposedSet { weightKg: number | null; reps: number | null; seconds: number | null }
export interface CandidateExercise {
  exerciseId: string; measurement: Measurement; weightUnit: Unit; sets: ProposedSet[];
  restSeconds: number; reasonCode: ReasonCode; evidenceIds: string[];
}
export interface CandidateDraft { draftId: string; clientId: string; date: string; exercises: CandidateExercise[] }
export interface CandidateResponse { schemaVersion: 'coachflow.ai/v1'; drafts: CandidateDraft[] }
export interface Evidence {
  setId: string; workoutId: string; clientId: string; date: string; exerciseId: string;
  measurement: Measurement; weightKg: number | null; reps: number | null; seconds: number | null; rpe: number | null;
  variationValue?: 'narrow' | 'medium' | 'wide' | null;
  rir?: number | null;
}
export interface DraftWarning { code: string; message: string }
export interface DraftExercise extends CandidateExercise { explanation: string; historyEvidence: Evidence[]; warnings: DraftWarning[] }
export interface WorkoutDraft {
  schemaVersion: 'coachflow.ai/v1' | 'coachflow.ai/v2' | 'coachflow.ai/v3'; id: string; clientId: string; date: string; title: string;
  revision: number; status: 'unreviewed'; persisted: false; exercises: DraftExercise[]; warnings: DraftWarning[];
}
export interface CoachMessage { source: 'text' | 'transcript'; text: string; role?: 'user' | 'assistant' }
export type CoachTurn = {
  expectedRevision: number; message: CoachMessage;
} & ({ kind: 'generate'; targets: Array<{ clientId: string; date: string }> }
  | { kind: 'revise'; draftIds: string[] });
export interface Target { draftId: string; clientId: string; date: string; current: WorkoutDraft | null }
export interface ProviderContext {
  source: 'synthetic' | 'authorized'; asOf: string; catalog: CatalogExercise[]; clients: DemoClient[];
  evidence: Evidence[]; templates: LocalTemplate[]; historyCounts: Record<string, number>;
  historyWindow?: number | null;
  sessionConstraints?:Array<{clientId:string;timeBudgetMinutes:number;warmupMinutes:number;source:string;version:string}>;
}
export interface ProviderRequest {
  requestId: string; system: string; message: CoachMessage; kind: CoachTurn['kind'];
  dialogue: CoachMessage[]; targets: Target[]; context: ProviderContext;
  responseContract: Record<string, unknown>;
  contextBlocks?: ContextBlock[];
}
export interface ContextBlock {
  kind: 'system' | 'knowledge' | 'examples' | 'methodology' | 'client' | 'dialogue';
  version: string; source: string; available: boolean; content: unknown; sha256: string;
  references: Array<{ id: string; version: string; source: string }>;
}
export interface TokenUsage {
  inputTokens: number | null; outputTokens: number | null; source: 'provider' | 'estimated' | 'unknown';
  reasoningTokens?: number | null; cacheReadTokens?: number | null; cacheWriteTokens?: number | null;
}
export interface StreamTiming {firstContentMs:number|null;firstVisibleMs:number|null;generationMs:number;outputTokensPerSecond:number|null}
export interface ProviderResult { output: unknown; model: string; usage: TokenUsage; finishReason?: string | null; elapsedMs?: number; maxOutputTokens?:number;streamTiming?:StreamTiming }
export interface AiProvider {
  readonly id: ProviderId; readonly model: string;
  generate(request: Readonly<ProviderRequest>, options: { signal?: AbortSignal }): Promise<ProviderResult>;
}
export interface PriceRate { currency: string; inputPerMillion: number; outputPerMillion: number; note: string }
export interface UsageRecord extends TokenUsage {
  requestId: string; provider: ProviderId; model: string; elapsedMs: number;
  outcome: 'received' | 'accepted' | 'rejected' | 'failed'; estimatedCost: number | null; currency: string | null; pricingNote: string | null;
  pricing: PriceRate | null;
  trainerId?:string; conversationId?:string;
}
