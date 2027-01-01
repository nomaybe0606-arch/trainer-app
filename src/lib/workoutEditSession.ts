import type { WorkoutDetail } from './workoutDetail';
export interface WorkoutWriteOperation {
  workoutId: string | null; expectedRevision: string | null; operationId: string;
  command: string; payload: Record<string, unknown>; outcome?: 'unknown' | 'rejected';
}
export interface WorkoutWriteReceipt {
  workout_id: string; operation_id: string; applied_revision?: string; deleted?: boolean;
  replayed: boolean; result: Record<string, unknown>; snapshot?: WorkoutDetail | null;
}
export interface WorkoutEditState {
  trainerId: string; workoutId: string | null; revision: string | null;
  baseline?: WorkoutDetail | null; pending?: WorkoutWriteOperation | null; conflict?: boolean; journalOnly?: boolean;
}
export type WorkoutTransport = (operation: WorkoutWriteOperation) => Promise<WorkoutWriteReceipt>;
export class WorkoutWriteError extends Error {
  public code: string;
  public status: number;
  constructor(message: string, code: string, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const ordered = (value: unknown): unknown => Array.isArray(value) ? value.map(ordered)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,ordered(v)])) : value;
export const writePayloadSignature = (value: unknown) => JSON.stringify(ordered(value));
export const workoutOperationKey = (trainerId: string, operationId: string) => `coachflowWorkoutOperation:v42:${trainerId}:${operationId}`;
// The full editor snapshot may be absent after a quota failure or crash. A
// journal is a durable *intent*, not a confirmed snapshot. Recover only one
// unambiguous operation for the exact existing workout; never select a new
// create or another trainer's intent by guessing.
export function readUnresolvedWorkoutOperations(storage: Pick<Storage,'getItem'> & Partial<Pick<Storage,'length'|'key'>>, trainerId: string, workoutId: string | null): WorkoutWriteOperation[] {
  const found: WorkoutWriteOperation[]=[];
  if(typeof storage.length!=='number'||typeof storage.key!=='function')return found;
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);if(!key?.startsWith('coachflowWorkoutOperation:v42:'+trainerId+':'))continue;
    try{
      const journal=JSON.parse(storage.getItem(key)??'null'),op=journal?.operation as WorkoutWriteOperation|undefined;
      if(journal?.version!==42||journal.trainerId!==trainerId||!op||op.workoutId!==workoutId||
        typeof op.operationId!=='string'||key!==workoutOperationKey(trainerId,op.operationId)||
        (workoutId===null?(op.command!=='plan'||op.expectedRevision!==null):(typeof op.expectedRevision!=='string'||!op.expectedRevision))||typeof op.command!=='string'||
        !op.payload||typeof op.payload!=='object'||Array.isArray(op.payload)||
        (op.outcome==='rejected'&&!journal.receipt))continue;
      found.push({...clone(op),outcome:'unknown'});
    }catch{/* malformed journal remains protected by updateSafety and is never executed */}
  }
  return found;
}


/** One mounted editor owns its acknowledged baseline. A background query cannot rebase it. */
export class WorkoutEditSession {
  private state: WorkoutEditState;
  private tail: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  private counter = 0;
  private storage?: Pick<Storage,'getItem'|'setItem'|'removeItem'>;
  private retained = true;
  private orphanedJournals: WorkoutWriteOperation[]=[];
  get journalOnlyRecovery() { return this.orphanedJournals.length>0; }
  get journalRecoveryCount() { return this.orphanedJournals.length; }
  get recoveryAvailable() { return this.retained; }
  retain: (state: WorkoutEditState) => boolean = () => true;
  constructor(trainerId: string, workoutId: string | null, restored?: WorkoutEditState | null,
    storage?: Pick<Storage,'getItem'|'setItem'|'removeItem'>) {
    this.storage = storage;
    this.storage ??= typeof localStorage !== 'undefined' ? localStorage : undefined;
    this.state = restored?.trainerId === trainerId && (!workoutId || restored.workoutId === workoutId)
      ? clone(restored) : { trainerId,workoutId,revision:null,baseline:null,pending:null,conflict:false };
    if((!this.state.pending||this.state.journalOnly)&&this.storage){
      this.orphanedJournals=readUnresolvedWorkoutOperations(this.storage as Storage,trainerId,workoutId);
      if(this.state.journalOnly&&this.state.pending&&!this.orphanedJournals.some(op=>op.operationId===this.state.pending?.operationId))
        this.orphanedJournals.push({...clone(this.state.pending),outcome:'unknown'});
      if(this.orphanedJournals.length===1&&workoutId!==null){
        this.state.pending=this.orphanedJournals[0];this.state.revision=this.state.pending.expectedRevision;this.state.journalOnly=true;
      }else if(this.orphanedJournals.length){
        // An orphan new-plan journal has no workout identity. Do not select it
        // on behalf of another new draft, but prevent creation of a duplicate.
        this.state.conflict=true;this.state.journalOnly=true;this.state.pending=null;
      }
    }
    if(this.state.pending&&!this.state.pending.outcome)this.state.pending.outcome='unknown';
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.counter;
  get baseline() { return this.state.baseline ?? null; }
  get revision() { return this.state.revision; }
  get workoutId() { return this.state.workoutId; }
  get trainerId() { return this.state.trainerId; }
  markConflict() { this.state.conflict=true; this.retain(this.serialize()); this.publish(); }
  get conflict() { return Boolean(this.state.conflict); }
  get pending() { return this.state.pending ?? null; }
  serialize = (): WorkoutEditState => clone(this.state);
  private publish() { this.counter++; this.listeners.forEach(fn=>fn()); }
  initialize(detail: WorkoutDetail, dirtyWithoutBaseline = false) {
    if (this.state.revision || this.state.pending || this.state.conflict) return;
    if (dirtyWithoutBaseline) { this.state.conflict = true; this.publish(); return; }
    if (detail.edit_revision) this.acceptServer(detail);
  }
  acceptServer(detail: WorkoutDetail) {
    if(this.orphanedJournals.length)throw new WorkoutWriteError('Сначала подтвердите найденную незавершённую операцию. Черновик сохранён.', 'CF_PENDING');
    if (detail.trainer_id !== this.state.trainerId || !detail.edit_revision) throw new WorkoutWriteError('Требуется серверный контракт M42. Черновик сохранён.', 'CF_M42_REQUIRED');
    if (!detail.id || (this.state.workoutId && detail.id !== this.state.workoutId)) throw new WorkoutWriteError('Ответ относится к другой тренировке. Черновик сохранён.', 'CF_IDENTITY');
    const reviewed=this.state.pending;
    this.state = { trainerId:this.state.trainerId,workoutId:detail.id,revision:detail.edit_revision,baseline:clone(detail),pending:null,conflict:false };
    // Only a known resolved/rejected request may be retired by explicit server review.
    if(reviewed?.outcome==='rejected')try{this.storage?.removeItem(workoutOperationKey(this.state.trainerId,reviewed.operationId));}catch{/* keep durable journal if storage cannot clear it */}
    this.publish();
  }
  private journal(operation: WorkoutWriteOperation, receipt?: WorkoutWriteReceipt) {
    if (!this.storage) { this.retained=false;throw new WorkoutWriteError('Хранилище черновика недоступно. Запрос не отправлен.', 'CF_STORAGE'); }
    try { this.storage.setItem(workoutOperationKey(this.state.trainerId,operation.operationId),JSON.stringify({version:42,trainerId:this.state.trainerId,operation,receipt:receipt?{workout_id:receipt.workout_id,operation_id:receipt.operation_id,applied_revision:receipt.applied_revision,deleted:receipt.deleted}:undefined})); }
    catch { this.retained=false;throw new WorkoutWriteError('Не удалось сохранить запрос на устройстве. Повторите после освобождения места.', 'CF_STORAGE'); }
  }
  execute(command: string, payload: Record<string,unknown>, transport: WorkoutTransport): Promise<WorkoutWriteReceipt> {
    // Freeze the user's intent before waiting for an earlier write.
    const frozen = clone(payload);
    const execution = this.tail.catch(()=>undefined).then(()=>this.perform(command,frozen,transport));
    this.tail = execution;
    return execution;
  }
  async drain() { await this.tail; }
  retryPending(transport: WorkoutTransport) {
    const pending = this.state.pending;
    if (!pending) return Promise.resolve(null);
    return this.execute(pending.command,pending.payload,transport);
  }
  private async perform(command: string,payload: Record<string,unknown>,transport: WorkoutTransport) {
    if(this.orphanedJournals.length>1||(this.orphanedJournals.length===1&&!this.state.pending))throw new WorkoutWriteError('Найдено несколько незавершённых запросов. Требуется отдельная сверка.', 'CF_PENDING');
    if (this.state.conflict) throw new WorkoutWriteError('Тренировка изменилась. Сверьте версии; ваши правки остаются в черновике.', 'PT409',409);
    if (this.state.workoutId && !this.state.revision) throw new WorkoutWriteError('Для сохранения требуется подтверждённая ревизия M42.', 'CF_M42_REQUIRED');
    let operation = this.state.pending;
    const same = operation?.command === command && writePayloadSignature(operation.payload) === writePayloadSignature(payload);
    if (operation && !same && operation.outcome !== 'rejected') throw new WorkoutWriteError('Исход предыдущего запроса неизвестен. Сначала проверьте именно этот запрос.', 'CF_PENDING');
    if (!operation || !same) operation = { workoutId:this.state.workoutId,expectedRevision:this.state.revision,operationId:crypto.randomUUID(),command,payload };
    this.state.pending = operation;
    try {
      this.journal(operation);
      if (!this.retain(this.serialize())) throw new WorkoutWriteError('Не удалось сохранить полный черновик. Запрос не отправлен.', 'CF_STORAGE');
      this.retained=true;
    } catch (error) { this.retained=false;if(operation.outcome!=='unknown')operation.outcome='rejected'; this.publish(); throw error; }
    this.publish();
    let receipt: WorkoutWriteReceipt;
    try { receipt = await transport(clone(operation)); }
    catch(error) {
      const failure=error as {code?:string;status?:number};
      // Only a definitive 4xx rejection is evidence of no commit. Gateway/5xx,
      // timeouts and throttling can mask the result of a committed transaction.
      const rejected=Boolean(failure.status && failure.status>=400 && failure.status<500 && failure.status!==408 && failure.status!==429);
      // A failed retry cannot prove that an earlier lost response never committed.
      // Keep its nonce until the server acknowledges the original operation.
      // M51 explicitly checks the committed-operation ledger before rejecting a
      // new legacy request. PT426 from that endpoint therefore resolves this
      // exact old intent as not committed; still require user review, never
      // generate a fresh nonce automatically.
      const legacyProtocolRefused=failure.code==='PT426'&&failure.status===426&&operation.payload.save_integrity_version!=='1';
      operation.outcome=legacyProtocolRefused?'rejected':operation.outcome==='unknown'?'unknown':rejected?'rejected':'unknown';
      if(failure.code==='PT409'||legacyProtocolRefused) this.state.conflict=true;
      if(legacyProtocolRefused){
        this.orphanedJournals=this.orphanedJournals.filter(op=>op.operationId!==operation.operationId);
        if(!this.orphanedJournals.length)this.state.journalOnly=false;
      }
      this.journal(operation);this.retain(this.serialize());this.publish();throw error;
    }
    // Plan/reschedule may explicitly merge with a reviewed target; no other
    // command may silently switch the workout. A new plan may allocate its ID.
    const canMove = operation.command==='plan'||operation.command==='reschedule';
    const target = canMove && typeof operation.payload.target_id==='string' ? operation.payload.target_id : null;
    const identityMatches = typeof receipt?.workout_id==='string' && !!receipt.workout_id &&
      ((operation.workoutId===null && operation.command==='plan') || receipt.workout_id===operation.workoutId || receipt.workout_id===target);
    const snapshotMatches = receipt?.deleted===true
      ? operation.command==='delete_workout' && receipt.workout_id===operation.workoutId && !receipt.snapshot
      : Boolean(receipt?.snapshot?.edit_revision && receipt.snapshot.id===receipt.workout_id && receipt.snapshot.trainer_id===this.state.trainerId &&
        typeof receipt.applied_revision==='string' && receipt.applied_revision &&
        (typeof operation.payload.client_id!=='string'||receipt.snapshot.client_id===operation.payload.client_id));
    if(receipt?.operation_id!==operation.operationId || !identityMatches || !snapshotMatches) {
      operation.outcome='unknown';this.journal(operation);this.retain(this.serialize());this.publish();
      throw new WorkoutWriteError('Ответ не подтверждает сохранение; проверьте исход запроса.', 'CF_PENDING');
    }
    // A replay can return a newer graph changed by another device. Never adopt it silently.
    if(!receipt.deleted && receipt.snapshot!.edit_revision!==receipt.applied_revision) {
      this.state.conflict=true;operation.outcome='rejected';
      this.orphanedJournals=this.orphanedJournals.filter(op=>op.operationId!==operation.operationId);if(!this.orphanedJournals.length)this.state.journalOnly=false;
      this.journal(operation,receipt);this.retain(this.serialize());this.publish();
      throw new WorkoutWriteError('Запрос сохранён, но затем тренировка изменена в другой сессии. Сверьте версии.', 'PT409',409);
    }
    try { this.journal(operation,receipt); }
    catch(error) {
      operation.outcome='unknown';this.retain(this.serialize());this.publish();throw error;
    }
    const wasJournalOnly=this.state.journalOnly;
    this.state.pending=null;this.state.journalOnly=false;
    if(receipt.snapshot) {
      this.state.workoutId=receipt.workout_id;this.state.revision=receipt.applied_revision!;this.state.baseline=clone(receipt.snapshot);
    }
    if (!this.retain(this.serialize())) {
      this.retained=false;operation.outcome='unknown';this.state.pending=operation;this.state.journalOnly=wasJournalOnly;this.publish();
      throw new WorkoutWriteError('Сервер ответил, но локальное подтверждение не сохранено. Проверьте исход запроса.', 'CF_STORAGE');
    }
    try { this.storage?.removeItem(workoutOperationKey(this.state.trainerId,operation.operationId)); } catch { /* confirmed journal may remain for recovery */ }
    this.orphanedJournals=this.orphanedJournals.filter(op=>op.operationId!==operation.operationId);
    this.publish();
    return receipt;
  }
}
