import { MotionNumber, MotionStatus } from './MotionFeedback';
import { ExerciseMediaRow, ExerciseMediaHeader } from './ExerciseMediaRow';
import { withWorkoutRequestTimeout } from '../lib/workoutRequestTimeout';
import WorkoutSummary from './WorkoutSummary';
import { setSummary, validResult, workoutProgress } from '../lib/activeWorkout';
import { previousAtPosition } from '../lib/exerciseHistoryComparison';
import { comparableHistorySet } from '../lib/exerciseHistoryComparison';
import Dumbbell from './CoachModeDumbbellIcon';
import {readWorkoutEditSnapshot} from '../lib/workoutService';
import {usePublishAiContext,useAiDomainUpdates} from '../lib/aiWorkspaceContext';
import {draftSlots} from '../lib/draftSlots';
import DraftArchiveButton from './DraftArchiveButton';
import WorkoutConflictNotice from './WorkoutConflictNotice';
import { mergeAcknowledgedWorkout, mergeOwnWorkoutReceipt } from '../lib/workoutConflicts';
import type { WorkoutDetail } from '../lib/workoutDetail';
import { WorkoutEditSession, readUnresolvedWorkoutOperations } from '../lib/workoutEditSession';
import { ArrowLeft, Check, Search, X, Plus, Trash2, GripVertical, PlusCircle, Pencil, ChevronDown, Eye, MessageSquare, ArrowRightLeft, Link2, Unlink2, Users, UserPlus } from 'lucide-react';
import { useState, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useAndroidBack } from '../lib/useAndroidBack';
import { supabase, ensureTrainerProfile, getTrainerId, captureTrainerIdentity, isTrainerIdentityCurrent } from '../lib/supabase';
import { PwaTrackedSaveQueue, pwaSaveSafety } from '../lib/pwaSaveSafety';
import {
  clientWorkoutsQueryKey,
  dashboardDayWorkoutsQueryKey,
  dashboardMonthWorkoutsQueryKey,
  scheduleSlotsQueryKey,
  useClient,
  useClients,
  useExercises,
  useFavoriteExercises,
} from '../lib/hooks';
import { EXERCISE_EQUIPMENT_OPTIONS, type Exercise as LibraryExercise, type ExerciseEquipment, type ExerciseSimilarityProfile, type ExerciseVariationType, type ExerciseVariationValue, type Screen } from '../lib/types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  beginWorkouts,
  changeWorkoutMeasurement,
  addWorkoutSet,
  addWorkoutExerciseToPlan,
  deleteWorkoutSet,
  deleteWorkoutExercise,
  reorderWorkoutExercises,
  replaceRemainingWorkoutExerciseSets,
  replaceWorkoutExercise,
  rescheduleWorkout,
  saveWorkoutPlan,
  saveWorkoutSnapshot,
  updateWorkoutExerciseNote,
  resolveWorkoutPending,
  updateWorkoutSetValue,
  type WorkoutSetMutableField,
  type ReplacementValue,
} from '../lib/workoutService';
import ExerciseVariationPicker from './ExerciseVariationPicker';
import ExerciseVariationHistory from './ExerciseVariationHistory';
import ZeroClearingNumberInput from './ZeroClearingNumberInput';
import WorkoutInputFlow from './WorkoutInputFlow';
import MeasurementHeading, { type MeasurementChoice } from './MeasurementHeading';
import { displayWeight, formatPerformance, measurementTypeOf, recommendedMeasurement, weightInKg, weightUnitLabel, weightUnitOf, type ExerciseMeasurement } from '../lib/exerciseMeasurements';
import { useKeyboardAwareSheetScroll, useVisualViewportStyle } from '../lib/useVisualViewportStyle';
import ExerciseComposition from './ExerciseComposition';
import ExerciseHistorySheet from './ExerciseHistorySheet';
import SwipeActionSurface from './SwipeActionSurface';
import HoldActionMenu from './HoldActionMenu';
import BottomSheet from './BottomSheet';
import WorkoutMetaEditor from './WorkoutMetaEditor';
import { calculateProgressPercentage, exerciseWeightLabel } from '../lib/progression';
import { inferExercisePattern } from '../lib/exerciseMetadata';
import { assessExerciseForLimitations } from '../lib/exerciseSafety';
import { searchExerciseCatalog } from '../lib/exerciseSearch';
import { useCatalogFilters, matchCatalogFilters, equipmentLabels } from '../lib/catalogFilters';
import { CatalogPickerFilters, CatalogRows } from './CatalogPickerFilters';
import CatalogPickerControls, { catalogPickerCompact } from './CatalogPickerControls';
import { orderExerciseCategories } from '../lib/exerciseCategoryOrder';
import { workoutLoadFailureMessage } from '../lib/workoutLoadRecovery';
import ExerciseReplacementModal from './ExerciseReplacementModal';
import CatalogLoadNotice from './CatalogLoadNotice';
import { partitionCompletedExerciseSets } from '../lib/exerciseReplacement';
import { hasPendingReplacement, setReplacementPending } from '../lib/replacementRecovery';
import PreviousWorkoutsStrip from './PreviousWorkoutsStrip';
import { loadLatestExercisePerformance, loadLatestExercisePerformances } from '../lib/exerciseHistoryService';
import SimilarExerciseField from './SimilarExerciseField';
import { buildExerciseSimilarityProfile } from '../lib/exerciseSimilarity';
import type { PreviousWorkoutPlan } from '../lib/previousWorkoutCopy';
import { copiedWorkoutExercisePlan, type WorkoutCopyMode } from '../lib/workoutCopy';
import {
  appendWorkoutSetState,
  updateWorkoutExerciseState,
  updateWorkoutSetState,
} from '../lib/workoutState';
import { loadWorkoutDetail, workoutDetailQueryKey, workoutDetailQueryOptions } from '../lib/workoutDetail';
import { dissolveExerciseGroup, dissolveSingletonGroups, moveLogicalBlock, normalizeExerciseGroupOrders } from '../lib/exerciseGroups';
import { useHoldActionMenu } from '../lib/useHoldActionMenu';
import {
  addParallelWorkoutParticipant,
  findParallelWorkoutGroup,
  groupedWorkoutIds,
  loadParallelWorkoutGroups,
  removeParallelWorkoutParticipant,
  saveParallelWorkoutGroups,
  updateParallelWorkoutParticipant,
  type ParallelWorkoutParticipant,
} from '../lib/parallelWorkoutGroup';

import { useTrialActivity } from '../lib/trialActivity';
import { archiveWorkoutRecovery, loadWorkoutRecovery, saveWorkoutRecovery } from '../lib/workoutRecovery';
import { workoutSnapshotMatchesServer, workoutSnapshotSignature } from '../lib/workoutSaveConfirmation';
import { WORKOUT_ACCESS_MESSAGE } from '../lib/trialModel';
import { isWorkoutAccessError } from '../lib/workoutAccessError';

interface Props { workoutId: string; clientId: string; returnTo?: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

interface ExerciseSet {
  id: string;
  set_number: number;
  weight: number | null;
  duration_seconds?: number | null;
  reps: number;
  rpe: number | null;
  variation_value: ExerciseVariationValue | null;
  completed: boolean;
  baseWeight?: number;
  baseReps?: number;
}

interface Exercise extends ExerciseMeasurement {
  id: string;
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  equipment: string;
  variationType: ExerciseVariationType;
  notes: string;
  sets: ExerciseSet[];
  historyState: 'loading' | 'found' | 'empty' | 'error';
  historyVariations?: ExerciseVariationValue[];
  lastPerformance?: import('../lib/exerciseHistoryModel').ClientExerciseHistoryItem;
  groupId?: string | null;
  groupSlotId?: string | null;
  groupOrder?: number | null;
  continuationIndex?: number;
  roundOffset?: number;
  restSeconds?: number;
}

interface PendingExerciseReplacement {
  workoutExerciseId: string;
  replacement: LibraryExercise;
}

interface ParallelWorkoutCandidate {
  id: string;
  client_id: string;
  name: string;
  status: string;
  scheduled_date: string | null;
  scheduled_time: string | null;
  client: { first_name: string; last_name: string } | null;
}

const isUpperBodyDumbbellExercise = (equipment: string, muscleGroup: string) =>
  equipment === 'Гантели' && !['Ноги', 'Ягодичные', 'Приводящие', 'Икры', 'Бицепс бедра', 'Квадрицепс'].includes(muscleGroup);

const READY_TEMPLATE_FALLBACKS: Record<string, { ids: string[]; names: string[] }> = {
  '11111111-1111-1111-1111-111111111101': {
    ids: ['22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222218', '22222222-2222-2222-2222-222222222209', '22222222-2222-2222-2222-222222222213'],
    names: ['Жим лёжа', 'Вертикальная тяга', 'Приседания со штангой', 'Сгибания ног'],
  },
  '11111111-1111-1111-1111-111111111102': {
    ids: ['22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222205', '22222222-2222-2222-2222-222222222207'],
    names: ['Жим лёжа', 'Жим гантелей сидя', 'Разгибания на блоке'],
  },
  '11111111-1111-1111-1111-111111111103': {
    ids: ['22222222-2222-2222-2222-222222222218', '22222222-2222-2222-2222-222222222219', '22222222-2222-2222-2222-222222222221'],
    names: ['Вертикальная тяга', 'Горизонтальная тяга', 'Сгибания рук со штангой'],
  },
  '11111111-1111-1111-1111-111111111104': {
    ids: ['22222222-2222-2222-2222-222222222209', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222215'],
    names: ['Приседания со штангой', 'Жим ногами', 'Подъёмы на носки'],
  },
  '11111111-1111-1111-1111-111111111105': {
    ids: ['22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222218', '22222222-2222-2222-2222-222222222205', '22222222-2222-2222-2222-222222222221'],
    names: ['Жим лёжа', 'Вертикальная тяга', 'Жим гантелей сидя', 'Сгибания рук со штангой'],
  },
  '11111111-1111-1111-1111-111111111106': {
    ids: ['22222222-2222-2222-2222-222222222209', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222213', '22222222-2222-2222-2222-222222222215'],
    names: ['Приседания со штангой', 'Жим ногами', 'Сгибания ног', 'Подъёмы на носки'],
  },
  '11111111-1111-1111-1111-111111111107': {
    ids: ['22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222218', '22222222-2222-2222-2222-222222222209'],
    names: ['Жим лёжа', 'Вертикальная тяга', 'Приседания со штангой'],
  },
  fullbody: {
    ids: ['22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222218', '22222222-2222-2222-2222-222222222209', '22222222-2222-2222-2222-222222222213'],
    names: ['Жим лёжа', 'Вертикальная тяга', 'Приседания со штангой', 'Сгибания ног'],
  },
  'split 1': {
    ids: ['22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222205', '22222222-2222-2222-2222-222222222207'],
    names: ['Жим лёжа', 'Жим гантелей сидя', 'Разгибания на блоке'],
  },
  'split 2': {
    ids: ['22222222-2222-2222-2222-222222222218', '22222222-2222-2222-2222-222222222219', '22222222-2222-2222-2222-222222222221'],
    names: ['Вертикальная тяга', 'Горизонтальная тяга', 'Сгибания рук со штангой'],
  },
  'split 3': {
    ids: ['22222222-2222-2222-2222-222222222209', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222215'],
    names: ['Приседания со штангой', 'Жим ногами', 'Подъёмы на носки'],
  },
  upper: {
    ids: ['22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222218', '22222222-2222-2222-2222-222222222205', '22222222-2222-2222-2222-222222222221'],
    names: ['Жим лёжа', 'Вертикальная тяга', 'Жим гантелей сидя', 'Сгибания рук со штангой'],
  },
  lower: {
    ids: ['22222222-2222-2222-2222-222222222209', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222213', '22222222-2222-2222-2222-222222222215'],
    names: ['Приседания со штангой', 'Жим ногами', 'Сгибания ног', 'Подъёмы на носки'],
  },
  'push pull legs': {
    ids: ['22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222218', '22222222-2222-2222-2222-222222222209'],
    names: ['Жим лёжа', 'Вертикальная тяга', 'Приседания со штангой'],
  },
};

const editorExercisesFromDetail = (workoutExercises: any[]): Exercise[] => {
  return workoutExercises.map(ex => ({
    id: ex.id,
    exerciseId: ex.exercise_id,
    exerciseName: ex.exercise?.name ?? 'Неизвестно',
    muscleGroup: ex.exercise?.muscle_group ?? '',
    equipment: ex.exercise?.equipment ?? 'Без оборудования',
    variationType: isUpperBodyDumbbellExercise(ex.exercise?.equipment ?? '', ex.exercise?.muscle_group ?? '') && ex.exercise?.variation_type === 'grip_width'
      ? 'none'
      : ex.exercise?.variation_type ?? 'none',
    notes: ex.notes ?? '',
    weightUnit: weightUnitOf(ex.weight_unit),
    measurementType: measurementTypeOf(ex.measurement_type),
    historyState: 'loading',
    historyVariations: [],
    groupId: ex.group_slot?.group_id ?? null,
    groupSlotId: ex.group_slot_id ?? null,
    groupOrder: ex.group_slot?.position ?? null,
    continuationIndex: ex.continuation_index ?? 0,
    roundOffset: ex.round_offset ?? 0,
    restSeconds: ex.rest_seconds ?? 90,
    sets: (ex.workout_exercise_sets ?? []).map((s: any) => ({
      id: s.id,
      set_number: s.set_number,
      weight: s.weight == null ? null : Number(s.weight),
      duration_seconds: s.duration_seconds ?? null,
      reps: s.reps || 0,
      rpe: s.rpe,
      variation_value: s.variation_value ?? null,
      completed: s.completed,
    })),
  }));
};

export default function ProgressionView({ workoutId, clientId, returnTo, onNavigate }: Props) {
  const trainerId = getTrainerId();
  const [activeClientId, setActiveClientId] = useState(clientId);
  const [accessMessage, setAccessMessage] = useState<string | null>(null);
  const [recoveryStored, setRecoveryStored] = useState(true);
  const recoveryRef = useRef(loadWorkoutRecovery<Exercise>(trainerId, workoutId));
  const [editSession] = useState(() => new WorkoutEditSession(trainerId,workoutId,recoveryRef.current?.editState));
  const editStateRevision = useSyncExternalStore(editSession.subscribe,editSession.getSnapshot);
  const finishingRef = useRef(false);
  const recoveryScopeRef = useRef('');
  const hydratedScopeRef = useRef('');
  const { clients: roster } = useClients(true);
  const startReceivedAtRef = useRef(performance.now());
  const startQuery = useQuery({
    queryKey: ['workout-start',trainerId,workoutId],
    queryFn: async () => {
      // Opening the result from client history is read-only.
      const {data,error} = await withWorkoutRequestTimeout(signal => supabase.from('workouts').select('status')
        .eq('trainer_id',trainerId).eq('id',workoutId).abortSignal(signal).maybeSingle());
      if (error) throw error;
      if (data?.status === 'completed') return { server_now:null, trial_ends_at:null, completion_deadlines:{} };
      return beginWorkouts([workoutId]);
    },
    enabled: Boolean(trainerId && workoutId), staleTime: Infinity, retry: false, refetchOnMount: 'always',
  });
  useEffect(() => {
    recoveryRef.current = loadWorkoutRecovery<Exercise>(trainerId,workoutId);
    setAccessMessage(null);
  }, [trainerId,workoutId]);
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const [scheduledDate, setScheduledDate] = useState<string | null>(null);
  const [scheduledTime, setScheduledTime] = useState<string | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedLogicalExerciseIds, setSelectedLogicalExerciseIds] = useState<Set<string>>(new Set());
  const exercisesRef = useRef<Exercise[]>([]);
  const exercisesRevisionRef = useRef(0);
  const saveScope = `${trainerId}:${workoutId}`;
  const [editingScope, setEditingScope] = useState('');
  // Only a detail read that matches this editor's acknowledged revision may supply facts.
  const [results, setResults] = useState<WorkoutDetail | null>(null);
  const completionMotion=useRef<string|null>(null);
  const nextAfterSummary = useRef<{workoutId:string; clientId:string; clientName:string} | null>(null);
  const locked = status === 'completed' && editingScope !== saveScope;
  const progress = workoutProgress(exercises);
  const inputKey = 'coachmode:entered:' + saveScope;
  const entered = useMemo(() => {
    try { return new Set<string>(JSON.parse(localStorage.getItem(inputKey) ?? '[]')); }
    catch { return new Set<string>(); }
  }, [inputKey]);
  const captureRetryGuard = () => {
    const identity = captureTrainerIdentity();
    return () => isTrainerIdentityCurrent(identity);
  };
  const setSaveQueueRef = useRef(new PwaTrackedSaveQueue(`${saveScope}:sets`, pwaSaveSafety, captureRetryGuard));
  const noteSaveQueueRef = useRef(new PwaTrackedSaveQueue(`${saveScope}:notes`, pwaSaveSafety, captureRetryGuard));
  const structuralSaveQueueRef = useRef(new PwaTrackedSaveQueue(`${saveScope}:structure`));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fullSaveInFlight = useRef(false);
  const leavingRef = useRef(false);
  const automaticRecoveryTried = useRef(false);
  const [autosaveStatus, setAutosaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [integrityUpgradeRequired,setIntegrityUpgradeRequired]=useState(false);
  const requiresIntegrityUpgrade=(error:unknown)=>['CF_INTEGRITY_REQUIRED','PT426'].includes(String((error as {code?:string})?.code));
  const reportSaveFailure=(error:unknown)=>{setAutosaveStatus('error');if(requiresIntegrityUpgrade(error))setIntegrityUpgradeRequired(true);};
  const saveScopeRef = useRef(0);
  const saveMountedRef = useRef(true);
  const saveMetadataRef = useRef({ clientId: activeClientId, name, status, scheduledDate, scheduledTime });
  saveMetadataRef.current = { clientId: activeClientId, name, status, scheduledDate, scheduledTime };
  editSession.retain = editState => saveWorkoutRecovery(trainerId,workoutId,{...saveMetadataRef.current,exercises:exercisesRef.current,dirty:true,editState});
  const confirmationRef = useRef(0);
  useEffect(() => { saveMountedRef.current = true; saveScopeRef.current += 1; return () => { saveMountedRef.current = false; saveScopeRef.current += 1; }; }, [trainerId, workoutId]);
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [showEditWorkout, setShowEditWorkout] = useState(false);
  const [editWorkoutName, setEditWorkoutName] = useState('');
  const [editWorkoutDate, setEditWorkoutDate] = useState('');
  const [editWorkoutTime, setEditWorkoutTime] = useState('');
  const [expandedExercise, setExpandedExercise] = useState<string | null>(null);
  const [historyExercise, setHistoryExercise] = useState<{ exerciseId: string; name: string; variationType: ExerciseVariationType } | null>(null);
  const [commentExerciseId, setCommentExerciseId] = useState<string | null>(null);
  const [showExercisePicker, setShowExercisePicker] = useState(false);
  const [replacementExerciseId, setReplacementExerciseId] = useState<string | null>(null);
  const [pendingReplacement, setPendingReplacement] = useState<PendingExerciseReplacement | null>(null);
  const [replacingExercise, setReplacingExercise] = useState(() => hasPendingReplacement(trainerId, workoutId));
  const [measurementBusy, setMeasurementBusy] = useState(false);
  const measurementLock = useRef(false);
  const replacementLockRef = useRef(hasPendingReplacement(trainerId, workoutId));
  const [replacementUncertain, setReplacementUncertain] = useState(() => hasPendingReplacement(trainerId, workoutId));
  const [showCreateExercise, setShowCreateExercise] = useState(false);
  const visualViewportStyle = useVisualViewportStyle(showExercisePicker || showCreateExercise);
  const createExerciseScroll = useKeyboardAwareSheetScroll(showCreateExercise);
  const [creatingExercise, setCreatingExercise] = useState(false);
  const [newExerciseName, setNewExerciseName] = useState('');
  const [newExerciseCategory, setNewExerciseCategory] = useState('');
  const [newExerciseEquipment, setNewExerciseEquipment] = useState<ExerciseEquipment>('Без оборудования');
  const [newExerciseVariationType, setNewExerciseVariationType] = useState<ExerciseVariationType>('none');
  const [newExerciseNotes, setNewExerciseNotes] = useState('');
  const [newExerciseSimilarId, setNewExerciseSimilarId] = useState<string | null>(null);
  const [newExerciseSimilarityProfile, setNewExerciseSimilarityProfile] = useState<ExerciseSimilarityProfile | null>(null);
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState('all');
  const catalogFilters = useCatalogFilters(getTrainerId());
  const [multiAdd, setMultiAdd] = useState(false);
  const pickerScrollPosition=useRef(0);
  const pickerScrollElement=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{if(showExercisePicker) pickerScrollElement.current?.scrollTo({top:pickerScrollPosition.current});},[showExercisePicker]);
  const { favoriteIds } = useFavoriteExercises();
  const [showHiddenExercises, setShowHiddenExercises] = useState(false);
  const [showGroupPicker, setShowGroupPicker] = useState(false);
  const [parallelGroups, setParallelGroups] = useState(() => loadParallelWorkoutGroups(trainerId));
  useEffect(() => {
    if (showExercisePicker) return;
    setShowHiddenExercises(false);
  }, [showExercisePicker]);
  const {
    exercises: libraryExercises,
    hiddenExercises,
    legacyExercises = [],
    loading: exerciseLibraryLoading,
    reload: reloadExercises,
    catalogState='ready', retryCatalog,
    showExercise,
  } = useExercises();
  useEffect(() => { startReceivedAtRef.current = performance.now(); }, [startQuery.data]);
  const workoutDetailQuery = useQuery({
    ...workoutDetailQueryOptions(trainerId,workoutId),
    enabled: startQuery.isSuccess, refetchOnWindowFocus: false,
    refetchOnMount: recoveryRef.current ? 'always' : true,
  });
  useTrialActivity(status !== 'completed' || saving || measurementBusy || autosaveStatus !== 'saved');
  useEffect(() => {
    if (loading || recoveryScopeRef.current !== workoutId) return;
    const recovery = {
      clientId: activeClientId, name, status, scheduledDate, scheduledTime,
      editState: editSession.serialize(), exercises, dirty: autosaveStatus !== 'saved',
    };
    recoveryRef.current = recovery.dirty ? recovery : null;
    setRecoveryStored(saveWorkoutRecovery(trainerId,workoutId,recovery));
  }, [trainerId,workoutId,activeClientId,name,status,scheduledDate,scheduledTime,exercises,autosaveStatus,saving,loading,editSession,editStateRevision]);
  useEffect(() => {
    const locked = roster.find(c => c.id === activeClientId)?.access_locked;
    const deadline = startQuery.data?.completion_deadlines?.[workoutId];
    if (!locked) { setAccessMessage(null); return; }
    if (!deadline || !startQuery.data?.server_now) return;
    const ms = Date.parse(deadline) - Date.parse(startQuery.data.server_now) - (performance.now() - startReceivedAtRef.current);
    const timer = window.setTimeout(() => setAccessMessage(WORKOUT_ACCESS_MESSAGE), Math.max(0,ms));
    return () => window.clearTimeout(timer);
  }, [roster,activeClientId,workoutId,startQuery.data]);
  const refetchWorkoutDetail = workoutDetailQuery.refetch;
  const activeParallelGroup = useMemo(
    () => findParallelWorkoutGroup(parallelGroups, workoutId),
    [parallelGroups, workoutId],
  );
  const standardExercises = useMemo(() => [...libraryExercises, ...hiddenExercises].filter(exercise => !exercise.is_custom), [libraryExercises, hiddenExercises]);
  const { menu: exerciseMenu, bindHoldActions: bindExerciseActions, closeMenu: closeExerciseMenu, chooseAction: chooseExerciseAction } = useHoldActionMenu();
  const { menu: groupMenu, bindHoldActions: bindGroupActions, closeMenu: closeGroupMenu, chooseAction: chooseGroupAction } = useHoldActionMenu();
  const { client } = useClient(activeClientId);
  usePublishAiContext(trainerId,{screen:'active',clientId:activeClientId,workoutId,date:scheduledDate??undefined,time:scheduledTime??undefined,editorDirty:autosaveStatus!=='saved'||saving});

  const groupCandidateDate = scheduledDate ?? (() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  })();
  const { data: groupCandidateRows = [], isLoading: groupCandidatesLoading, error: groupCandidatesError } = useQuery({
    queryKey: ['parallel-workout-candidates', trainerId, groupCandidateDate],
    enabled: showGroupPicker && Boolean(trainerId),
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workouts')
        .select('id, client_id, name, status, scheduled_date, scheduled_time, client:clients(first_name, last_name)')
        .eq('trainer_id', trainerId)
        .eq('scheduled_date', groupCandidateDate)
        .in('status', ['draft', 'scheduled'])
        .order('scheduled_time', { ascending: true });
      if (error) throw error;
      return (data as unknown as ParallelWorkoutCandidate[] | null) ?? [];
    },
  });
  const activeGroupWorkoutIds = useMemo(
    () => activeParallelGroup?.participants.map(participant => participant.workoutId).sort() ?? [],
    [activeParallelGroup],
  );
  const { data: liveGroupRows } = useQuery({
    queryKey: ['parallel-workout-members', trainerId, activeGroupWorkoutIds],
    enabled: activeGroupWorkoutIds.length >= 2,
    staleTime: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workouts')
        .select('id, client_id, name, status, scheduled_date, scheduled_time, client:clients(first_name, last_name)')
        .eq('trainer_id', trainerId)
        .in('id', activeGroupWorkoutIds);
      if (error) throw error;
      return (data as unknown as ParallelWorkoutCandidate[] | null) ?? [];
    },
  });
  const groupCandidates = useMemo(() => {
    const occupiedWorkoutIds = groupedWorkoutIds(parallelGroups);
    const participantClientIds = new Set(
      (activeParallelGroup?.participants ?? [{ clientId: activeClientId }]).map(participant => participant.clientId),
    );
    return groupCandidateRows.filter(candidate =>
      candidate.id !== workoutId
      && !occupiedWorkoutIds.has(candidate.id)
      && !participantClientIds.has(candidate.client_id)
    );
  }, [activeClientId, activeParallelGroup, groupCandidateRows, parallelGroups, workoutId]);

  const replacementWorkoutExercise = exercises.find(exercise => exercise.id === replacementExerciseId) ?? null;
  const replacementSource = replacementWorkoutExercise
    ? [...libraryExercises,...legacyExercises].find(exercise => exercise.id === replacementWorkoutExercise.exerciseId) ?? ({
        id: replacementWorkoutExercise.exerciseId,
        trainer_id: '',
        name: replacementWorkoutExercise.exerciseName,
        muscle_group: replacementWorkoutExercise.muscleGroup,
        category: replacementWorkoutExercise.muscleGroup,
        equipment: replacementWorkoutExercise.equipment as ExerciseEquipment,
        variation_type: replacementWorkoutExercise.variationType,
        pattern: inferExercisePattern(replacementWorkoutExercise.exerciseName, replacementWorkoutExercise.muscleGroup),
        goal: '',
        notes: replacementWorkoutExercise.notes,
        is_custom: false,
        created_at: '',
      } satisfies LibraryExercise)
    : null;
  const replacementCandidates = useMemo(() => {
    const usedIds = new Set(exercises.filter(exercise => exercise.id !== replacementExerciseId && !exercise.sets.some(set => set.completed)).map(exercise => exercise.exerciseId));
    return libraryExercises.filter(exercise => !usedIds.has(exercise.id));
  }, [exercises, libraryExercises, replacementExerciseId]);

  const queryClient = useQueryClient();
  const commitParallelGroups = (nextGroups: typeof parallelGroups) => {
    saveParallelWorkoutGroups(trainerId, nextGroups);
    setParallelGroups(nextGroups);
  };
  const currentParallelParticipant = useMemo<ParallelWorkoutParticipant>(() => ({
    workoutId,
    clientId: activeClientId,
    clientName: [client?.first_name, client?.last_name].filter(Boolean).join(' ').trim() || 'Клиент',
    workoutName: name || 'Тренировка',
    scheduledDate,
    scheduledTime,
  }), [activeClientId, client?.first_name, client?.last_name, name, scheduledDate, scheduledTime, workoutId]);

  useEffect(() => {
    if (!activeParallelGroup || !client || !workoutDetailQuery.data) return;
    const nextGroups = updateParallelWorkoutParticipant(parallelGroups, currentParallelParticipant);
    if (JSON.stringify(nextGroups) === JSON.stringify(parallelGroups)) return;
    commitParallelGroups(nextGroups);
  // The current participant is synchronized only when its loaded identity or workout metadata changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeParallelGroup?.id, client, currentParallelParticipant, workoutDetailQuery.data]);

  useEffect(() => {
    if (!activeParallelGroup || !liveGroupRows || finishingRef.current) return;
    const liveIds = new Set(liveGroupRows.filter(row => row.status !== 'completed').map(row => row.id));
    let nextGroups = parallelGroups;
    for (const participant of activeParallelGroup.participants) {
      if (!liveIds.has(participant.workoutId)) {
        nextGroups = removeParallelWorkoutParticipant(nextGroups, participant.workoutId);
      }
    }
    for (const row of liveGroupRows.filter(candidate => candidate.status !== 'completed')) {
      nextGroups = updateParallelWorkoutParticipant(nextGroups, {
        workoutId: row.id,
        clientId: row.client_id,
        clientName: [row.client?.first_name, row.client?.last_name].filter(Boolean).join(' ').trim() || activeParallelGroup.participants.find(p => p.workoutId === row.id)?.clientName || 'Клиент',
        workoutName: row.name,
        scheduledDate: row.scheduled_date,
        scheduledTime: row.scheduled_time?.substring(0, 5) ?? null,
      });
    }
    if (JSON.stringify(nextGroups) === JSON.stringify(parallelGroups)) return;
    commitParallelGroups(nextGroups);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeParallelGroup?.id, liveGroupRows]);

  useEffect(() => {
    if (status !== 'completed' || !activeParallelGroup || finishingRef.current) return;
    commitParallelGroups(removeParallelWorkoutParticipant(parallelGroups, workoutId));
  // Completion through the normal flow removes the tab immediately; this also cleans a session restored after an external completion.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeParallelGroup?.id, status, workoutId]);

  const backScreen = returnTo ?? 'client';
  const resultsConfirmed = () => locked && !loading && !loadError && results?.id === workoutId
    && results.trainer_id === trainerId && results.status === 'completed' && results.client_id === activeClientId
    && autosaveStatus === 'saved' && !saving && !editSession.pending && !hasPendingWorkoutSaves() && !editSession.conflict && !editSession.journalOnlyRecovery;
  const goBack = async () => {
    if (resultsConfirmed()) { exitResults(); return; }
    if (leavingRef.current || finishingRef.current || fullSaveInFlight.current) return;
    leavingRef.current = true;
    const scope = saveScopeRef.current;
    setSaving(true);
    try {
      await drainWorkoutSaveQueues();
      const confirmed = await markSavedIfIdle();
      if (!saveMountedRef.current || scope !== saveScopeRef.current) return;
      if (!confirmed) {
        setAutosaveStatus(hasPendingWorkoutSaves() ? 'saving' : 'error');
        return;
      }
      await invalidateWorkoutDetail();
      if (!saveMountedRef.current || scope !== saveScopeRef.current) return;
      onNavigate(backScreen, backScreen === 'client' ? { clientId: activeClientId } : undefined);
    } catch (error) {
      if (saveMountedRef.current && scope === saveScopeRef.current) {
        console.error('Save before leaving workout error:', error);
        setAutosaveStatus('error');
      }
    } finally {
      leavingRef.current = false;
      if (saveMountedRef.current && scope === saveScopeRef.current) setSaving(false);
    }
  };
  useAndroidBack(goBack);
  const invalidateWorkoutDetail = (id = workoutId) => queryClient.invalidateQueries({
    queryKey: workoutDetailQueryKey(trainerId, id),
    exact: true,
    refetchType: 'none',
  });
  const invalidateCurrentWorkoutQueries = async ({
    workoutIds = [workoutId],
    clientIds = [activeClientId],
    dates = [scheduledDate],
  }: {
    workoutIds?: string[];
    clientIds?: string[];
    dates?: Array<string | null>;
  } = {}) => {
    const invalidations: Promise<void>[] = [];
    for (const id of new Set(workoutIds.filter(Boolean))) {
      invalidations.push(invalidateWorkoutDetail(id));
    }
    for (const id of new Set(clientIds.filter(Boolean))) {
      invalidations.push(
        queryClient.invalidateQueries({ queryKey: clientWorkoutsQueryKey(trainerId, id), exact: true }),
        queryClient.invalidateQueries({ queryKey: scheduleSlotsQueryKey(trainerId, id), exact: true }),
      );
    }
    for (const date of new Set(dates.filter((value): value is string => Boolean(value)))) {
      invalidations.push(
        queryClient.invalidateQueries({ queryKey: dashboardDayWorkoutsQueryKey(trainerId, date), exact: true }),
        queryClient.invalidateQueries({ queryKey: dashboardMonthWorkoutsQueryKey(trainerId, date.slice(0, 7)), exact: true }),
      );
    }
    await Promise.all(invalidations);
  };

  const replaceExercisesState = (next: Exercise[], retain = false) => {
    if (retain && workoutSnapshotSignature({...saveMetadataRef.current,exercises:next}) !== workoutSnapshotSignature({...saveMetadataRef.current,exercises:exercisesRef.current})) {
      setRecoveryStored(saveWorkoutRecovery(trainerId,workoutId,{...saveMetadataRef.current,exercises:next,dirty:true,editState:editSession.serialize()}));
    }
    exercisesRef.current = next;
    exercisesRevisionRef.current += 1;
    setExercises(next);
  };

  const updateExercisesState = (update: (current: Exercise[]) => Exercise[]) => {
    replaceExercisesState(update(exercisesRef.current), true);
  };

  const hasPendingWorkoutSaves = () =>
    setSaveQueueRef.current.size > 0 ||
    noteSaveQueueRef.current.size > 0 ||
    structuralSaveQueueRef.current.size > 0;

  const currentSaveSnapshot = () => ({ ...saveMetadataRef.current, exercises: exercisesRef.current });
  const applyAcknowledgedExerciseGraph = (detail: WorkoutDetail | null | undefined, keepLocalValues = false) => {
    if (!detail || detail.id !== workoutId || detail.trainer_id !== trainerId || detail.status !== saveMetadataRef.current.status) throw new Error('Unconfirmed workout structure');
    const before = exercisesRef.current;
    const merged = keepLocalValues ? mergeOwnWorkoutReceipt(currentSaveSnapshot(),detail) : null;
    const rows = editorExercisesFromDetail(detail.workout_exercises).map(row => {
      const old = before.find(ex => ex.id===row.id && ex.exerciseId===row.exerciseId);
      const draft = merged?.exercises.find(ex=>ex.id===row.id && ex.exerciseId===row.exerciseId);
      return {...row,historyState:old?.historyState??row.historyState,historyVariations:old?.historyVariations??[],lastPerformance:old?.lastPerformance,
        notes:draft?.notes??row.notes,
        sets:row.sets.map(set=>{
          const kept=draft?.sets.find(value=>value.id===set.id),hint=old?.sets.find(value=>value.id===set.id);
          return {...set,...(kept?{weight:kept.weight,reps:kept.reps,duration_seconds:kept.duration_seconds,rpe:kept.rpe,variation_value:kept.variation_value as ExerciseVariationValue|null,completed:kept.completed}:{}),baseWeight:hint?.baseWeight,baseReps:hint?.baseReps};
        })};
    });
    replaceExercisesState(rows,true);
  };
  const membership = (rows:Exercise[]) => ({
    rowIds:rows.map(row=>row.id).sort(),
    expectedSetIds:rows.flatMap(row=>row.sets.map(set=>set.id)).sort(),
    expectedCompletedIds:rows.flatMap(row=>row.sets.filter(set=>set.completed).map(set=>set.id)).sort(),
  });
  const downloadRecoveryJournal = () => {
    let operations:ReturnType<typeof readUnresolvedWorkoutOperations>=[];try{operations=readUnresolvedWorkoutOperations(localStorage,trainerId,workoutId);}catch{/* export in-memory recovery */}
    const url=URL.createObjectURL(new Blob([JSON.stringify({workoutId,local:currentSaveSnapshot(),session:editSession.serialize(),operations},null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='CoachMode-восстановление.json';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const markSavedIfIdle = async () => {
    if (!saveMountedRef.current) return false;
    if (hasPendingWorkoutSaves()) { setAutosaveStatus('saving'); return false; }
    if (editSession.conflict || editSession.pending) {
      setAutosaveStatus(editSession.conflict || editSession.pending?.outcome ? 'error' : 'saving');
      return false;
    }
    const scope = saveScopeRef.current;
    const confirmation = ++confirmationRef.current;
    const signature = workoutSnapshotSignature(currentSaveSnapshot());
    const valueAcks = [setSaveQueueRef.current.captureSavedValues(), noteSaveQueueRef.current.captureSavedValues()];
    try {
      const confirmed = await loadWorkoutDetail(trainerId, workoutId);
      if (!saveMountedRef.current || scope !== saveScopeRef.current || confirmation !== confirmationRef.current || hasPendingWorkoutSaves()
        || signature !== workoutSnapshotSignature(currentSaveSnapshot())) return false;
      if (confirmed?.edit_revision && editSession.revision && confirmed.edit_revision !== editSession.revision) editSession.markConflict();
      if (editSession.conflict || !confirmed || !workoutSnapshotMatchesServer(currentSaveSnapshot(), confirmed)) {
        setAutosaveStatus('error');
        return false;
      }
      if (confirmed.status === 'completed') setResults(confirmed);
      valueAcks.forEach(ack => ack());
      // A successful read confirms every value, not merely the last operation.
      const snapshot = { ...currentSaveSnapshot(), editState:editSession.serialize(), dirty: false };
      setRecoveryStored(saveWorkoutRecovery(trainerId, workoutId, snapshot));
      recoveryRef.current = null;
      setAccessMessage(null);setIntegrityUpgradeRequired(false);
      setAutosaveStatus('saved');
      return true;
    } catch (error) {
      if (saveMountedRef.current && scope === saveScopeRef.current && confirmation === confirmationRef.current) {
        console.error('Confirm workout save error:', error);
        setAutosaveStatus('error');
      }
      return false;
    }
  };

  const adoptAcknowledged = async (detail: WorkoutDetail, merged: boolean | 'own' = false, base = editSession.baseline) => {
    if (!saveMountedRef.current || detail.trainer_id !== trainerId) throw new Error('Editor identity changed');
    const retained = {...currentSaveSnapshot(),dirty:true,editState:editSession.serialize()};
    if (!archiveWorkoutRecovery(trainerId,workoutId,retained)) throw new Error('Cannot archive draft');
    const next = merged === 'own' ? mergeOwnWorkoutReceipt(currentSaveSnapshot(),detail)
      : merged ? mergeAcknowledgedWorkout(base,currentSaveSnapshot(),detail) : null;
    if(detail.id!==workoutId) {
      if(!archiveWorkoutRecovery(trainerId,detail.id,retained))throw new Error('Cannot retain merged draft');
      if(!saveWorkoutRecovery(trainerId,detail.id,{clientId:detail.client_id,name:detail.name,status:detail.status,scheduledDate:detail.scheduled_date,scheduledTime:detail.scheduled_time,exercises:editorExercisesFromDetail(detail.workout_exercises),dirty:false,editState:editSession.serialize()}))throw new Error('Cannot retain destination');
      saveWorkoutRecovery(trainerId,workoutId,{...retained,dirty:false});
      onNavigate('progression',{workoutId:detail.id,clientId:detail.client_id});return;
    }
    if (detail.status === 'completed' && !next) setResults(detail);
    editSession.acceptServer(detail);
    saveMetadataRef.current={clientId:detail.client_id,name:detail.name,status:detail.status,scheduledDate:detail.scheduled_date,scheduledTime:detail.scheduled_time?.substring(0,5)??null};
    setName(detail.name);setStatus(detail.status);setActiveClientId(detail.client_id);setScheduledDate(detail.scheduled_date);setScheduledTime(detail.scheduled_time?.substring(0,5)??null);
    const rows=editorExercisesFromDetail(detail.workout_exercises).map(ex=>{
      const old=exercisesRef.current.find(e=>e.id===ex.id&&e.exerciseId===ex.exerciseId);
      const row={...ex,historyState:old?.historyState??ex.historyState,historyVariations:old?.historyVariations??[],lastPerformance:old?.lastPerformance};
      const draft=next?.exercises.find(e=>e.id===ex.id);return draft?{...row,notes:draft.notes,sets:ex.sets.map(set=>({...set,...draft.sets.find(x=>x.id===set.id),variation_value:(draft.sets.find(x=>x.id===set.id)?.variation_value??null) as ExerciseVariationValue|null}))}:row;
    });
    if (next) {
      const order = new Map(next.exercises.map((exercise, index) => [exercise.id, index]));
      rows.sort((left, right) => order.get(left.id)! - order.get(right.id)!);
    }
    replaceExercisesState(rows,true);setAutosaveStatus('error');
    const ack=pwaSaveSafety.captureReviewedSave(`${saveScope}:`);
    const confirmed = await markSavedIfIdle();
    if (confirmed) ack();
    return confirmed;
  };

  useAiDomainUpdates(trainerId,async()=>{if(autosaveStatus!=='saved'||saving||editSession.pending||editSession.conflict)return;const revision=editSession.revision,detail=await readWorkoutEditSnapshot(workoutId);if(detail.edit_revision===revision||editSession.revision!==revision)return;await adoptAcknowledged(detail);});

  const reviewSavedEmptyWorkout = async () => {
    if (hasPendingWorkoutSaves() || exercisesRef.current.length) return;
    const scope = saveScopeRef.current;
    const identity = captureTrainerIdentity();
    const retained = { ...currentSaveSnapshot(), editState:editSession.serialize(), dirty: true };
    const signature = workoutSnapshotSignature(retained);
    const reviewedAck = pwaSaveSafety.captureReviewedSave(`${saveScope}:`);
    try {
      const confirmed = await loadWorkoutDetail(trainerId, workoutId);
      if (!saveMountedRef.current || scope !== saveScopeRef.current || !isTrainerIdentityCurrent(identity)
        || hasPendingWorkoutSaves() || signature !== workoutSnapshotSignature(currentSaveSnapshot())) return;
      if (!confirmed || confirmed.client_id !== activeClientId || !confirmed.workout_exercises.length) {
        alert('На сервере пока нет сохранённых упражнений этой тренировки. Локальные данные не изменены.');
        return;
      }
      if (!window.confirm(`На устройстве пустой черновик, на сервере — ${confirmed.workout_exercises.length} упр. Загрузить сохранённую версию? Текущий локальный черновик останется в отдельной резервной копии на этом устройстве.`)) return;
      if (!archiveWorkoutRecovery(trainerId, workoutId, retained)) {
        alert('Не удалось сохранить отдельную копию черновика. Экран не изменён.');
        return;
      }
      editSession.acceptServer(confirmed);
      saveMetadataRef.current = { clientId: confirmed.client_id, name: confirmed.name, status: confirmed.status,
        scheduledDate: confirmed.scheduled_date, scheduledTime: confirmed.scheduled_time?.substring(0, 5) ?? null };
      setName(confirmed.name); setStatus(confirmed.status); setScheduledDate(confirmed.scheduled_date);
      setScheduledTime(confirmed.scheduled_time?.substring(0, 5) ?? null);
      replaceExercisesState(editorExercisesFromDetail(confirmed.workout_exercises));
      if (await markSavedIfIdle()) reviewedAck();
    } catch {
      setAutosaveStatus('error');
      alert('Не удалось проверить сохранённую версию. Черновик и серверные данные не изменены.');
    }
  };

  const muscleGroups = useMemo(() => orderExerciseCategories(
    [...libraryExercises, ...hiddenExercises].map(exercise => exercise.muscle_group),
  ), [libraryExercises, hiddenExercises]);

  const filteredExercises = useMemo(() => searchExerciseCatalog(
    libraryExercises.filter(exercise => (muscleFilter === 'all' || exercise.muscle_group === muscleFilter) && matchCatalogFilters(exercise, catalogFilters.equipment, catalogFilters.scope, favoriteIds, catalogFilters.recentIds)),
    exerciseSearch,
  ).map(result => result.exercise), [libraryExercises, exerciseSearch, muscleFilter, catalogFilters.equipment, catalogFilters.scope, catalogFilters.recentIds, favoriteIds]);
  const filteredHiddenExercises = useMemo(() => hiddenExercises.filter(exercise =>
    muscleFilter === 'all' || exercise.muscle_group === muscleFilter
  ), [hiddenExercises, muscleFilter]);
  const exerciseSafetyById = useMemo(() => new Map(
    [...libraryExercises, ...hiddenExercises].map(exercise => [
      exercise.id,
      assessExerciseForLimitations(exercise, client?.limitations ?? ''),
    ])
  ), [client?.limitations, hiddenExercises, libraryExercises]);

  const resetCreateExerciseForm = () => {
    setNewExerciseName('');
    setNewExerciseCategory('');
    setNewExerciseEquipment('Без оборудования');
    setNewExerciseVariationType('none');
    setNewExerciseNotes('');
    setNewExerciseSimilarId(null);
    setNewExerciseSimilarityProfile(null);
  };

  const openCreateExercise = () => {
    resetCreateExerciseForm();
    setShowExercisePicker(false);
    setExerciseSearch('');
    setMuscleFilter('all');
    setShowCreateExercise(true);
  };

  const closeCreateExercise = () => {
    setShowCreateExercise(false);
    resetCreateExerciseForm();
    setShowExercisePicker(true);
  };

  useEffect(() => {
    let cancelled = false;
    const showRetained = () => {
      const recovery=recoveryRef.current;
      if(!recovery)return false;
      saveMetadataRef.current={clientId:recovery.clientId,name:recovery.name,status:recovery.status,scheduledDate:recovery.scheduledDate,scheduledTime:recovery.scheduledTime};
      setName(recovery.name);setStatus(recovery.status);setActiveClientId(recovery.clientId);
      setScheduledDate(recovery.scheduledDate);setScheduledTime(recovery.scheduledTime);
      replaceExercisesState(recovery.exercises);recoveryScopeRef.current=workoutId;hydratedScopeRef.current=saveScope;
      setAutosaveStatus('error');setLoading(false);
      return true;
    };

    async function load() {
      // The mounted editor owns its values. Refreshes warm the query cache;
      // they must not rehydrate over newer edits or unmount the focused input.
      if (hydratedScopeRef.current === saveScope) return;
      setLoading(true);
      setLoadError(null);
      setAutosaveStatus(recoveryRef.current||editSession.pending||editSession.conflict||editSession.journalOnlyRecovery ? 'saving' : 'saved');
      if (!workoutId) {
        if (!cancelled) {
          setName('');
          setStatus('');
          setScheduledDate(null);
          setScheduledTime(null);
          replaceExercisesState([]);
          setLoadError('Не передан id тренировки.');
          setLoading(false);
        }
        return;
      }
      if (startQuery.error) {
        if(requiresIntegrityUpgrade(startQuery.error))setIntegrityUpgradeRequired(true);
        if (showRetained()) setAccessMessage(isWorkoutAccessError(startQuery.error) ? WORKOUT_ACCESS_MESSAGE : null);
        else { setLoadError(requiresIntegrityUpgrade(startQuery.error)?'Требуется обновить CoachMode и сервер для безопасной записи.':'Тренировка недоступна: проверьте подключение и серверные права.'); setAutosaveStatus(editSession.journalOnlyRecovery?'error':'saved'); setLoading(false); }
        return;
      }
      if (workoutDetailQuery.isFetching && !startQuery.error) return;
      if (!workoutDetailQuery.isSuccess) {
        if (workoutDetailQuery.error && !cancelled) {
          console.error('Load workout progression error:', workoutDetailQuery.error);
          if (showRetained()) setAccessMessage(isWorkoutAccessError(workoutDetailQuery.error)?WORKOUT_ACCESS_MESSAGE:null);
          else if (recoveryScopeRef.current === workoutId && exercisesRef.current.length > 0) {
            setAccessMessage(WORKOUT_ACCESS_MESSAGE); setAutosaveStatus('error');
          } else { setLoadError(workoutLoadFailureMessage(navigator.onLine)); if(editSession.journalOnlyRecovery)setAutosaveStatus('error'); }
          setLoading(false);
        }
        return;
      }
      if (workoutDetailQuery.data?.status !== 'completed' && workoutDetailQuery.data?.workout_exercises.length === 0 && exerciseLibraryLoading) return;

      try {
      const w = workoutDetailQuery.data;
      if (!w) {
        const recovery = recoveryRef.current;
        if (recovery) {
          setName(recovery.name); setStatus(recovery.status); setActiveClientId(recovery.clientId);
          setScheduledDate(recovery.scheduledDate); setScheduledTime(recovery.scheduledTime);
          replaceExercisesState(recovery.exercises); recoveryScopeRef.current = workoutId; hydratedScopeRef.current = saveScope;
          setAccessMessage(WORKOUT_ACCESS_MESSAGE); setAutosaveStatus('error'); setLoading(false); return;
        }
        if (recoveryScopeRef.current === workoutId && exercisesRef.current.length > 0) {
          setAccessMessage(WORKOUT_ACCESS_MESSAGE); setAutosaveStatus('error'); setLoading(false); return;
        }
        if (!cancelled) {
          setName('');
          setStatus('');
          setScheduledDate(null);
          setScheduledTime(null);
          replaceExercisesState([]);
          setLoadError('Тренировка не найдена.');
        }
        return;
      }

      editSession.initialize(w, Boolean(recoveryRef.current && !recoveryRef.current.editState && !workoutSnapshotMatchesServer(recoveryRef.current,w)));
      const workoutClientId = w.client_id ?? clientId;
      setActiveClientId(workoutClientId);
      setName(w.name);
      setStatus(w.status);
      setScheduledDate(w.scheduled_date);
      setScheduledTime(w.scheduled_time?.substring(0, 5) ?? null);

      let workoutExercises: any[] = w.workout_exercises;

      if (workoutExercises.length === 0 && w.status !== 'completed') {
        if (cancelled) return;
        const created = await materializeMissingExercises(w.template_id, w.name);
        workoutExercises = editSession.baseline?.workout_exercises ?? created;
        await queryClient.invalidateQueries({
          queryKey: workoutDetailQueryKey(trainerId, workoutId),
          exact: true,
          refetchType: 'none',
        });
      }

      const results = editorExercisesFromDetail(workoutExercises);
      if (!cancelled) {
        const recovery = recoveryRef.current;
        if (w.status === 'completed' && (!recovery || workoutSnapshotMatchesServer(recovery,w))) setResults(w);
        recoveryScopeRef.current = workoutId;
        hydratedScopeRef.current = saveScope;
        if (recovery) {
          setName(recovery.name); setStatus(recovery.status); setScheduledDate(recovery.scheduledDate); setScheduledTime(recovery.scheduledTime);
          if(!editSession.pending&&editSession.revision&&w.edit_revision&&editSession.revision!==w.edit_revision)editSession.markConflict();
          if (!editSession.pending && !editSession.conflict && workoutSnapshotMatchesServer(recovery, w)) {
            recoveryRef.current = null; replaceExercisesState(results); setAutosaveStatus('saved');
            setRecoveryStored(saveWorkoutRecovery(trainerId,workoutId,{ ...recovery, editState:editSession.serialize(), exercises: results, dirty: false }));
          } else {
            replaceExercisesState(recovery.exercises); setAutosaveStatus('error');
            const persistedIdentity = new Map(w.workout_exercises.flatMap(row => row.workout_exercise_sets.map(set => [set.id, row.exercise_id] as const)));
            if (recovery.exercises.some(exercise => exercise.sets.some(set => persistedIdentity.has(set.id) && persistedIdentity.get(set.id) !== exercise.exerciseId))) {
              replacementLockRef.current = true; setReplacingExercise(true); setReplacementUncertain(true);
              setReplacementPending(trainerId, workoutId, true);
            }
          }
        }
        else { replaceExercisesState(results); if(editSession.pending||editSession.conflict||editSession.journalOnlyRecovery)setAutosaveStatus('error'); }
        if (replacementLockRef.current && !editSession.journalOnlyRecovery) void reconcileReplacementSnapshot();
      }


      } catch (err) {
        console.error('Load workout progression error:', err);
        if (!cancelled) {
          if (recoveryScopeRef.current === workoutId && exercisesRef.current.length > 0) {
            setAccessMessage(WORKOUT_ACCESS_MESSAGE); setAutosaveStatus('error');
          } else setLoadError(workoutLoadFailureMessage(navigator.onLine));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutId, clientId, exerciseLibraryLoading, workoutDetailQuery.data, workoutDetailQuery.error, startQuery.error, workoutDetailQuery.isSuccess, workoutDetailQuery.isFetching]);

  // A detail refetch cannot cancel history or overwrite an editor identity.
  const historyTargetsKey = exercises.map(exercise => `${exercise.id}:${exercise.exerciseId}`).sort().join(',');
  useEffect(() => {
    if (locked || !activeClientId || !historyTargetsKey || hydratedScopeRef.current !== saveScope) return;
    let cancelled = false;
    const targets = [...new Set(exercisesRef.current.map(exercise => exercise.exerciseId))].map(id => ({ id, name: '' }));
    void loadLatestExercisePerformances({ clientId: activeClientId, targets, excludeWorkoutId: workoutId })
      .then(historyByExercise => {
        if (cancelled) return;
        updateExercisesState(current => current.map(exercise => {
          if (!Object.prototype.hasOwnProperty.call(historyByExercise, exercise.exerciseId)) return exercise;
          const item = historyByExercise[exercise.exerciseId];
          return { ...exercise, historyState: item ? 'found' as const : 'empty' as const, historyVariations: item?.variations ?? [], lastPerformance: item,
            sets: exercise.sets.map(set => ({ ...set, baseWeight: item?.lastWeight || undefined, baseReps: item?.lastReps || undefined })) };
        }));
      }).catch(error => {
        if (cancelled) return;
        console.error('Load active workout exercise history error:', error);
        const ids = new Set(targets.map(target => target.id));
        updateExercisesState(current => current.map(exercise => ids.has(exercise.exerciseId)
          ? { ...exercise, historyState: 'error' as const } : exercise));
      });
    return () => { cancelled = true; };
  // Canonical identities determine the request, never mutable set values.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainerId, workoutId, activeClientId, historyTargetsKey, saveScope, locked]);

  useEffect(() => {
    if (!loadError || !workoutDetailQuery.error) return;
    const retryWhenOnline = () => {
      setLoading(true);
      setLoadError(null);
      void refetchWorkoutDetail();
    };
    window.addEventListener('online', retryWhenOnline);
    return () => window.removeEventListener('online', retryWhenOnline);
  }, [loadError, workoutDetailQuery.error, refetchWorkoutDetail]);

  const materializeMissingExercises = async (templateId: string | null, workoutName: string) => {
    if (templateId) {
      const { data: templateExercises, error: templateError } = await supabase
        .from('workout_template_exercises')
        .select('*, exercise:exercise_library(name, muscle_group, equipment, variation_type)')
        .eq('template_id', templateId)
        .order('order_index');

      if (templateError) {
        console.warn('Load template exercises error, using fallback if possible:', templateError);
      }

      if (!templateError && templateExercises?.length) {
        const created: any[] = [];
        for (const [index, templateExercise] of (templateExercises as any[]).entries()) {
          const row = await addWorkoutExerciseToPlan(workoutId, templateExercise.exercise_id, index, {
            sets: Number(templateExercise.target_sets) || 0,
            reps: Number(templateExercise.target_reps) || 0,
            rpe: templateExercise.target_rpe ?? null,
            rest: Number(templateExercise.rest_seconds) || 0,
            weight: templateExercise.target_weight ?? null,
            weightUnit:weightUnitOf(templateExercise.weight_unit),measurementType:measurementTypeOf(templateExercise.measurement_type),durationSeconds:templateExercise.target_duration_seconds??null,
          }, editSession);
          if (row) {
            created.push({
              ...row,
              id: row.id,
              exercise_id: templateExercise.exercise_id,
              prescribed_reps: Number(templateExercise.target_reps) || 0,
              exercise: templateExercise.exercise,
              workout_exercise_sets: row.sets,
            });
          }
        }
        return created;
      }
    }

    const fallback = READY_TEMPLATE_FALLBACKS[templateId ?? ''] ?? READY_TEMPLATE_FALLBACKS[workoutName.toLowerCase()];
    if (!fallback) return [];

    const fallbackExercises = fallback.ids
      .map((id, index) => (
        libraryExercises.find(exercise => exercise.id === id) ??
        libraryExercises.find(exercise => exercise.name.toLowerCase() === fallback.names[index]?.toLowerCase()) ??
        ({
          id,
          name: fallback.names[index] ?? 'Unknown',
          muscle_group: '',
        } as LibraryExercise)
      ));

    const created: any[] = [];
    for (const [index, exercise] of fallbackExercises.entries()) {
      const row = await addWorkoutExerciseToPlan(workoutId, exercise.id, index, {
        sets: 0,
        reps: 0,
        rpe: null,
        rest: 0,
      }, editSession);
      if (row) {
        created.push({
            id: row.id,
            exercise_id: exercise.id,
            prescribed_reps: 0,
            exercise: { name: exercise.name, muscle_group: exercise.muscle_group, equipment: exercise.equipment, variation_type: exercise.variation_type },
            workout_exercise_sets: row.sets,
        });
      }
    }
    return created;
  };

  const updateSet = (exerciseId: string, setId: string, field: WorkoutSetMutableField, value: number | boolean | ExerciseVariationValue | null) => {
    if (replacementLockRef.current || finishingRef.current || measurementLock.current) return Promise.resolve();
    const ex = exercisesRef.current.find(row => row.id === exerciseId);
    const target = ex?.sets.find(row => row.id === setId);
    if (!ex || !target || locked) return Promise.resolve();
    if (field === 'completed' && value && !validResult(ex, target)) return Promise.resolve();
    if (field !== 'completed') {
      entered.add(ex.exerciseId + ':' + setId);
      try { localStorage.setItem(inputKey, JSON.stringify([...entered])); } catch { /* Session only */ }
    }
    updateExercisesState(current => updateWorkoutSetState(
      current,
      exerciseId,
      setId,
      set => ({ ...set, [field]: value }),
    ));
    setAutosaveStatus('saving');
    const queueKey = `${setId}:${field}`;
    const currentSave = setSaveQueueRef.current.enqueue(
      queueKey,
      () => updateWorkoutSetValue(setId, field, value, editSession),
    );

    return currentSave
      .then(() => {
        markSavedIfIdle();
      })
      .catch(err => {
        console.error('Autosave set error:', err);
        reportSaveFailure(err);
        if (isWorkoutAccessError(err)) setAccessMessage(WORKOUT_ACCESS_MESSAGE);
      });
  };

  const changeMeasurement = async (exerciseId: string, choice: MeasurementChoice, clearSecond: boolean) => {
    if (measurementLock.current || replacementLockRef.current || finishingRef.current) return;
    measurementLock.current = true; setMeasurementBusy(true); setAutosaveStatus('saving');
    const scope = saveScopeRef.current, identity = captureTrainerIdentity();
    try {
      await drainWorkoutSaveQueues();
      await structuralSaveQueueRef.current.enqueue('workout-structure', async () => { await changeWorkoutMeasurement(exerciseId, choice.weightUnit, choice.measurementType, clearSecond, editSession); });
      if (!saveMountedRef.current || saveScopeRef.current !== scope || !isTrainerIdentityCurrent(identity)) return;
      const confirmed = editSession.baseline?.workout_exercises.find(row => row.id === exerciseId);
      if (!confirmed) throw Error('Изменение не подтверждено сервером. Черновик сохранён.');
      const row = editorExercisesFromDetail([confirmed])[0];
      updateExercisesState(current => current.map(ex => ex.id === exerciseId ? { ...ex, ...row, historyState: ex.historyState, historyVariations: ex.historyVariations, lastPerformance: ex.lastPerformance,
        sets: row.sets.map(set => ({ ...ex.sets.find(old => old.id === set.id), ...set })) } : ex));
      await markRelatedWorkoutQueriesStale();
      await markSavedIfIdle();
    } catch (error) { setAutosaveStatus('error'); throw error; }
    finally { measurementLock.current = false; setMeasurementBusy(false); }
  };

  const updateExerciseNote = (exerciseId: string, notes: string) => {
    if (replacementLockRef.current || finishingRef.current || measurementLock.current) return;
    noteSaveQueueRef.current.markDirty(exerciseId, () => persistExerciseNote(exerciseId, notes));
    setAutosaveStatus('saving');
    updateExercisesState(current => updateWorkoutExerciseState(
      current,
      exerciseId,
      exercise => ({ ...exercise, notes }),
    ));
  };

  const persistExerciseNote = async (exerciseId: string, notes: string) => {
    await updateWorkoutExerciseNote(exerciseId, notes, editSession);
  };

  const saveExerciseNote = (exerciseId: string, notes: string) => {
    setAutosaveStatus('saving');
    return noteSaveQueueRef.current.enqueue(exerciseId, () => persistExerciseNote(exerciseId, notes)).then(() => {
      markSavedIfIdle();
      void invalidateWorkoutDetail();
    }).catch(error => {
      console.error('Save exercise comment error:', error);
      reportSaveFailure(error);
      if (isWorkoutAccessError(error)) setAccessMessage(WORKOUT_ACCESS_MESSAGE);
    });
  };

  const toggleComplete = async (exerciseId: string, setId: string, completed: boolean) => {
    await updateSet(exerciseId, setId, 'completed', completed);
  };

  const removeSetFromExercise = async (exerciseId: string, setId: string) => {
    if (replacementLockRef.current || finishingRef.current || editSession.conflict || editSession.pending?.outcome) return;
    const selected=exercisesRef.current.find(row=>row.id===exerciseId),target=selected?.sets.find(set=>set.id===setId);
    if(!selected||!target)return;
    const reviewed=membership([selected]), historical=status==='completed'||target.completed;
    if(historical && !window.confirm('Удалить подход '+target.set_number+' из «'+selected.exerciseName+'»? '+(target.completed?'Будет удалён выполненный результат. ':'Подход будет удалён из истории. ')+(status==='completed'?'Тренировка останется завершённой. ':'')+'Это действие нельзя отменить.'))return;
    setAutosaveStatus('saving');
    try {
      await structuralSaveQueueRef.current.enqueue('workout-structure', async () => {
        await setSaveQueueRef.current.drain();await noteSaveQueueRef.current.drain();
        const current=exercisesRef.current.find(ex=>ex.id===exerciseId);
        if (!current || JSON.stringify(membership([current]))!==JSON.stringify(reviewed)) throw new Error('Подходы изменились. Подтвердите удаление заново.');
        if (historical && !archiveWorkoutRecovery(trainerId,workoutId,{...currentSaveSnapshot(),dirty:true,editState:editSession.serialize()})) throw new Error('Не удалось сохранить отдельную локальную копию до удаления.');
        const receipt=await deleteWorkoutSet(setId,exerciseId,current.sets.filter(set=>set.id!==setId).map(set=>set.id),editSession,target.completed?reviewed:undefined);
        applyAcknowledgedExerciseGraph(receipt.snapshot,true);
      });
      markSavedIfIdle();
      await invalidateWorkoutDetail();
    } catch (error) {
      console.error('Delete set error:', error);
      reportSaveFailure(error);
    }
  };

  const addSetToExercise = async (exerciseId: string) => {
    if (replacementLockRef.current || finishingRef.current) return;
    setAutosaveStatus('saving');
    try {
      await structuralSaveQueueRef.current.enqueue('workout-structure', async () => {
        const current = exercisesRef.current.find(exercise => exercise.id === exerciseId);
        if (!current) return;
        const newSetNumber = (current.sets[current.sets.length - 1]?.set_number || 0) + 1;
        const newSet = await addWorkoutSet(exerciseId, newSetNumber, current.sets.length + 1, editSession);
        if (!newSet) throw new Error('Workout set was not created');
        const createdSet: ExerciseSet = {
          id: newSet.id,
          set_number: newSetNumber,
          weight: 0,
          reps: 0,
          rpe: null,
          variation_value: null,
          completed: false,
        };
        updateExercisesState(exercises => appendWorkoutSetState(exercises, exerciseId, createdSet));
      });
      markSavedIfIdle();
      await invalidateWorkoutDetail();
    } catch (error) {
      console.error('Add set error:', error);
      reportSaveFailure(error);
    }
  };

  const moveExercise = (exerciseId: string, dir: 'up' | 'down') => {
    if (replacementLockRef.current || finishingRef.current) return;
    updateExercisesState(currentExercises => {
      const currentIndex = currentExercises.findIndex(exercise => exercise.id === exerciseId);
      if (currentIndex < 0) return currentExercises;
      return moveLogicalBlock(currentExercises, currentIndex, dir);
    });
  };

  const logicalExerciseId = (exercise: Exercise) => exercise.groupSlotId ?? exercise.id;
  const progressForSet = (exercise: Exercise, set: ExerciseSet) => {
    const previous = comparableHistorySet({ ...set, weightUnit: exercise.weightUnit, measurementType: exercise.measurementType }, exercise.lastPerformance);
    if (!previous || Number(set.weight) <= 0 || !previous.weight || previous.weight <= 0) return null;
    return calculateProgressPercentage(Number(set.weight), set.reps || set.duration_seconds || 0, previous.weight,
      previous.reps || previous.durationSeconds || 0, exercise.equipment);
  };

  const saveAggregateSnapshot = (snapshot: Exercise[], nextName = name) => saveWorkoutPlan({
    workoutId,
    editSession,
    templateId: workoutDetailQuery.data?.template_id ?? null,
    clientId: activeClientId,
    name: nextName,
    scheduledDate,
    scheduledTime,
    entries: snapshot.map(exercise => ({
      workoutExerciseId: exercise.id,
      exercise: { id: exercise.exerciseId },
      sets: exercise.sets.length,
      reps: exercise.sets[0]?.reps ?? 0,
      rpe: exercise.sets[0]?.rpe ?? null,
      rest: exercise.restSeconds ?? 90,
      weight: exercise.sets[0]?.weight ?? null,
      weightUnit: exercise.weightUnit, measurementType: exercise.measurementType, durationSeconds: exercise.sets[0]?.duration_seconds ?? null,
      groupId: exercise.groupId ?? null,
      groupSlotId: exercise.groupSlotId ?? null,
      groupOrder: exercise.groupOrder ?? null,
      continuationIndex: exercise.continuationIndex ?? 0,
      roundOffset: exercise.roundOffset ?? 0,
    })),
  });

  const markRelatedWorkoutQueriesStale = async () => {
    const invalidations = [
      queryClient.invalidateQueries({ queryKey: clientWorkoutsQueryKey(trainerId, activeClientId), exact: true, refetchType: 'none' }),
      queryClient.invalidateQueries({ queryKey: scheduleSlotsQueryKey(trainerId, activeClientId), exact: true, refetchType: 'none' }),
    ];
    if (scheduledDate) {
      invalidations.push(
        queryClient.invalidateQueries({ queryKey: dashboardDayWorkoutsQueryKey(trainerId, scheduledDate), exact: true, refetchType: 'none' }),
        queryClient.invalidateQueries({ queryKey: dashboardMonthWorkoutsQueryKey(trainerId, scheduledDate.slice(0, 7)), exact: true, refetchType: 'none' }),
      );
    }
    await Promise.all(invalidations);
  };

  const persistExerciseGroups = async (buildNext: (current: Exercise[]) => Exercise[]) => {
    if (status==='completed' || replacementLockRef.current || finishingRef.current || editSession.conflict || editSession.pending?.outcome) return;
    setAutosaveStatus('saving');
    try {
      await structuralSaveQueueRef.current.enqueue('workout-structure', async () => {
        await setSaveQueueRef.current.drain();
        await noteSaveQueueRef.current.drain();
        const nextExercises = buildNext(exercisesRef.current);
        await saveAggregateSnapshot(nextExercises);
        replaceExercisesState(nextExercises);
      });
      setSelectedLogicalExerciseIds(new Set());
      markSavedIfIdle();
      await invalidateWorkoutDetail();
      await markRelatedWorkoutQueriesStale();
    } catch (error) {
      console.error('Save active workout exercise groups error:', error);
      reportSaveFailure(error);
    }
  };

  const combineSelectedExercises = () => {
    if (selectedLogicalExerciseIds.size < 2) return;
    const selected = new Set(selectedLogicalExerciseIds);
    void persistExerciseGroups(current => {
      const slots: Exercise[][] = [];
      const seen = new Set<string>();
      current.forEach(exercise => {
        const key = logicalExerciseId(exercise);
        if (!selected.has(key) || seen.has(key)) return;
        seen.add(key);
        slots.push(current.filter(candidate => logicalExerciseId(candidate) === key));
      });
      if (slots.length < 2) return current;
      const groupId = crypto.randomUUID();
      const selectedRows = new Set(slots.flat().map(exercise => exercise.id));
      const firstIndex = current.findIndex(exercise => selectedRows.has(exercise.id));
      const grouped = slots.flatMap((segments, groupOrder) => {
        const groupSlotId = crypto.randomUUID();
        return [...segments]
          .sort((a, b) => (a.continuationIndex ?? 0) - (b.continuationIndex ?? 0))
          .map(segment => ({ ...segment, groupId, groupSlotId, groupOrder }));
      });
      const next = normalizeExerciseGroupOrders(dissolveSingletonGroups(current.filter(exercise => !selectedRows.has(exercise.id))));
      next.splice(firstIndex, 0, ...grouped);
      return next;
    });
  };

  const dissolveActiveExerciseGroup = (groupId: string) => {
    void persistExerciseGroups(current => dissolveExerciseGroup(current, groupId));
  };

  const saveExerciseOrder = async () => {
    setAutosaveStatus('saving');
    try {
      await structuralSaveQueueRef.current.enqueue('workout-structure', () =>
        reorderWorkoutExercises(exercisesRef.current.map(exercise => exercise.id), editSession)
      );
      markSavedIfIdle();
      await invalidateWorkoutDetail();
    } catch (err) {
      console.error('Reorder exercise error:', err);
      reportSaveFailure(err);
    }
  };

  const removeExercise = async (exerciseId: string) => {
    if (replacementLockRef.current || finishingRef.current || editSession.conflict || editSession.pending?.outcome) return false;
    const selected=exercisesRef.current.find(row=>row.id===exerciseId);
    if(!selected)return false;
    const reviewed=membership(exercisesRef.current.filter(row=>logicalExerciseId(row)===logicalExerciseId(selected)));
    const historical=status==='completed'||reviewed.expectedCompletedIds.length>0;
    if(historical && !window.confirm('Удалить «'+selected.exerciseName+'»'+(reviewed.rowIds.length>1?' и все связанные части ('+reviewed.rowIds.length+')':'')+'? Будет удалено подходов: '+reviewed.expectedSetIds.length+', выполненных результатов: '+reviewed.expectedCompletedIds.length+'. '+(status==='completed'?'Тренировка останется завершённой. ':'')+'Это действие нельзя отменить.'))return false;
    setAutosaveStatus('saving');
    try {
      await structuralSaveQueueRef.current.enqueue('workout-structure', async () => {
        await setSaveQueueRef.current.drain();await noteSaveQueueRef.current.drain();
        const current=exercisesRef.current.find(row=>row.id===exerciseId);
        if(!current || JSON.stringify(membership(exercisesRef.current.filter(row=>logicalExerciseId(row)===logicalExerciseId(current))))!==JSON.stringify(reviewed))throw new Error('Упражнение или подходы изменились. Подтвердите удаление заново.');
        if(historical&&!archiveWorkoutRecovery(trainerId,workoutId,{...currentSaveSnapshot(),dirty:true,editState:editSession.serialize()}))throw new Error('Не удалось сохранить отдельную локальную копию до удаления.');
        const receipt=await deleteWorkoutExercise(exerciseId,reviewed.rowIds,editSession,reviewed.expectedCompletedIds.length?reviewed:undefined);
        applyAcknowledgedExerciseGraph(receipt.snapshot,true);
      });
      markSavedIfIdle();
      await invalidateWorkoutDetail();
      await markRelatedWorkoutQueriesStale();
      return true;
    } catch (error) {
      console.error('Delete exercise error:', error);
      reportSaveFailure(error);
      return false;
    }
  };

  const normalizedVariationType = (exercise: LibraryExercise): ExerciseVariationType =>
    isUpperBodyDumbbellExercise(exercise.equipment, exercise.muscle_group) && exercise.variation_type === 'grip_width' ? 'none' : exercise.variation_type ?? 'none';

  const loadReplacementLatestPerformance = async (exercise: LibraryExercise) => {
    try {
      const item = await loadLatestExercisePerformance({
        clientId: activeClientId,
        exerciseId: exercise.id,
        excludeWorkoutId: workoutId,
      });
      return { item, state: item ? 'found' as const : 'empty' as const };
    } catch (error) {
      console.error('Load latest exercise performance error:', error);
      return { item: undefined, state: 'error' as const };
    }
  };

  const reconcileReplacementSnapshot = async (explicit = false) => {
    if(editSession.journalOnlyRecovery && (!explicit || editSession.journalRecoveryCount!==1))return false;
    if(editSession.pending?.outcome==='rejected'&&!explicit)return false;
    const journalOnly=editSession.journalOnlyRecovery;
    const scope = saveScopeRef.current;
    const acknowledge = pwaSaveSafety.captureReviewedSave(`${saveScope}:`);
    try {
      if(editSession.pending && !editSession.conflict)await resolveWorkoutPending(editSession);
      const detail = await loadWorkoutDetail(trainerId, workoutId);
      if(editSession.conflict || (detail?.edit_revision && detail.edit_revision!==editSession.revision))return false;
      if (!saveMountedRef.current || scope !== saveScopeRef.current || !detail || detail.client_id !== activeClientId) return false;
      if(journalOnly){
        const confirmed=await adoptAcknowledged(detail);
        if(confirmed){setReplacementPending(trainerId,workoutId,false);replacementLockRef.current=false;setReplacementUncertain(false);setReplacingExercise(false);}
        return confirmed;
      }
      const previous = exercisesRef.current;
      const bySet = new Map(previous.flatMap(exercise => exercise.sets.map(set => [set.id, { exercise, set }] as const)));
      const persistedIds = new Set(detail.workout_exercises.flatMap(exercise => exercise.workout_exercise_sets.map(set => set.id)));
      // Do not discard any retained draft if unrelated structure changed remotely.
      if ([...bySet.keys()].some(id => !persistedIds.has(id)) || detail.workout_exercises.some(exercise => !exercise.exercise)) return false;
      const next: Exercise[] = detail.workout_exercises.map(row => {
        const metadata = row.exercise!;
        const original = previous.find(exercise => exercise.id === row.id) ?? bySet.get(row.workout_exercise_sets[0]?.id)?.exercise;
        const variationType = normalizedVariationType(metadata);
        const sameIdentity = original?.exerciseId === row.exercise_id;
        return { id: row.id, exerciseId: row.exercise_id, exerciseName: metadata.name, muscleGroup: metadata.muscle_group,
          equipment: metadata.equipment, variationType, notes: sameIdentity && original?.id===row.id ? original.notes : row.notes ?? '',
          historyState: sameIdentity ? original.historyState : 'loading', historyVariations: sameIdentity ? original.historyVariations : [], lastPerformance:sameIdentity?original.lastPerformance:undefined,
          weightUnit:weightUnitOf(row.weight_unit),measurementType:measurementTypeOf(row.measurement_type),
          groupId: row.group_slot?.group_id ?? null, groupSlotId: row.group_slot_id,
          groupOrder: row.group_slot?.position ?? null, continuationIndex: row.continuation_index,
          roundOffset: row.round_offset, restSeconds: row.rest_seconds,
          sets: row.workout_exercise_sets.map(saved => {
            const candidate = bySet.get(saved.id);
            const local = candidate?.exercise.exerciseId === row.exercise_id ? candidate : undefined;
            return { ...saved, ...local?.set, id: saved.id, set_number: saved.set_number,
              weight: local ? local.set.weight : saved.weight==null?null:Number(saved.weight), rpe: local ? local.set.rpe : (saved.rpe == null ? null : Number(saved.rpe)),
              variation_value: (local && local.exercise.variationType === variationType ? local.set.variation_value : saved.variation_value) as ExerciseVariationValue | null,
              baseWeight: sameIdentity ? local?.set.baseWeight : undefined, baseReps: sameIdentity ? local?.set.baseReps : undefined };
          }) };
      });
      replaceExercisesState(next);
      let matches = workoutSnapshotMatchesServer(currentSaveSnapshot(), detail);
      // A refused replacement can leave neutral rows under the original exercise.
      // Restore only the retained draft under the verified revision and identity.
      if (!matches && !editSession.pending && !editSession.conflict &&
        next.every(ex => ex.sets.every(set => bySet.get(set.id)?.exercise.exerciseId === ex.exerciseId))) {
        const restored = await saveReplacementValues(next);
        matches = !!restored.snapshot && workoutSnapshotMatchesServer(currentSaveSnapshot(), restored.snapshot);
      }
      const retained = saveWorkoutRecovery(trainerId, workoutId, { ...currentSaveSnapshot(), editState:editSession.serialize(), dirty: !matches });
      setRecoveryStored(retained);
      if (matches && !editSession.pending && !editSession.conflict) {
        acknowledge();
        recoveryRef.current = null;
        setAutosaveStatus('saved');
      } else setAutosaveStatus('error');
      if (retained) setReplacementPending(trainerId, workoutId, false);
      replacementLockRef.current = false;
      setReplacementUncertain(false);
      setReplacingExercise(false);
      return true;
    } catch { return false; }
  };

  const prepareExerciseReplacement = async () => {
    // Retire old-screen failed value retries only after the retained values have
    // been saved and read back under the current exercise identity.
    await pwaSaveSafety.drainScope(`${saveScope}:`);
    const acknowledge = pwaSaveSafety.captureReviewedSave(`${saveScope}:`);
    await pwaSaveSafety.track(`${saveScope}:replacement-values`, () => persistLatestWorkoutState());
    acknowledge();
  };

  // The replacement RPC moves the existing set IDs. Neutralize only unconfirmed
  // rows under their original identity before moving them, including on lost replies.
  const saveReplacementValues = (all: Exercise[]) => saveWorkoutSnapshot(
    all.flatMap(row => row.sets), all.map(({id,notes}) => ({id,notes})), false, editSession);

  // Cache local plans before one atomic structural RPC; never write a blank intermediate graph.
  const prepareReplacementValues = (source: Exercise, destination: string): ReplacementValue[] => {
    const rows = source.sets.filter(set => !set.completed);
    const key = (id: string, set: ExerciseSet) =>
      ['coachmode:plan', saveScope, source.measurementType ?? 'reps', source.weightUnit ?? 'kg', id, set.id].join(':');
    const blank = { weight: null, reps: 0, duration_seconds: null, rpe: null, variation_value: null };
    const plans=rows.map(set=>{
      const {weight,reps,duration_seconds,rpe,variation_value}=set;
      sessionStorage.setItem(key(source.exerciseId,set),JSON.stringify({weight,reps,duration_seconds,rpe,variation_value}));
      const previous=sessionStorage.getItem(key(destination,set));
      const plan=previous?JSON.parse(previous):blank;
      return {id:set.id,weight:plan.weight??null,reps:plan.reps??0,duration_seconds:plan.duration_seconds??null,rpe:plan.rpe??null,variation_value:plan.variation_value??null};
    });
    if(!saveWorkoutRecovery(trainerId,workoutId,{...currentSaveSnapshot(),editState:editSession.serialize(),dirty:true}))throw new Error('Cannot retain original workout before replacement');
    return plans;
  };
  const applyReplacementReceipt = (replacementId:string,replacement:LibraryExercise,performance:Awaited<ReturnType<typeof loadReplacementLatestPerformance>>) => {
    const detail=editSession.baseline;
    if(!detail?.workout_exercises.some(row=>row.id===replacementId&&row.exercise_id===replacement.id))throw new Error('Replacement receipt is unavailable');
    applyAcknowledgedExerciseGraph(detail);
    replaceExercisesState(exercisesRef.current.map(row=>row.id===replacementId&&row.exerciseId===replacement.id?{
      ...row,historyState:performance.state,historyVariations:performance.item?.variations??[],lastPerformance:performance.item,
      sets:row.sets.map(set=>({...set,baseWeight:performance.item?.lastWeight||undefined,baseReps:performance.item?.lastReps||undefined}))
    }:row),true);
  };

  const replaceAllExerciseSets = async (workoutExerciseId: string, replacement: LibraryExercise) => {
    if (!exercisesRef.current.some(exercise => exercise.id === workoutExerciseId)) return;
    if (replacementLockRef.current || finishingRef.current || editSession.conflict || editSession.pending?.outcome) return;
    replacementLockRef.current = true;
    setReplacingExercise(true);
    setAutosaveStatus('saving');
    let attempted = false;
    try {
      await prepareExerciseReplacement();
      await structuralSaveQueueRef.current.enqueue('workout-structure', async () => {
        await setSaveQueueRef.current.drain();
        await noteSaveQueueRef.current.drain();
        const current = exercisesRef.current.find(exercise => exercise.id === workoutExerciseId);
        if (!current || current.sets.some(set => set.completed)) return;
        const latestPerformance = await loadReplacementLatestPerformance(replacement);
        if (!setReplacementPending(trainerId, workoutId, true)) throw new Error('Cannot retain replacement recovery marker');
        attempted = true;
        const replacementValues=prepareReplacementValues(current,replacement.id);
        const replacementId=await replaceWorkoutExercise(workoutExerciseId,replacement.id,{
          exerciseId: current.exerciseId,setIds:current.sets.map(set=>set.id),
          completedSetIds:[],replacementValues,
        },editSession);
        applyReplacementReceipt(replacementId,replacement,latestPerformance);
      });
      const retained = saveWorkoutRecovery(trainerId, workoutId, { ...currentSaveSnapshot(), editState:editSession.serialize(), dirty: true });
      setRecoveryStored(retained);
      if (retained) setReplacementPending(trainerId, workoutId, false);
      replacementLockRef.current = false;
      markSavedIfIdle();
      await invalidateCurrentWorkoutQueries();
    } catch (error) {
      console.error('Replace workout exercise error:', error);
      reportSaveFailure(error);
      const reconciled = attempted ? await reconcileReplacementSnapshot() : true;
      replacementLockRef.current = !reconciled;
      setReplacementUncertain(!reconciled);
      alert('Не удалось заменить упражнение. Попробуйте ещё раз.');
    } finally {
      setReplacingExercise(replacementLockRef.current);
      setPendingReplacement(null);
    }
  };

  const replaceRemainingSets = async (workoutExerciseId: string, replacement: LibraryExercise) => {
    const current = exercisesRef.current.find(exercise => exercise.id === workoutExerciseId);
    if (!current) return;
    const { remaining: remainingSets } = partitionCompletedExerciseSets(current.sets);
    if (remainingSets.length === 0 || replacementLockRef.current || editSession.conflict || editSession.pending?.outcome) return;
    replacementLockRef.current = true;
    setReplacingExercise(true);
    setAutosaveStatus('saving');
    let attempted = false;
    try {
      await prepareExerciseReplacement();
      let replacementId = '';
      await structuralSaveQueueRef.current.enqueue('workout-structure', async () => {
        await setSaveQueueRef.current.drain();
        await noteSaveQueueRef.current.drain();
        const latestCurrent = exercisesRef.current.find(exercise => exercise.id === workoutExerciseId);
        if (!latestCurrent) return;
        const { completed: latestCompletedSets, remaining: latestRemainingSets } = partitionCompletedExerciseSets(latestCurrent.sets);
        if (latestRemainingSets.length === 0 || latestCompletedSets.length===0) return;
        if (latestCompletedSets.some((set,index) => set.set_number !== index + 1)) throw new Error("Non-contiguous completed sets");
        const latestPerformance = await loadReplacementLatestPerformance(replacement);
        if (!setReplacementPending(trainerId, workoutId, true)) throw new Error('Cannot retain replacement recovery marker');
        attempted = true;
        const replacementValues=prepareReplacementValues(latestCurrent,replacement.id);
        replacementId = await replaceRemainingWorkoutExerciseSets(
          workoutExerciseId,replacement.id,exercisesRef.current.map(exercise=>exercise.id),
          {exerciseId:latestCurrent.exerciseId,setIds:latestCurrent.sets.map(set=>set.id),
            completedSetIds:latestCompletedSets.map(set=>set.id),replacementValues},editSession);
        applyReplacementReceipt(replacementId,replacement,latestPerformance);
      });
      if (replacementId) setExpandedExercise(replacementId);
      const retained = saveWorkoutRecovery(trainerId, workoutId, { ...currentSaveSnapshot(), editState:editSession.serialize(), dirty: true });
      setRecoveryStored(retained);
      if (retained) setReplacementPending(trainerId, workoutId, false);
      replacementLockRef.current = false;
      markSavedIfIdle();
      await invalidateCurrentWorkoutQueries();
    } catch (error) {
      console.error('Replace remaining workout exercise sets error:', error);
      reportSaveFailure(error);
      const reconciled = attempted ? await reconcileReplacementSnapshot() : true;
      replacementLockRef.current = !reconciled;
      setReplacementUncertain(!reconciled);
      alert('Не удалось заменить оставшиеся подходы. Выполненные подходы не удалены.');
    } finally {
      setReplacingExercise(replacementLockRef.current);
      setPendingReplacement(null);
    }
  };

  const chooseExerciseReplacement = (replacement: LibraryExercise) => {
    catalogFilters.markRecent(replacement.id);
    const current = exercisesRef.current.find(exercise => exercise.id === replacementExerciseId);
    setReplacementExerciseId(null);
    if (!current) return;
    if (current.sets.some(set => set.completed)) {
      setPendingReplacement({ workoutExerciseId: current.id, replacement });
      return;
    }
    void replaceAllExerciseSets(current.id, replacement);
  };

  const addExerciseToWorkout = async (exercise: LibraryExercise, count = 3) => {
    if (replacementLockRef.current || finishingRef.current) return;
    setAutosaveStatus('saving');
    try {
      let addedExerciseId = '';
      await structuralSaveQueueRef.current.enqueue('workout-structure', async () => {
        const mode = recommendedMeasurement(exercise.name, exercise.is_custom ? undefined : exercise.catalog_meta?.measurementType);
        const workoutExercise = await addWorkoutExerciseToPlan(workoutId, exercise.id, exercisesRef.current.length, {sets:count,reps:mode==='time'?0:10,rpe:null,rest:90,measurementType:mode}, editSession);
        if (!workoutExercise) throw new Error('Workout exercise was not created');
        const historyScope = saveScopeRef.current;
        const identity = captureTrainerIdentity();
        addedExerciseId = workoutExercise.id;
        updateExercisesState(current => [...current, {
          id: workoutExercise.id,
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          muscleGroup: exercise.muscle_group,
          equipment: exercise.equipment,
          variationType: isUpperBodyDumbbellExercise(exercise.equipment, exercise.muscle_group) && exercise.variation_type === 'grip_width'
            ? 'none'
            : exercise.variation_type ?? 'none',
          notes: '',
          weightUnit: weightUnitOf(workoutExercise.weight_unit), measurementType: measurementTypeOf(workoutExercise.measurement_type),
          historyState: 'loading',
          historyVariations: [],
          sets: workoutExercise.sets.map(set => ({
            id: set.id,
            set_number: set.set_number,
            weight: set.weight == null ? null : Number(set.weight), duration_seconds: set.duration_seconds ?? null,
            reps: set.reps,
            rpe: set.rpe,
            variation_value: set.variation_value ?? null,
            completed: set.completed,
          })),
        }]);
        void loadReplacementLatestPerformance(exercise).then(performance => {
          if (!saveMountedRef.current || saveScopeRef.current !== historyScope || !isTrainerIdentityCurrent(identity)) return;
          replaceExercisesState(exercisesRef.current.map(row => row.id === workoutExercise.id && row.exerciseId === exercise.id
            ? { ...row, historyState: performance.state, historyVariations: performance.item?.variations ?? [], lastPerformance:performance.item,
              sets: row.sets.map(set => ({ ...set, baseWeight: performance.item?.lastWeight || undefined, baseReps: performance.item?.lastReps || undefined })) }
            : row));
        });
      });
      if (addedExerciseId) { setExpandedExercise(addedExerciseId); catalogFilters.markRecent(exercise.id); }
      if (!multiAdd) setShowExercisePicker(false);
      markSavedIfIdle();
      await invalidateCurrentWorkoutQueries();
    } catch (err) {
      console.error('Add exercise to workout error:', err);
      reportSaveFailure(err);
      alert('Не удалось добавить упражнение. Проверьте подключение и попробуйте ещё раз.');
    }
  };

  const copyPreviousWorkout = async (workout: PreviousWorkoutPlan, mode: WorkoutCopyMode = 'repeat') => {
    if(workout.clientId!==activeClientId)return;
    if (exercisesRef.current.length > 0 || workout.exercises.length === 0) return;
    setAutosaveStatus('saving');
    let copied = false;
    const scope = saveScopeRef.current;
    const identity = captureTrainerIdentity();
    try {
      await structuralSaveQueueRef.current.enqueue('workout-structure', async () => {
        await setSaveQueueRef.current.drain();
        await noteSaveQueueRef.current.drain();
        if (recoveryScopeRef.current === workoutId && exercisesRef.current.length > 0) return;
        const beforeCopy = workoutSnapshotSignature(currentSaveSnapshot());
        const runtimeGroupIds = new Map<string, string>();
        const runtimeSlotIds = new Map<string, string>();
        workout.exercises.forEach(item => {
          if (item.groupId && !runtimeGroupIds.has(item.groupId)) runtimeGroupIds.set(item.groupId, crypto.randomUUID());
          if (item.groupSlotId && !runtimeSlotIds.has(item.groupSlotId)) runtimeSlotIds.set(item.groupSlotId, crypto.randomUUID());
        });
        await saveWorkoutPlan({
          workoutId,
          editSession,
          expectedUpdatedAt: workoutDetailQuery.data?.updated_at,
          templateId: null,
          clientId: activeClientId,
          name: workout.name,
          scheduledDate,
          scheduledTime,
          entries: workout.exercises.map(item => ({
            exercise: { id: item.exercise.id },
            ...copiedWorkoutExercisePlan(item,mode),
            groupId: item.groupId ? runtimeGroupIds.get(item.groupId) ?? null : null,
            groupSlotId: item.groupSlotId ? runtimeSlotIds.get(item.groupSlotId) ?? null : null,
            groupOrder: item.groupOrder,
            continuationIndex: item.continuationIndex,
            roundOffset: item.roundOffset,
          })),
        });
        // This intentional structural change must explicitly adopt its confirmed
        // server result. Ordinary query refreshes still cannot overwrite edits.
        const confirmed = await loadWorkoutDetail(trainerId, workoutId);
        if (!saveMountedRef.current || scope !== saveScopeRef.current || !isTrainerIdentityCurrent(identity)) return;
        if (beforeCopy !== workoutSnapshotSignature(currentSaveSnapshot())) throw new Error('Workout changed while confirming copied plan');
        if (!confirmed || confirmed.id !== workoutId || confirmed.client_id !== activeClientId
          || confirmed.name !== workout.name || confirmed.workout_exercises.length !== workout.exercises.length
          || confirmed.workout_exercises.some((exercise, index) => exercise.exercise_id !== workout.exercises[index].exercise.id
            || exercise.workout_exercise_sets.length !== workout.exercises[index].sets)) {
          throw new Error('Copied workout was not confirmed');
        }
        saveMetadataRef.current = { clientId: confirmed.client_id, name: confirmed.name, status: confirmed.status,
          scheduledDate: confirmed.scheduled_date, scheduledTime: confirmed.scheduled_time?.substring(0, 5) ?? null };
        setName(confirmed.name);
        setStatus(confirmed.status);
        setScheduledDate(confirmed.scheduled_date);
        setScheduledTime(confirmed.scheduled_time?.substring(0, 5) ?? null);
        replaceExercisesState(editorExercisesFromDetail(confirmed.workout_exercises));
        copied = true;
      });
      if (!copied) {
        markSavedIfIdle();
        return;
      }
      setExpandedExercise(null);
      await invalidateWorkoutDetail();
      await markRelatedWorkoutQueriesStale();
      await markSavedIfIdle();
    } catch (error) {
      setAutosaveStatus('error');
      throw error;
    }
  };

  const createAndAddExercise = async () => {
    if (!newExerciseName.trim() || !newExerciseCategory) return;
    setCreatingExercise(true);
    try {
      await ensureTrainerProfile();
      const { data, error } = await supabase.from('exercise_library').insert({
        trainer_id: getTrainerId(),
        name: newExerciseName.trim(),
        muscle_group: newExerciseCategory,
        category: newExerciseCategory,
        equipment: newExerciseEquipment,
        variation_type: isUpperBodyDumbbellExercise(newExerciseEquipment, newExerciseCategory) && newExerciseVariationType === 'grip_width'
          ? 'none'
          : newExerciseVariationType,
        pattern: inferExercisePattern(newExerciseName, newExerciseCategory),
        goal: '',
        notes: newExerciseNotes.trim(),
        is_custom: true,
        is_archived: false,
        similar_exercise_id: newExerciseSimilarId,
        similarity_profile: newExerciseSimilarityProfile,
      }).select().single();
      if (error) throw error;

      await reloadExercises();
      setShowCreateExercise(false);
      resetCreateExerciseForm();
      await addExerciseToWorkout(data as LibraryExercise);
    } catch (error) {
      console.error('Create exercise during workout error:', error);
      alert('Не удалось создать и добавить упражнение. Попробуйте ещё раз.');
    } finally {
      setCreatingExercise(false);
    }
  };

  const drainWorkoutSaveQueues = async () => {
    await Promise.all([
      setSaveQueueRef.current.drain(),
      noteSaveQueueRef.current.drain(),
      structuralSaveQueueRef.current.drain(),
    ]);
  };

  const navigateToParallelParticipant = async (participant: ParallelWorkoutParticipant) => {
    if (participant.workoutId === workoutId || saving) return;
    setSaving(true);
    try {
      await drainWorkoutSaveQueues();
      if (!(await markSavedIfIdle())) {
        alert('Есть несохранённые изменения. Переключение отменено — проверьте подключение и повторите сохранение.');
        return;
      }
      await invalidateWorkoutDetail();
      setShowGroupPicker(false);
      onNavigate('progression', {
        workoutId: participant.workoutId,
        clientId: participant.clientId,
        ...(returnTo ? { returnTo } : {}),
      });
    } catch (error) {
      console.error('Save before switching parallel workout error:', error);
      setAutosaveStatus('error');
      alert('Не удалось сохранить последние изменения. Переключение отменено.');
    } finally {
      setSaving(false);
    }
  };

  const addWorkoutToParallelGroup = async (candidate: ParallelWorkoutCandidate) => {
    try { await beginWorkouts([workoutId,candidate.id]); }
    catch { setAccessMessage('Не удалось начать параллельную тренировку: клиент недоступен или нет подключения.'); return; }
    const addedParticipant: ParallelWorkoutParticipant = {
      workoutId: candidate.id,
      clientId: candidate.client_id,
      clientName: [candidate.client?.first_name, candidate.client?.last_name].filter(Boolean).join(' ').trim() || 'Клиент',
      workoutName: candidate.name,
      scheduledDate: candidate.scheduled_date,
      scheduledTime: candidate.scheduled_time?.substring(0, 5) ?? null,
    };
    const nextGroups = addParallelWorkoutParticipant(
      parallelGroups,
      currentParallelParticipant,
      addedParticipant,
    );
    commitParallelGroups(nextGroups);
    setShowGroupPicker(false);
  };

  const closeParallelWorkoutTab = async (participant: ParallelWorkoutParticipant) => {
    const sourceGroup = findParallelWorkoutGroup(parallelGroups, participant.workoutId);
    if (!sourceGroup) return;
    const participantIndex = sourceGroup.participants.findIndex(item => item.workoutId === participant.workoutId);
    const remainingParticipants = sourceGroup.participants.filter(item => item.workoutId !== participant.workoutId);

    if (participant.workoutId === workoutId) {
      setSaving(true);
      try {
        await drainWorkoutSaveQueues();
        if (!(await markSavedIfIdle())) {
          alert('Есть несохранённые изменения. Вкладка останется открытой, пока сохранение не будет повторено.');
          return;
        }
        await invalidateWorkoutDetail();
      } catch (error) {
        console.error('Save before closing parallel workout tab error:', error);
        setAutosaveStatus('error');
        alert('Не удалось сохранить последние изменения. Вкладка осталась открытой.');
        return;
      } finally {
        setSaving(false);
      }
    }

    const nextGroups = removeParallelWorkoutParticipant(parallelGroups, participant.workoutId);
    commitParallelGroups(nextGroups);

    if (participant.workoutId === workoutId) {
      const nextParticipant = remainingParticipants[Math.min(participantIndex, remainingParticipants.length - 1)];
      if (nextParticipant) {
        onNavigate('progression', {
          workoutId: nextParticipant.workoutId,
          clientId: nextParticipant.clientId,
          ...(returnTo ? { returnTo } : {}),
        });
      }
    }
  };

  const persistLatestWorkoutState = async (finish = false) => {
    while (true) {
      await drainWorkoutSaveQueues();
      if (editSession.pending && !editSession.conflict) {
        // Explicit retry checks the exact failed intent, including a rejected structural
        // write, instead of substituting a generic snapshot that would hide the failure.
        const base = editSession.baseline,journalOnly=editSession.journalOnlyRecovery;
        const receipt = await resolveWorkoutPending(editSession);
        if (receipt?.snapshot) await adoptAcknowledged(receipt.snapshot, journalOnly?false:'own', base);
      }
      const revision = exercisesRevisionRef.current;
      const snapshot = currentSaveSnapshot();
      const acknowledgedIds = editSession.baseline?.workout_exercises.map(row => row.id) ?? [];
      const currentIds = snapshot.exercises.map(row => row.id);
      if (acknowledgedIds.length === currentIds.length && acknowledgedIds.every(id => currentIds.includes(id))
        && acknowledgedIds.some((id, index) => id !== currentIds[index])) {
        await reorderWorkoutExercises(currentIds, editSession);
      }
      const signature = workoutSnapshotSignature(snapshot);
      const valuesSaved = [setSaveQueueRef.current.captureSavedValues(),noteSaveQueueRef.current.captureSavedValues()];
      if (!editSession.pending && editSession.baseline && workoutSnapshotMatchesServer(snapshot, editSession.baseline)
        && (!finish || snapshot.status === 'completed')) {
        const confirmed = await loadWorkoutDetail(trainerId, workoutId);
        if (hasPendingWorkoutSaves() || signature !== workoutSnapshotSignature(currentSaveSnapshot())) continue;
        if (confirmed && confirmed.edit_revision === editSession.revision && workoutSnapshotMatchesServer(snapshot, confirmed)) {
          if (confirmed.status === 'completed') setResults(confirmed);
          valuesSaved.forEach(acknowledge => acknowledge());
          return revision;
        }
        if (confirmed?.edit_revision !== editSession.revision) editSession.markConflict();
        throw new Error('Workout confirmation changed');
      }
      const receipt = await saveWorkoutSnapshot(snapshot.exercises.flatMap(exercise => exercise.sets),
        snapshot.exercises.map(exercise => ({id:exercise.id,notes:exercise.notes})),finish,editSession);
      if (finish && receipt.snapshot?.status === 'completed') {
        saveMetadataRef.current = {...saveMetadataRef.current,status:'completed'};setStatus('completed');
      }
      await drainWorkoutSaveQueues();
      const expected = finish ? {...snapshot,status:'completed'} : snapshot;
      if (hasPendingWorkoutSaves() || workoutSnapshotSignature(currentSaveSnapshot()) !== workoutSnapshotSignature(expected)) {
        if (finish) throw new Error('Local state changed during completion; draft retained');
        continue;
      }
      const confirmed = await loadWorkoutDetail(trainerId,workoutId);
      if (hasPendingWorkoutSaves() || workoutSnapshotSignature(currentSaveSnapshot()) !== workoutSnapshotSignature(expected)) continue;
      if (!confirmed || (finish && confirmed.status !== 'completed')
        || !workoutSnapshotMatchesServer(expected,confirmed) || editSession.conflict
        || (confirmed.edit_revision && confirmed.edit_revision !== editSession.revision)) {
        if (confirmed?.edit_revision && confirmed.edit_revision !== editSession.revision) editSession.markConflict();
        throw new Error('Workout snapshot was not confirmed');
      }
      if (confirmed.status === 'completed') setResults(confirmed);
      valuesSaved.forEach(resolve=>resolve());
      return revision;
    }
  };

  const saveAll = async (finish = false) => {
    if (replacementLockRef.current || fullSaveInFlight.current) return false;
    fullSaveInFlight.current = true;
    setSaving(true);
    try {
      if (startQuery.error) {
        const started = await startQuery.refetch();
        if (started.error) throw started.error;
      }
      await pwaSaveSafety.drainScope(`${saveScope}:`);
      const reviewedAck = pwaSaveSafety.captureReviewedSave(`${saveScope}:`);
      const persistedRevision = await pwaSaveSafety.track(`${saveScope}:save-all`,async()=>{
        const revision=await persistLatestWorkoutState(finish);reviewedAck();return revision;
      });
      if (finish && editSession.baseline?.status !== 'completed') throw new Error('Unconfirmed completion');
      if(finish)completionMotion.current=workoutId;
      recoveryRef.current=null;setIntegrityUpgradeRequired(false);setAutosaveStatus('saved');
      setRecoveryStored(saveWorkoutRecovery(trainerId,workoutId,{...currentSaveSnapshot(),dirty:false,editState:editSession.serialize()}));
      if(finish) {
        setEditingScope('');
        try { localStorage.removeItem(inputKey); } catch { /* Optional display state */ }
        await invalidateCurrentWorkoutQueries();
      }
      return{persistedRevision};
    }catch(err){
      reportSaveFailure(err);
      if(isWorkoutAccessError(err))setAccessMessage(WORKOUT_ACCESS_MESSAGE);
      if(finish)alert(editSession.conflict?'Тренировка изменилась в другой сессии. Ваш черновик сохранён; сверка обязательна до завершения.':'Не удалось подтвердить завершение. Черновик сохранён; проверьте исход запроса.');
      return false;
    }finally{fullSaveInFlight.current=false;setSaving(false);}
  };

  useEffect(() => {
    if (autosaveStatus === 'saved') automaticRecoveryTried.current = false;
    if (autosaveStatus !== 'error' || editSession.conflict || editSession.journalOnlyRecovery || editSession.pending?.outcome === 'rejected') return;
    const recover = () => {
      if (automaticRecoveryTried.current || fullSaveInFlight.current || hasPendingWorkoutSaves()
        || !navigator.onLine || document.visibilityState !== 'visible') return;
      automaticRecoveryTried.current = true;
      void saveAll(false);
    };
    const online = () => { automaticRecoveryTried.current = false; recover(); };
    const timer = window.setTimeout(recover, 1500);
    window.addEventListener('online', online);
    return () => { window.clearTimeout(timer); window.removeEventListener('online', online); };
    // A single bounded recovery uses the original operation ID and the latest input refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autosaveStatus, editStateRevision, saving]);

  const autosaveText = autosaveStatus === 'saving'
    ? 'Сохраняем...'
    : autosaveStatus === 'error'
      ? 'Не сохранено'
      : 'Сохранено';

  const autosaveClass = autosaveStatus === 'error'
    ? 'text-red-500'
    : autosaveStatus === 'saving'
      ? 'text-amber-500'
      : 'text-emerald-600';

  const headerStatusText = integrityUpgradeRequired ? 'Требуется обновление' : loadError ? loadError : autosaveText;
  const headerStatusClass = loadError ? 'text-red-500' : autosaveClass;

  const exitResults = () => {
    const next = nextAfterSummary.current;
    if (next) onNavigate('progression',{workoutId:next.workoutId,clientId:next.clientId,...(returnTo ? {returnTo} : {})});
    else onNavigate(backScreen,backScreen === 'client' ? {clientId:activeClientId} : undefined);
  };

  const finishWorkout = async () => {
    if (status === 'completed' || saving || finishingRef.current) return;
    finishingRef.current = true;
    if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
    const scope=saveScopeRef.current;
    try {
      setShowFinishConfirm(false);
      const finished = await saveAll(true);
      if (!finished || !saveMountedRef.current || scope !== saveScopeRef.current) return;

      // Navigation may unmount this view before the saving=false effect runs.
      // Persist the acknowledged revision synchronously; a later edit stays dirty.
      const recovery = {
        ...currentSaveSnapshot(),status:'completed',editState:editSession.serialize(),
        dirty: !editSession.baseline || !workoutSnapshotMatchesServer({...currentSaveSnapshot(),status:'completed'},editSession.baseline) || hasPendingWorkoutSaves(),
      };
      recoveryRef.current = recovery.dirty ? recovery : null;
      setRecoveryStored(saveWorkoutRecovery(trainerId, workoutId, recovery));
      if (!saveMountedRef.current || scope!==saveScopeRef.current) return;
      if (recovery.dirty) { setAutosaveStatus('error'); return; }

      if (activeParallelGroup) {
        const currentIndex = activeParallelGroup.participants.findIndex(participant => participant.workoutId === workoutId);
        const others = activeParallelGroup.participants.filter(participant => participant.workoutId !== workoutId);
        nextAfterSummary.current = others[Math.min(currentIndex, others.length - 1)] ?? null;
        commitParallelGroups(removeParallelWorkoutParticipant(parallelGroups, workoutId));
      }
      window.scrollTo(0,0);
    } finally { finishingRef.current=false; }
  };

  const openEditWorkout = () => {
    setEditWorkoutName(name);
    setEditWorkoutDate(scheduledDate ?? '');
    setEditWorkoutTime(scheduledTime ?? '');
    setShowEditWorkout(true);
  };

  const saveWorkoutMeta = async () => {
    if(finishingRef.current)return;
    setAutosaveStatus('saving');
    try {
      const nextName = editWorkoutName.trim() || 'Тренировка';
      const nextDate = editWorkoutDate.trim() || null;
      const nextTime = editWorkoutTime.trim() || null;
      const resultingWorkoutId = await pwaSaveSafety.track(`${saveScope}:metadata`, () =>
        rescheduleWorkout(workoutId, nextDate ?? '', nextTime, { name: nextName }, editSession));
      setName(nextName);
      setScheduledDate(nextDate);
      setScheduledTime(nextTime);
      setShowEditWorkout(false);
      saveMetadataRef.current = { ...saveMetadataRef.current, name: nextName, scheduledDate: nextDate, scheduledTime: nextTime };
      if (resultingWorkoutId === workoutId) await markSavedIfIdle();
      await invalidateCurrentWorkoutQueries({
        workoutIds: [workoutId, resultingWorkoutId],
        dates: [scheduledDate, nextDate],
      });
      if (resultingWorkoutId !== workoutId) {
        onNavigate('progression', {
          workoutId: resultingWorkoutId,
          clientId: activeClientId,
          ...(returnTo ? { returnTo } : {}),
        });
      }
    } catch (err) {
      console.error('Save workout meta error:', err);
      reportSaveFailure(err);
    }
  };

  const canShowResults = resultsConfirmed();
  const recoveryReadOnly = editSession.conflict || editSession.journalOnlyRecovery || replacementUncertain || Boolean(editSession.pending?.outcome) || (locked && !canShowResults && exercises.length>0);
  return (
    <fieldset disabled={(saving && finishingRef.current) || measurementBusy} className="min-w-0 border-0 p-0 m-0"><div className="cf-workout-screen cf-live min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-3 py-3 flex items-center gap-2">
          <button onClick={goBack} disabled={saving} aria-label="Назад" className="btn-ghost px-2 py-1.5"><ArrowLeft className="w-5 h-5" /></button>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-bold text-gray-900">{canShowResults ? 'Результаты' : 'Тренировка'}</h1>
            {!canShowResults && <p className="text-xs text-gray-700 truncate">{name} {scheduledDate && `- ${scheduledDate}`}</p>}
            <div role="status" className="text-xs truncate">
              <span data-save={loadError ? "error" : autosaveStatus} className={headerStatusClass}>{autosaveStatus === 'error'
                ? <button className="underline" onClick={() => document.getElementById('workout-recovery')?.scrollIntoView({block:'center'})}>{headerStatusText}</button>
                 : <MotionStatus text={headerStatusText}/>}</span>
            </div>
          </div>
          {!loading && !loadError && !recoveryReadOnly && status !== 'completed' && !activeParallelGroup && (
            <button
              type="button"
              onClick={() => setShowGroupPicker(true)}
              className="btn-ghost flex shrink-0 items-center gap-1 px-2 py-1.5 text-xs text-gray-500"
              aria-label="Добавить тренировку в группу"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span className="hidden min-[380px]:inline">Группа</span>
            </button>
          )}
          {!loadError && !locked && !recoveryReadOnly && (
            <button onClick={openEditWorkout} className="btn-ghost p-2 shrink-0" title="Редактировать тренировку">
              <Pencil className="w-4 h-4 text-gray-400" />
            </button>
          )}
        </div>
        {!loading && !loadError && !locked && !recoveryReadOnly && <div className="cm-progress">
          <span>Выполнено подходов · <MotionNumber value={progress.done} minChars={String(progress.total).length}/> из <MotionNumber value={progress.total} minChars={1}/></span>
          <div role="progressbar" aria-label="Подходы" aria-valuenow={progress.done} aria-valuemax={progress.total || 1}>
            <div style={{transform: `scaleX(${progress.done / (progress.total || 1)})`}} />
          </div>
        </div>}
        {status !== 'completed' && activeParallelGroup && !recoveryReadOnly && (
          <div className="scrollbar-hide flex items-center gap-1.5 overflow-x-auto border-t border-gray-100 px-3 py-2">
            {activeParallelGroup.participants.map(participant => {
              const active = participant.workoutId === workoutId;
              return (
                <button
                  key={participant.workoutId}
                  type="button"
                  {...bindGroupActions({
                    actions: [{
                      id: `close-${participant.workoutId}`,
                      label: 'Закрыть вкладку',
                      icon: <X className="h-4 w-4" />,
                      onSelect: () => { void closeParallelWorkoutTab(participant); },
                    }],
                    onClick: () => { void navigateToParallelParticipant(participant); },
                  })}
                  aria-pressed={active}
                  className={`pressable max-w-36 shrink-0 truncate rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {participant.clientName}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowGroupPicker(true)}
              className="pressable flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200"
              aria-label="Добавить ещё одну тренировку"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>


      {!loading && autosaveStatus === 'error' && exercises.length === 0 && !loadError && <div className="px-4 mt-3">
        <button type="button" className="btn-ghost text-xs" onClick={() => { void reviewSavedEmptyWorkout(); }}>Проверить сохранённую копию</button>
      </div>}

      <DraftArchiveButton label="Другие черновики на устройстве" prefix={'coachflowWorkoutRecovery:'+trainerId+':'+workoutId+':draft:'} excludeKey={draftSlots.owned('coachflowWorkoutRecovery:'+trainerId+':'+workoutId)} revision={editStateRevision} />
      <DraftArchiveButton prefix={'coachflowWorkoutRecoveryArchive:'+trainerId+':'+workoutId+':'} revision={editStateRevision} />
      {(!recoveryStored||!editSession.recoveryAvailable)&&<p role="alert" className="mx-4 mt-2 text-xs text-red-600">Хранилище черновика недоступно. Не закрывайте экран: изменения остаются в памяти; сохраните или скачайте копию.</p>}
      {accessMessage && <p role="status" className="mx-4 mt-3 rounded-xl border border-amber-100 bg-amber-50 p-3 text-xs text-amber-800">{recoveryStored ? accessMessage : 'Локальное хранилище недоступно. Не закрывайте экран: изменения остаются здесь, но не сохранены на устройстве.'} <button type="button" className="underline" onClick={() => onNavigate('subscription')}>О Pro</button> · <button type="button" className="underline" onClick={() => { void startQuery.refetch().then(result => { if (!result.error) void refetchWorkoutDetail().then(() => replacementLockRef.current ? reconcileReplacementSnapshot(true) : markSavedIfIdle()); }); }}>Проверить доступ</button></p>}

      {replacementUncertain && <p role="alert" className="mx-4 mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
        Не удалось подтвердить замену. Ввод приостановлен, чтобы сохранить принадлежность подходов.
        <button type="button" className="ml-2 underline" onClick={() => { void reconcileReplacementSnapshot(true); }}>Проверить замену</button>
      </p>}
      {loading ? (
        <div className="px-4 pt-6 space-y-3">{[1,2,3].map(i => <div key={i} className="card p-4 animate-pulse h-24" />)}</div>
      ) : recoveryReadOnly ? (
        <div data-workout-recovery-preview className="px-4 pt-4 space-y-3">
          <div className="rounded-xl border border-amber-100 bg-amber-50 p-3 text-xs text-amber-800" role="status">
            <h2 className="font-semibold">{editSession.journalOnlyRecovery?'Требуется проверка сохранённых запросов':'Восстановление тренировки'}</h2>
            <p className="mt-1">{editSession.journalOnlyRecovery?'Ниже — последние доступные данные. Полная копия правок может отсутствовать; сохранённые запросы можно скачать отдельно.':'Ниже — доступная локальная копия. Сохранение не подтверждено; редактирование временно приостановлено до сверки.'}</p>
          </div>
          {exercises.length?exercises.map(ex=><section key={ex.id} data-recovery-exercise={ex.id} className="card p-3 text-sm text-gray-900">
            <h3 className="font-semibold">{ex.exerciseName}</h3>
            {ex.sets.length?ex.sets.map(set=><p key={set.id} className="mt-1 text-xs">{set.set_number}. {formatPerformance(set.weight,set.reps,set.duration_seconds,ex.weightUnit,ex.measurementType)} · {set.completed?'Выполнен':'Не выполнен'}</p>):<p className="text-xs">Нет подходов</p>}
            {ex.notes&&<p className="mt-2 text-xs whitespace-pre-wrap">{ex.notes}</p>}
          </section>):<p className="p-3 text-xs">Доступной копии упражнений пока нет. Скачайте сохранённые запросы или проверьте серверную версию.</p>}
        </div>
      ) : loadError ? (
        <div className="px-4 pt-12 text-center">
          <Dumbbell className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-700">Тренировка не открылась</p>
          <p className="text-xs text-gray-400 mt-1">{loadError}</p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={() => { setLoading(true); setLoadError(null); void startQuery.refetch().then(result => { if (!result.error) void refetchWorkoutDetail(); }); }} className="btn-primary text-sm">Повторить</button>
            <button type="button" onClick={goBack} className="btn-secondary text-sm">Назад</button>
          </div>
        </div>
      ) : locked ? (
        canShowResults && results
          ? <WorkoutSummary key={workoutId} workout={results}
              animateCompletion={completionMotion.current===workoutId} onCompletionMotionShown={()=>{completionMotion.current=null;}}
              clientName={[client?.first_name,client?.last_name].filter(Boolean).join(' ')}
              names={new Map([...libraryExercises,...hiddenExercises].map(item=>[item.id,item.name]))}
              onEdit={()=>setEditingScope(saveScope)}
              onHistory={id=>{
                const item=exercises.find(row=>row.id===id);
                if (item) setHistoryExercise({exerciseId:item.exerciseId,name:item.exerciseName,variationType:item.variationType});
              }}
              onDone={exitResults} nextClient={nextAfterSummary.current?.clientName} />
          : <p className="p-4 text-sm" role="status">{autosaveStatus === 'error'
            ? 'Сохранение не подтверждено. Проверьте изменения и повторите сохранение.'
            : 'Проверяем сохранение результатов…'}</p>
      ) : exercises.length === 0 ? (
        <div className="px-4 pt-12">
          {status==='completed' && <button className="btn-primary w-full mb-4" disabled={saving} onClick={async()=>{if(await saveAll(false)){setEditingScope('');window.scrollTo(0,0);}}}>Сохранить исправления</button>}
          <div className="text-center">
            <Dumbbell className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-400">Упражнений нет</p>
            <button onClick={() => setShowExercisePicker(true)} className="btn-secondary gap-2 text-sm mt-4 mx-auto">
              <Plus className="w-4 h-4" />
              Добавить упражнение
            </button>
          </div>
          <PreviousWorkoutsStrip
            clientId={activeClientId}
            excludeWorkoutId={workoutId}
            onCopyWorkout={copyPreviousWorkout}
          />
        </div>
      ) : (
        <div className="px-4 pt-4 space-y-3">
          {status === 'completed' && <p className="text-xs text-gray-900">Снимите отметку, исправьте значения и подтвердите подход снова.</p>}
          {status === 'completed' && <button className="btn-primary w-full" disabled={saving}
            onClick={async () => { if (await saveAll(false)) { setEditingScope(''); window.scrollTo(0,0); } }}>Сохранить исправления</button>}

          {status !== 'completed' && selectionMode && (
            <div className="cf-selection-bar">
              <button type="button" className="btn-ghost text-xs" onClick={() => { setSelectionMode(false); setSelectedLogicalExerciseIds(new Set()); }}>Отмена</button>
              <span className="text-xs text-gray-500">Выбрано: {selectedLogicalExerciseIds.size}</span>
              {selectedLogicalExerciseIds.size >= 2 && <button type="button" onClick={() => { void combineSelectedExercises(); setSelectionMode(false); }} disabled={autosaveStatus === 'saving'} className="btn-primary gap-1.5 text-xs">
                <Link2 className="h-4 w-4" />Объединить ({selectedLogicalExerciseIds.size})
              </button>}
            </div>
          )}

          <ExerciseComposition rows={exercises} rowKey={ex => ex.id} expandedKey={expandedExercise}
            onMove={(ex, direction) => moveExercise(ex.id, direction)} onDragEnd={saveExerciseOrder} renderRow={ex => {
            const counts = workoutProgress([ex]);
            const started = ex.sets.some(set => entered.has(ex.exerciseId + ':' + set.id));
            const state = counts.total && !counts.remaining ? 'Выполнено'
              : status === 'completed' ? counts.done ? 'Частично' : 'Пропущено'
              : counts.done || started ? 'В процессе' : 'Не начато';
            const expandedRow = exercises.find(candidate => candidate.id === expandedExercise);
            const isExpanded = expandedExercise === ex.id || Boolean(expandedRow && (
              (ex.groupId && expandedRow.groupId === ex.groupId) ||
              (ex.groupSlotId && expandedRow.groupSlotId === ex.groupSlotId)
            ));
            const logicalId = logicalExerciseId(ex);
            const selected = selectedLogicalExerciseIds.has(logicalId);
            const toggleSelection = () => setSelectedLogicalExerciseIds(current => {
              const next = new Set(current);
              if (next.has(logicalId)) next.delete(logicalId); else next.add(logicalId);
              return next;
            });

            return (
              <SwipeActionSurface key={ex.id} selected={selected}
                disabled={status === 'completed' || selectionMode}
                onDelete={status === 'completed' ? undefined : () => removeExercise(ex.id)}
                holdProps={status === 'completed' || selectionMode ? undefined : bindExerciseActions({
                  actions: [
                    { id: 'select', label: 'Выбрать', icon: <Check className="h-4 w-4" />, onSelect: () => { setSelectionMode(true); setSelectedLogicalExerciseIds(new Set([logicalId])); } },
                    { id: 'replace', label: 'Заменить', icon: <ArrowRightLeft className="h-4 w-4" />, onSelect: () => setReplacementExerciseId(ex.id) },
                    ...(ex.groupId ? [{ id: 'ungroup', label: 'Разъединить группу', icon: <Unlink2 className="h-4 w-4" />, onSelect: () => dissolveActiveExerciseGroup(ex.groupId!) }] : []),
                    { id: 'delete', label: 'Удалить', icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void removeExercise(ex.id) },
                  ],
                })}>
              <div className="cf-exercise-row" data-phase={counts.total && !counts.remaining ? "done" : status === "completed" ? "partial" : counts.done || started ? "active" : "idle"}>
                <div
                  className="cf-exercise-summary"
                  role={selectionMode ? 'checkbox' : undefined}
                  aria-checked={selectionMode ? selected : undefined}
                  tabIndex={selectionMode ? 0 : undefined}
                  onClick={selectionMode ? toggleSelection : undefined}
                  onKeyDown={selectionMode ? event => {
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleSelection(); }
                  } : undefined}
                >
                  <div className="cf-exercise-leading shrink-0">
                    {!selectionMode && <div data-drag-handle data-no-swipe className="cf-drag-handle pressable-none" aria-label="Удерживайте для перемещения">
                      <GripVertical className="w-4 h-4 pointer-events-none" />
                    </div>}
                    {selectionMode && (ex.continuationIndex ?? 0) === 0 && <span className="cf-selection-indicator" data-selected={selected} aria-hidden="true"><Check className="h-3.5 w-3.5" /></span>}
                  </div>
                  {!selectionMode&&<ExerciseMediaHeader exercise={libraryExercises.find(item=>item.id===ex.exerciseId)}/>}
                    <button type="button" data-hold-source tabIndex={selectionMode ? -1 : undefined} className="pressable-none flex-1 min-w-0 text-left py-1" aria-expanded={selectionMode ? undefined : isExpanded} onClick={selectionMode ? undefined : () => setExpandedExercise(isExpanded ? null : ex.id)}>
                    <p className="text-base font-semibold text-gray-900">{ex.exerciseName}</p>
                    {(ex.continuationIndex ?? 0) > 0 && <p className="text-[10px] text-primary-500">Продолжение замены</p>}
                    <p className="cm-phase"><MotionStatus text={state}/> · <MotionNumber value={counts.done} minChars={String(counts.total).length}/> из <MotionNumber value={counts.total} minChars={1}/></p>
                    {!isExpanded && <p className="cm-plan">{setSummary(ex)}</p>}
                    {isExpanded && <div className="text-xs text-gray-900">
                      {ex.historyState === 'found' ? <ExerciseVariationHistory type={ex.variationType} values={ex.historyVariations} />
                        : ex.historyState === 'loading' ? 'Проверяем историю…' : ex.historyState === 'empty' ? 'Ранее не выполнялось' : 'История временно недоступна'}
                    </div>}
                    {!isExpanded && ex.notes && <p className="mt-1 text-xs text-gray-500 line-clamp-1" data-no-translate>{ex.notes}</p>}
                  </button>
                </div>
                {isExpanded && <WorkoutInputFlow className="cf-workout-inputs cf-motion-reveal px-2 pb-2">
                  {ex.sets.length === 0 && (
                    <div className="rounded-lg bg-gray-50 p-3 text-center">
                      <p className="text-xs text-gray-400">Подходы не заданы. Добавьте первый подход перед выполнением.</p>
                    </div>
                  )}
                  {ex.sets.map(set => {
                    const valid = validResult(ex, set);
                    const previous = previousAtPosition({ ...set, weightUnit: ex.weightUnit, measurementType: ex.measurementType }, ex.lastPerformance);
                    const pct = set.completed && valid ? progressForSet(ex, set) : null;
                    const label = set.completed ? valid ? 'Выполнен' : 'Нет данных'
                      : status === 'completed' ? 'Пропущен'
                      : !valid ? ex.measurementType === 'time' ? 'Укажите время' : 'Нужны повторы'
                      : entered.has(ex.exerciseId + ':' + set.id) ? 'Подтвердите' : 'План';
                    return (
                      <div key={set.id} className="cf-set-row" data-completed={set.completed} data-state={set.completed ? "done" : status === "completed" ? "skipped" : !valid ? "invalid" : entered.has(ex.exerciseId + ":" + set.id) ? "entered" : "plan"}>
                        <button
                          type="button"
                          disabled={replacingExercise || (!set.completed && !valid)}
                          onClick={event => {
                            const invalid = event.currentTarget.closest('.cf-set-row')?.querySelector<HTMLInputElement>('input[aria-invalid=true]');
                            if (!set.completed && invalid) { invalid.focus(); return; }
                            void toggleComplete(ex.id, set.id, !set.completed);
                          }}
                          className="pressable flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-1"
                          aria-label={`${set.completed ? 'Снять выполнение' : 'Отметить выполненным'}, подход ${set.set_number}`}
                        >
                          <span className="cm-check"><Check aria-hidden="true" size={17} strokeWidth={3} /></span>
                          <span className="text-xs">{set.set_number}</span>
                        </button>
                        <div className="cf-set-values">
                          <div className="cf-set-numbers">
                          {set.id === ex.sets[0]?.id && <>
                            <MeasurementHeading kind="weight" weightUnit={ex.weightUnit} measurementType={ex.measurementType} hasSecondValues={ex.sets.some(s=>s.reps!==0||s.duration_seconds!=null)}
                              disabled={replacingExercise || measurementBusy || counts.done > 0} onChange={(choice, clear)=>changeMeasurement(ex.id,choice,clear)} />
                            <span aria-hidden="true" />
                            <MeasurementHeading kind="second" weightUnit={ex.weightUnit} measurementType={ex.measurementType} hasSecondValues={ex.sets.some(s=>s.reps!==0||s.duration_seconds!=null)}
                              disabled={replacingExercise || measurementBusy || counts.done > 0} onChange={(choice, clear)=>changeMeasurement(ex.id,choice,clear)} />
                          </>}
                          <ZeroClearingNumberInput
                            disabled={replacingExercise || set.completed}
                            value={displayWeight(set.weight, ex.weightUnit)}
                            onValueChange={value => updateSet(ex.id, set.id, 'weight', weightInKg(value===''?null:Number(value), ex.weightUnit))}
                            className="input-field cf-number-input text-center py-1"
                            step="0.5"
                            placeholder={ex.equipment === 'Гравитрон' ? 'Противовес' : 'Вес'}
                            aria-label={exerciseWeightLabel(ex.equipment).replace('кг',weightUnitLabel(ex.weightUnit))}
                            title={exerciseWeightLabel(ex.equipment).replace('кг',weightUnitLabel(ex.weightUnit))}
                            enterKeyHint="next"
                            data-set-input
                          />
                          <span className="shrink-0 self-center text-xs text-gray-400"><span className="hidden sm:inline">{weightUnitLabel(ex.weightUnit)} </span>x</span>
                          <ZeroClearingNumberInput
                            disabled={replacingExercise || set.completed}
                            value={measurementTypeOf(ex.measurementType)==='time' ? set.duration_seconds ?? null : set.reps}
                            onValueChange={value => updateSet(ex.id, set.id, measurementTypeOf(ex.measurementType)==='time'?'duration_seconds':'reps', measurementTypeOf(ex.measurementType)==='time'?(value===''?null:Number(value)):parseInt(value)||0)}
                            className="input-field cf-number-input text-center py-1"
                            placeholder={measurementTypeOf(ex.measurementType)==='time'?'Сек':'Повт'}
                            step={measurementTypeOf(ex.measurementType)==='time'?'any':1}
                            enterKeyHint="next"
                            data-set-input
                          />
                          </div>
                          {ex.variationType !== 'none' && (
                            <ExerciseVariationPicker type={ex.variationType} value={set.variation_value} disabled={replacingExercise || set.completed}
                              onChange={value => { void updateSet(ex.id, set.id, 'variation_value', value); }} />
                          )}
                        </div>
                        <button
                          onClick={() => void removeSetFromExercise(ex.id, set.id)}
                          className="flex items-center text-gray-300 hover:text-red-500 data-[pressed=true]:text-red-600 transition-colors"
                          aria-label="Удалить подход"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <div className="cm-caption">
                          <span>{label}{pct !== null && <span className="hidden sm:inline"> · {pct}%</span>}</span>
                          <span className="text-right" data-previous>Было {previous ? formatPerformance(previous.weight, previous.reps, previous.durationSeconds, ex.weightUnit, ex.measurementType).replace(' повт.', '') : '—'}{previous?.variation && <span> · {previous.variation === 'wide' ? 'шир.' : previous.variation === 'medium' ? 'ср.' : 'узк.'}</span>}</span>
                        </div>
                      </div>
                    );
                  })}
                  <div className="cm-actions">
                    <button type="button" className="btn-ghost gap-1 px-2 text-xs" onClick={() => setReplacementExerciseId(ex.id)}><ArrowRightLeft className="h-3.5 w-3.5" />Заменить</button>
                    <button type="button" className="btn-ghost gap-1 px-2 text-xs text-red-500" onClick={() => void removeExercise(ex.id)}><Trash2 className="h-3.5 w-3.5" /><span className="sr-only">Удалить</span></button>
                    <button type="button" className="btn-ghost text-xs text-primary-600" onClick={() => setHistoryExercise({ exerciseId: ex.exerciseId, name: ex.exerciseName, variationType: ex.variationType })}>История упражнения</button>
                  </div>
                  <div className="border-t border-gray-100 pt-2">
                    <button
                      type="button"
                      onClick={() => setCommentExerciseId(current => current === ex.id ? null : ex.id)}
                      className="pressable flex items-center gap-1.5 px-1 py-1 text-xs text-gray-400 hover:text-gray-600"
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      {ex.notes ? 'Изменить комментарий' : 'Комментарий'}
                    </button>
                    {commentExerciseId === ex.id && (
                      <textarea
                        data-no-translate
                        value={ex.notes}
                        onChange={event => updateExerciseNote(ex.id, event.target.value)}
                        disabled={replacingExercise}
                        onBlur={event => void saveExerciseNote(ex.id, event.currentTarget.value)}
                        placeholder="Комментарий к упражнению..."
                        className="input-field mt-1.5 min-h-20 resize-none text-sm"
                        rows={3}
                      />
                    )}
                  </div>
                </WorkoutInputFlow>}
                {isExpanded && <button
                  onClick={() => void addSetToExercise(ex.id)}
                  className="w-full p-3 flex items-center gap-2 justify-center text-xs text-primary-600 hover:bg-primary-50 border-t border-gray-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Добавить подход
                </button>}
              </div>
              </SwipeActionSurface>
            );
          }} />

          <button
            onClick={() => setShowExercisePicker(true)}
            className="btn-secondary w-full gap-2 text-sm border-dashed border-gray-300"
          >
            <Plus className="w-4 h-4" />
            Добавить упражнение
          </button>

          {status !== 'completed' && (
            <button
              onClick={() => setShowFinishConfirm(true)}
              disabled={saving || replacingExercise || exercises.length === 0}
              data-ready={progress.total > 0 && !progress.remaining}
              className="btn-primary cm-finish w-full py-3 gap-2"
            >
              {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Check className="w-4 h-4" />}
              Завершить тренировку
            </button>
          )}

        </div>
      )}

      <div id="workout-recovery" className="pb-6"><WorkoutConflictNotice session={editSession} durable={recoveryStored&&editSession.recoveryAvailable} local={currentSaveSnapshot()}
        onServer={async detail => {
          if (!await adoptAcknowledged(detail)) throw new Error('Saved workout could not be confirmed');
          setReplacementPending(trainerId,workoutId,false);replacementLockRef.current=false;setReplacementUncertain(false);setReplacingExercise(false);
        }}
        failed={autosaveStatus === 'error'} saving={saving} updateRequired={integrityUpgradeRequired} localRowsVisible={exercises.length>0} onExportJournal={downloadRecoveryJournal}
        onRetry={async()=>{if(replacementLockRef.current&&!await reconcileReplacementSnapshot(true))return false;return Boolean(await saveAll(false));}}
        onReviewed={async detail=>{await adoptAcknowledged(detail,'own');setReplacementPending(trainerId,workoutId,false);replacementLockRef.current=false;setReplacementUncertain(false);setReplacingExercise(false);if(!await saveAll(false))throw new Error('Reviewed workout save failed');}} /></div>
      {historyExercise && <ExerciseHistorySheet clientId={activeClientId} workoutId={workoutId} exerciseId={historyExercise.exerciseId} name={historyExercise.name} variationType={historyExercise.variationType} onClose={() => setHistoryExercise(null)} />}
      <HoldActionMenu menu={exerciseMenu} onClose={closeExerciseMenu} onChoose={chooseExerciseAction} />
      <HoldActionMenu menu={groupMenu} onClose={closeGroupMenu} onChoose={chooseGroupAction} />
      {showGroupPicker && (
        <BottomSheet
          title="Добавить в группу"
          eyebrow={`Запланированные тренировки · ${groupCandidateDate}`}
          onClose={() => setShowGroupPicker(false)}
          tall
        >
          <p className="mb-3 text-xs leading-relaxed text-gray-500">
            Выберите тренировку другого клиента. Тренировки останутся независимыми и будут сохраняться отдельно.
          </p>
          {groupCandidatesLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map(item => <div key={item} className="h-16 animate-pulse rounded-xl bg-gray-100" />)}
            </div>
          ) : groupCandidatesError ? (
            <div className="rounded-xl bg-red-50 p-4 text-sm text-red-600">
              Не удалось загрузить запланированные тренировки. Проверьте подключение и попробуйте снова.
            </div>
          ) : groupCandidates.length === 0 ? (
            <div className="rounded-xl bg-gray-50 p-5 text-center">
              <Users className="mx-auto h-7 w-7 text-gray-300" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-gray-700">Нет доступных тренировок</p>
              <p className="mt-1 text-xs text-gray-400">На выбранную дату нет другой запланированной тренировки, которую можно добавить.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {groupCandidates.map(candidate => {
                const clientName = [candidate.client?.first_name, candidate.client?.last_name].filter(Boolean).join(' ').trim() || 'Клиент';
                const time = candidate.scheduled_time?.substring(0, 5) ?? 'Без времени';
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => addWorkoutToParallelGroup(candidate)}
                    className="pressable card flex w-full items-center gap-3 p-3.5 text-left hover:bg-gray-50"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                      <UserPlus className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900">{clientName}</span>
                      <span className="block truncate text-xs text-gray-500">{candidate.name} · {time}</span>
                    </span>
                    <Plus className="h-4 w-4 shrink-0 text-primary-500" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        </BottomSheet>
      )}
      {showExercisePicker && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end cf-catalog-picker" data-compact={catalogPickerCompact(visualViewportStyle)} style={visualViewportStyle}>
          <div className="bg-white w-full max-h-full min-h-0 rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100 shrink-0 bg-white cf-catalog-picker-header">
              <div className="flex items-center justify-between mb-3 cf-catalog-picker-heading">
                <h2 className="text-base font-bold text-gray-900">Добавить упражнение</h2>
                <button onClick={() => setShowExercisePicker(false)} className="btn-ghost p-1.5" aria-label="Закрыть"><X className="w-5 h-5" /></button>
              </div>
              <CatalogPickerControls viewport={visualViewportStyle} hasFilters={catalogFilters.equipment!=='all'||catalogFilters.scope!=='all'||muscleFilter!=='all'||multiAdd} search={<div className="relative cf-motion-search">
                <Search className="cf-motion-search-icon w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={exerciseSearch}
                  onChange={event => setExerciseSearch(event.target.value)}
                  placeholder="Поиск упражнений..."
                  className="input-field pl-9"
                  autoFocus
                />
              </div>}>
              <CatalogPickerFilters {...catalogFilters} />
              <label className="mt-2 flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" checked={multiAdd} onChange={event=>setMultiAdd(event.target.checked)} />Добавлять несколько</label>
              <div className="flex gap-1.5 mt-2.5 overflow-x-auto scrollbar-hide">
                {muscleGroups.map(group => (
                  <button
                    key={group}
                    onClick={() => setMuscleFilter(group)}
                    className={`pressable shrink-0 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                      muscleFilter === group ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {group === 'all' ? 'Все' : group}
                  </button>
                ))}
              </div>
            </CatalogPickerControls>
            </div>
            <div ref={pickerScrollElement} onScroll={event=>{pickerScrollPosition.current=event.currentTarget.scrollTop;}} className="flex-1 min-h-0 overflow-y-auto overscroll-contain scroll-pb-4">
              <CatalogRows exercises={filteredExercises} query={exerciseSearch} renderItem={exercise => {
                const safety = exerciseSafetyById.get(exercise.id);
                return (
                  <ExerciseMediaRow key={exercise.id} exercise={exercise} onSelect={()=>addExerciseToWorkout(exercise)} actionProps={{className:"hover:bg-gray-50 data-[pressed=true]:bg-primary-50"}}>
<div className="flex-1 min-w-0">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="line-clamp-2 min-w-0 break-words text-sm font-medium text-gray-900">{exercise.name}</p>
                        {exercise.is_custom && <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-medium text-gray-500">Мои</span>}
                        {safety && <span title={safety.message} className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium ${safety.severity === 'avoid' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'}`}>Проверить</span>}
                      </div>
                      <p className="text-xs text-gray-400">{exercise.muscle_group} &middot; {equipmentLabels(exercise).join(", ")}</p>
                      {safety && <p className={`mt-0.5 line-clamp-1 text-[10px] ${safety.severity === 'avoid' ? 'text-red-500' : 'text-amber-600'}`}>{safety.profiles.map(profile => profile.label).join(', ')}</p>}
                    </div>
                    <PlusCircle className="w-4 h-4 text-primary-400" />
                  </ExerciseMediaRow>
                );
              }} />
              <CatalogLoadNotice state={catalogState} onRetry={retryCatalog} hasResults={filteredExercises.length>0}/>
              {catalogState==='ready' && filteredExercises.length === 0 && (
          <p className="text-sm text-gray-400">Упражнений нет</p>
              )}
              {filteredHiddenExercises.length > 0 && (
                <div className="border-t border-gray-100">
                  <button onClick={() => setShowHiddenExercises(value => !value)} className="flex w-full items-center justify-between bg-gray-50 px-4 py-3 text-sm font-medium text-gray-600">
                    <span>Скрытые упражнения ({filteredHiddenExercises.length})</span>
                    <ChevronDown data-open={showHiddenExercises} className="h-4 w-4 cf-expansion-icon" />
                  </button>
                  {showHiddenExercises && filteredHiddenExercises.map(exercise => (
                    <div key={exercise.id} className="flex items-center gap-3 border-t border-gray-50 p-3.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100"><Dumbbell className="h-4 w-4 text-gray-400" /></div>
                      <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5"><p className="truncate text-sm font-medium text-gray-700">{exercise.name}</p>{exercise.is_custom && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-medium text-gray-500">Мои</span>}</div><p className="text-xs text-gray-400">{exercise.muscle_group} &middot; {exercise.equipment}</p></div>
                      <button onClick={() => void showExercise(exercise.id)} className="btn-ghost flex items-center gap-1 px-2 py-1 text-xs text-primary-600"><Eye className="h-3.5 w-3.5" />Показать</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="shrink-0 border-t border-gray-100 bg-white p-3 cf-catalog-picker-footer">
              <button onClick={openCreateExercise} className="btn-primary w-full gap-2 text-sm">
                <PlusCircle className="h-4 w-4" />
                Создать своё упражнение
              </button>
            </div>
          </div>
        </div>
      )}
      {showCreateExercise && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-end" style={visualViewportStyle}>
          <div className="bg-white w-full max-h-full min-h-0 rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between shrink-0">
              <h2 className="text-base font-bold text-gray-900">Создать упражнение</h2>
              <button onClick={closeCreateExercise} className="btn-ghost p-1.5" aria-label="Закрыть">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div ref={createExerciseScroll.scrollerRef} onFocusCapture={createExerciseScroll.onFocusCapture} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-24 space-y-4">
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Название упражнения</label>
                <input value={newExerciseName} onChange={event => setNewExerciseName(event.target.value)} className="input-field mt-0.5" placeholder="Например: Жим гантелей сидя" autoFocus />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Категория</label>
                <select value={newExerciseCategory} onChange={event => setNewExerciseCategory(event.target.value)} className="input-field mt-0.5">
                  <option value="">Выберите категорию</option>
                  {muscleGroups.filter(group => group !== 'all').map(group => <option key={group} value={group}>{group}</option>)}
                </select>
              </div>
              <details className="cf-disclosure">
                <summary>Оборудование и дополнительные сведения</summary>
              <div className="px-3 pb-3 space-y-4">
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Оборудование</label>
                <select value={newExerciseEquipment} onChange={event => setNewExerciseEquipment(event.target.value as ExerciseEquipment)} className="input-field mt-0.5">
                  {EXERCISE_EQUIPMENT_OPTIONS.map(equipment => <option key={equipment} value={equipment}>{equipment}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Дополнительный параметр <span className="text-gray-300">(необязательно)</span></label>
                <select value={newExerciseVariationType} onChange={event => setNewExerciseVariationType(event.target.value as ExerciseVariationType)} className="input-field mt-0.5">
                  <option value="none">Нет</option>
                  {!isUpperBodyDumbbellExercise(newExerciseEquipment, newExerciseCategory) && <option value="grip_width">Хват</option>}
                  <option value="stance_width">Постановка ног</option>
                </select>
              </div>
              <SimilarExerciseField
                exerciseName={newExerciseName}
                exercises={standardExercises}
                selectedId={newExerciseSimilarId}
                selectedProfile={newExerciseSimilarityProfile}
                onChange={exercise => {
                  setNewExerciseSimilarId(exercise?.id ?? null);
                  setNewExerciseSimilarityProfile(exercise ? buildExerciseSimilarityProfile(exercise) : null);
                }}
              />
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Дополнительные заметки <span className="text-gray-300">(необязательно)</span></label>
                <textarea value={newExerciseNotes} onChange={event => setNewExerciseNotes(event.target.value)} className="input-field mt-0.5 resize-none" rows={3} placeholder="Техника выполнения, особенности..." />
              </div>
              </div>
              </details>
            </div>
            <div className="shrink-0 border-t border-gray-100 p-3">
              <button
                onClick={() => void createAndAddExercise()}
                disabled={!newExerciseName.trim() || !newExerciseCategory || creatingExercise}
                className="btn-primary w-full py-3"
              >
                {creatingExercise ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : 'Создать и добавить'}
              </button>
            </div>
          </div>
        </div>
      )}
      {showFinishConfirm && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full cf-motion-confirm-dialog">
            <h3 className="text-base font-bold text-gray-900 mb-2">Завершить тренировку?</h3>
            <p className="text-sm text-gray-500 mb-4">{progress.remaining ? 'Осталось подходов: ' + progress.remaining + '. Они будут пропущены. Сохраним только подтверждённые результаты.' : 'Все подходы выполнены.'}</p>
            <div className="flex gap-2">
              <button onClick={() => setShowFinishConfirm(false)} className="btn-secondary flex-1">Отмена</button>
              <button onClick={finishWorkout} disabled={saving} className="btn-primary flex-1">
                {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin inline-block" /> : 'Завершить'}
              </button>
            </div>
          </div>
        </div>
      )}
      {replacementWorkoutExercise && replacementSource && (
        <ExerciseReplacementModal
          source={replacementSource}
          candidates={replacementCandidates}
          catalogState={catalogState} retryCatalog={retryCatalog}
          onClose={() => setReplacementExerciseId(null)}
          onSelect={chooseExerciseReplacement}
        />
      )}
      {pendingReplacement && (() => {
        const current = exercises.find(exercise => exercise.id === pendingReplacement.workoutExerciseId);
        const remainingCount = current?.sets.filter(set => !set.completed).length ?? 0;
        // Splitting renumbers completed rows on the server. Keep gaps intact.
        const hasGap = current?.sets.filter(set => set.completed).some((set, index) => set.set_number !== index + 1);
        const split = remainingCount > 0 && !hasGap;
        return (
          <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4">

            <div className="bg-white rounded-xl p-5 max-w-sm w-full">
              <h3 className="text-base font-bold text-gray-900">Есть выполненные подходы</h3>
              <p className="text-sm text-gray-500 mt-2">
                Выполненные подходы останутся у «{current?.exerciseName}». Как заменить упражнение на «{pendingReplacement.replacement.name}»?
              </p>
              <div className="space-y-2 mt-4">
                {hasGap && <p className="text-sm text-gray-700">Между подходами есть пропуск. Чтобы сохранить исходные номера, продолжите в отдельном упражнении.</p>}
                {split && <button
                  onClick={() => void replaceRemainingSets(pendingReplacement.workoutExerciseId, pendingReplacement.replacement)}
                  disabled={replacingExercise}
                  className="btn-primary w-full py-2.5"
                >
                  Заменить оставшиеся{remainingCount > 0 ? ` (${remainingCount})` : ''}
                </button>}
                {!split && <button className="btn-secondary w-full" onClick={() => {
                  const existing = exercises.find(row => row.exerciseId === pendingReplacement.replacement.id);
                  setPendingReplacement(null);
                  if (existing) setExpandedExercise(existing.id);
                  else void addExerciseToWorkout(pendingReplacement.replacement, remainingCount || 1);
                }}>{exercises.some(row=>row.exerciseId===pendingReplacement.replacement.id)?'Открыть':'Добавить отдельно'} «{pendingReplacement.replacement.name}»</button>}
                <button onClick={() => setPendingReplacement(null)} disabled={replacingExercise} className="btn-ghost w-full py-2">Отмена</button>
              </div>
              <p className="text-xs text-gray-700 mt-3">Подтверждённые результаты останутся в исходном упражнении.{!split?' Добавление нового упражнения не заменяет и не удаляет выполненное.':''}</p>
            </div>
          </div>
        );
      })()}
      {/* Edit Workout Modal */}
      {showEditWorkout && (
        <BottomSheet title="Редактировать тренировку" onClose={() => setShowEditWorkout(false)}>
            <div className="space-y-3 pb-2">
              <WorkoutMetaEditor name={editWorkoutName} onNameChange={setEditWorkoutName}
                date={editWorkoutDate} onDateChange={setEditWorkoutDate}
                time={editWorkoutTime} onTimeChange={setEditWorkoutTime} />
              <div className="flex justify-end">
              <button onClick={saveWorkoutMeta} className="btn-primary px-5">
                Сохранить
              </button>
              </div>
            </div>
        </BottomSheet>
      )}
    </div></fieldset>
  );
}
