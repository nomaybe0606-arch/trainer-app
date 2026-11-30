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
  baseline?: WorkoutDetail | null; pending?: WorkoutWriteOperation | null; conflict?: boolean;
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

/** One mounted editor owns its acknowledged baseline. A background query cannot rebase it. */
export class WorkoutEditSession {
  private state: WorkoutEditState;
  private tail: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  private counter = 0;
  private storage?: Pick<Storage,'getItem'|'setItem'|'removeItem'>;
  private retained = true;
  get recoveryAvailable() { return this.retained; }
  retain: (state: WorkoutEditState) => boolean = () => true;
  constructor(trainerId: string, workoutId: string | null, restored?: WorkoutEditState | null,
    storage?: Pick<Storage,'getItem'|'setItem'|'removeItem'>) {
    this.storage = storage;
    this.storage ??= typeof localStorage !== 'undefined' ? localStorage : undefined;
    this.state = restored?.trainerId === trainerId && (!workoutId || restored.workoutId === workoutId)
      ? clone(restored) : { trainerId,workoutId,revision:null,baseline:null,pending:null,conflict:false };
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
    if (detail.trainer_id !== this.state.trainerId || !detail.edit_revision) throw new WorkoutWriteError('Требуется серверный контракт M42. Черновик сохранён.', 'CF_M42_REQUIRED');
    this.state = { trainerId:this.state.trainerId,workoutId:detail.id,revision:detail.edit_revision,baseline:clone(detail),pending:null,conflict:false };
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
      const rejected=Boolean(failure.status && failure.status>=400 && failure.status<500)
        || Boolean(failure.code && (/^[0-9A-Z]{5}$/.test(failure.code)||failure.code.startsWith('PGRST')));
      // A failed retry cannot prove that an earlier lost response never committed.
      // Keep its nonce until the server acknowledges the original operation.
      operation.outcome=operation.outcome==='unknown'?'unknown':rejected?'rejected':'unknown';
      if(failure.code==='PT409') this.state.conflict=true;
      this.journal(operation);this.retain(this.serialize());this.publish();throw error;
    }
    if(receipt.operation_id!==operation.operationId || (!receipt.deleted && (!receipt.snapshot?.edit_revision || receipt.snapshot.trainer_id!==this.state.trainerId))) {
      operation.outcome='unknown';this.journal(operation);this.retain(this.serialize());this.publish();
      throw new WorkoutWriteError('Ответ не подтверждает сохранение; проверьте исход запроса.', 'CF_PENDING');
    }
    // A replay can return a newer graph changed by another device. Never adopt it silently.
    if(!receipt.deleted && receipt.snapshot!.edit_revision!==receipt.applied_revision) {
      this.state.conflict=true;operation.outcome='rejected';this.journal(operation,receipt);this.retain(this.serialize());this.publish();
      throw new WorkoutWriteError('Запрос сохранён, но затем тренировка изменена в другой сессии. Сверьте версии.', 'PT409',409);
    }
    try { this.journal(operation,receipt); }
    catch(error) {
      operation.outcome='unknown';this.retain(this.serialize());this.publish();throw error;
    }
    this.state.pending=null;
    if(receipt.snapshot) {
      this.state.workoutId=receipt.workout_id;this.state.revision=receipt.applied_revision!;this.state.baseline=clone(receipt.snapshot);
    }
    if (!this.retain(this.serialize())) {
      this.retained=false;operation.outcome='unknown';this.state.pending=operation;this.publish();
      throw new WorkoutWriteError('Сервер ответил, но локальное подтверждение не сохранено. Проверьте исход запроса.', 'CF_STORAGE');
    }
    try { this.storage?.removeItem(workoutOperationKey(this.state.trainerId,operation.operationId)); } catch { /* confirmed journal may remain for recovery */ }
    this.publish();
    return receipt;
  }
}
