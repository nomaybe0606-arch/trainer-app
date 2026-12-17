import PlannedSetsEditor from './PlannedSetsEditor';
import Dumbbell from './CoachModeDumbbellIcon';
import {usePublishAiContext,useAiDomainUpdates} from '../lib/aiWorkspaceContext';
import {draftSlots} from '../lib/draftSlots';
import DraftArchiveButton from './DraftArchiveButton';
import {WorkoutEditSession,type WorkoutEditState} from '../lib/workoutEditSession';
import {readWorkoutEditSnapshot,resolveWorkoutPending} from '../lib/workoutService';
import { builderDraftKey, clearBuilderDraft, loadBuilderDraft, storeBuilderDraft } from '../lib/builderDraftRecovery';
import { useState, useMemo, useEffect, useRef, useCallback, useSyncExternalStore } from 'react';
import { useAndroidBack } from '../lib/useAndroidBack';
import { ArrowLeft, Plus, Search, X, GripVertical, Trash2, Copy, Clock, Save, AlertCircle, PlusCircle, History, Pencil, Eye, EyeOff, ChevronDown, ChevronUp, CalendarClock, ArrowRightLeft, Link2, Unlink2, Check, Star } from 'lucide-react';
import {
  clientWorkoutsQueryKey,
  dashboardDayWorkoutsQueryKey,
  dashboardMonthWorkoutsQueryKey,
  scheduleSlotsQueryKey,
  useExercises,
  useFavoriteExercises,
  useTemplates,
  useClient,
  useClients,
} from '../lib/hooks';
import { supabase, ensureTrainerProfile, getTrainerId, captureTrainerIdentity, isTrainerIdentityCurrent } from '../lib/supabase';
import { EXERCISE_EQUIPMENT_OPTIONS, type Exercise, type ExerciseEquipment, type ExerciseSimilarityProfile, type ExerciseVariationType, type WorkoutTemplate } from '../lib/types';
import type { Screen } from '../lib/types';
import { clientTemplateNameExists, createWorkoutTemplate, deleteWorkoutTemplate } from '../lib/templateService';
import { deleteWorkoutCompletely, saveWorkoutPlan } from '../lib/workoutService';
import TimeWheelField from './TimeWheelField';
import ZeroClearingNumberInput from './ZeroClearingNumberInput';
import WorkoutInputFlow from './WorkoutInputFlow';
import MeasurementHeading, { type MeasurementChoice } from './MeasurementHeading';
import { displayWeight, formatPerformance, formatWeight, measurementTypeOf, recommendedMeasurement, secondLabel, weightInKg, weightUnitLabel, weightUnitOf, type ExerciseMeasurement } from '../lib/exerciseMeasurements';
import ExerciseVariationHistory from './ExerciseVariationHistory';
import DatePickerField from './DatePickerField';
import { useKeyboardAwareSheetScroll, useVisualViewportStyle } from '../lib/useVisualViewportStyle';
import ExerciseComposition from './ExerciseComposition';
import PerformanceTrend from './PerformanceTrend';
import { exerciseWeightLabel } from '../lib/progression';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { inferExercisePattern } from '../lib/exerciseMetadata';
import { assessExerciseForLimitations } from '../lib/exerciseSafety';
import { searchExerciseCatalog } from '../lib/exerciseSearch';
import { orderExerciseCategories } from '../lib/exerciseCategoryOrder';
import { reconcileRescheduledWorkouts } from '../lib/workoutCache';
import TemplateHoldPreview from './TemplateHoldPreview';
import { useTemplateHoldPreview } from '../lib/useTemplateHoldPreview';
import ExerciseReplacementModal from './ExerciseReplacementModal';
import { replaceExercisePreservingPlan } from '../lib/exerciseReplacement';
import PreviousWorkoutsStrip from './PreviousWorkoutsStrip';
import { loadExerciseHistory, loadLatestExercisePerformances, type ClientExerciseHistoryItem } from '../lib/exerciseHistoryService';
import SimilarExerciseField from './SimilarExerciseField';
import { buildExerciseSimilarityProfile } from '../lib/exerciseSimilarity';
import { workoutDetailQueryKey, workoutDetailQueryOptions } from '../lib/workoutDetail';
import HoldActionMenu from './HoldActionMenu';
import { useHoldActionMenu } from '../lib/useHoldActionMenu';
import type { PreviousWorkoutPlan } from '../lib/previousWorkoutCopy';
import { copiedWorkoutExercisePlan, updatePlannedSets, type WorkoutCopyMode } from '../lib/workoutCopy';
import { dissolveExerciseGroup, dissolveSingletonGroups, moveLogicalBlock, normalizeExerciseGroupOrders } from '../lib/exerciseGroups';
import SwipeActionSurface from './SwipeActionSurface';
import { orderCatalogForFavorites } from '../lib/personalization';
import { hasProPersonalization } from '../lib/subscriptionConfig';
import ProFeatureNotice from './ProFeatureNotice';

export interface WorkoutEntry extends ExerciseMeasurement {
  measurementClearConfirmed?: boolean;
  copySources?: string[];
  hasPerformedSets?: boolean;
  tempId: string;
  workoutExerciseId?: string;
  exercise: Exercise;
  sets: number;
  reps: number;
  rpe: number | null;
  rest: number;
  weight: number | null;
  groupId?: string | null;
  groupSlotId?: string | null;
  groupOrder?: number | null;
  continuationIndex?: number;
  roundOffset?: number;
}

const isUpperBodyDumbbellExercise = (equipment: ExerciseEquipment, muscleGroup: string) =>
  equipment === 'Гантели' && !['Ноги', 'Ягодичные', 'Приводящие', 'Икры', 'Бицепс бедра', 'Квадрицепс'].includes(muscleGroup);

interface AvailableScheduleSlot {
  id: string;
  date: string;
  time: string;
}

export interface WorkoutBuilderDraft {
  editState?: WorkoutEditState;
  serverUpdatedAt?: string | null;
  selectedClientId: string;
  workoutName: string;
  workoutDate: string;
  workoutTime: string;
  entries: WorkoutEntry[];
  templateName: string;
  dirty: boolean;
  expanded: string | null;
}

interface Props {
  clientId?: string;
  workoutId?: string;
  templateId?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  returnTo?: Screen;
  initialDraft?: WorkoutBuilderDraft;
  onDraftChange?: (draft: WorkoutBuilderDraft) => void;
  onDraftClear?: () => void;
  onNavigate: (screen: Screen, data?: Record<string, string>) => void;
}

const READY_TEMPLATE_FALLBACKS: Record<string, { ids: string[]; names: string[] }> = {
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

export default function WorkoutBuilder({ clientId, workoutId, templateId, scheduledDate, scheduledTime, returnTo, initialDraft, onDraftChange, onDraftClear, onNavigate }: Props) {
  const trainerId = getTrainerId();
  const retainedDraftKey = builderDraftKey(trainerId, [clientId,workoutId,templateId,scheduledDate,scheduledTime]);
  const [draftAtMount] = useState(() => initialDraft ?? loadBuilderDraft(retainedDraftKey));
  const [editSession]=useState(()=>new WorkoutEditSession(trainerId,workoutId??null,draftAtMount?.editState));
  const editRevision=useSyncExternalStore(editSession.subscribe,editSession.getSnapshot);
  const savingRef=useRef(false);
  const mountedRef=useRef(true);
  useEffect(()=>{mountedRef.current=true;return()=>{mountedRef.current=false;};},[]);
  const [draftStored, setDraftStored] = useState(true);
  const queryClient = useQueryClient();
  const restoredDraft = useRef(Boolean(draftAtMount));
  const entriesRef = useRef<WorkoutEntry[]>(draftAtMount?.entries ?? []);
  const dirtyRef = useRef(draftAtMount?.dirty ?? false);
  const builderRevisionRef = useRef(0);
  const entryEditsRevisionRef = useRef(0);
  const workoutLoadEntryRevisionRef = useRef(0);
  const workoutUpdatedAtRef = useRef<string | null>(draftAtMount?.serverUpdatedAt ?? null);
  const originalWorkoutDateRef = useRef<string | null>(scheduledDate ?? null);
  const templateApplyRequestRef = useRef(0);
  const [selectedClientId, setSelectedClientId] = useState(draftAtMount?.selectedClientId ?? clientId ?? '');
  const activeClientId = clientId ?? (selectedClientId || undefined);
  const { client } = useClient(activeClientId ?? null);
  const { clients } = useClients();
  const { exercises, hiddenExercises, reload: reloadExercises, hideExercise, showExercise } = useExercises();
  const { favoriteIds, toggleFavorite, error: favoriteLoadError } = useFavoriteExercises();
  const isPro = hasProPersonalization(trainerId);
  const [showProNotice, setShowProNotice] = useState(false);
  const [favoriteError, setFavoriteError] = useState('');
  const { templates, reload: reloadTemplates } = useTemplates();
  const workoutDetailQuery = useQuery({
    ...workoutDetailQueryOptions(trainerId, workoutId ?? ''),
    enabled: Boolean(workoutId) && !restoredDraft.current,
  });
  const { data: scheduleSlots = [], error: scheduleSlotsError, isLoading: scheduleSlotsLoading } = useQuery({
    queryKey: scheduleSlotsQueryKey(trainerId, activeClientId ?? ''),
    enabled: Boolean(activeClientId),
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workouts')
        .select('id, scheduled_date, scheduled_time, template_id, workout_exercises(id)')
        .eq('trainer_id', trainerId)
        .eq('client_id', activeClientId!)
        .in('status', ['draft', 'scheduled'])
        .not('scheduled_date', 'is', null)
        .not('scheduled_time', 'is', null)
        .order('scheduled_date', { ascending: true })
        .order('scheduled_time', { ascending: true })
        .limit(30);
      if (error) throw error;
      return (data ?? [])
        .filter(row => row.template_id === null && (row.workout_exercises ?? []).length === 0)
        .map(row => ({
          id: row.id,
          date: row.scheduled_date as string,
          time: (row.scheduled_time as string).substring(0, 5),
        }));
    },
  });
  const availableScheduleSlots = useMemo(
    () => scheduleSlots.filter(slot => slot.id !== workoutId),
    [scheduleSlots, workoutId],
  );
  const { preview: templatePreview, bindTemplatePress } = useTemplateHoldPreview();
  const { menu: scheduleActionMenu, bindHoldActions: bindScheduleActions, closeMenu: closeScheduleActions, chooseAction: chooseScheduleAction } = useHoldActionMenu();
  const { menu: exerciseActionMenu, bindHoldActions: bindExerciseActions, closeMenu: closeExerciseActions, chooseAction: chooseExerciseAction } = useHoldActionMenu();
  const [workoutName, setWorkoutName] = useState(draftAtMount?.workoutName ?? '');
  const [workoutDate, setWorkoutDate] = useState(draftAtMount?.workoutDate ?? scheduledDate ?? '');
  const [workoutTime, setWorkoutTime] = useState(draftAtMount?.workoutTime ?? (scheduledTime ? scheduledTime.substring(0, 5) : ''));
  const [selectedTemplateId, setSelectedTemplateId] = useState(templateId ?? '');
  const [entries, setEntries] = useState<WorkoutEntry[]>(draftAtMount?.entries ?? []);
  const [showExPicker, setShowExPicker] = useState(false);
  const [showTplPicker, setShowTplPicker] = useState(false);
  const [tplTab, setTplTab] = useState<'ready' | 'my' | 'clients'>('ready');
  const [deleteTemplateId, setDeleteTemplateId] = useState<string | null>(null);
  const [showNewExercise, setShowNewExercise] = useState(false);
  const visualViewportStyle = useVisualViewportStyle(showExPicker || showNewExercise);
  const createExerciseScroll = useKeyboardAwareSheetScroll(showNewExercise);
  const [search, setSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState('all');
  const [showHiddenExercises, setShowHiddenExercises] = useState(false);
  useEffect(() => {
    if (showExPicker) return;
    setSearch('');
    setMuscleFilter('all');
    setShowHiddenExercises(false);
  }, [showExPicker]);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(draftAtMount?.expanded ?? null);
  const [replacementEntryId, setReplacementEntryId] = useState<string | null>(null);
  const [showSaveAsTemplate, setShowSaveAsTemplate] = useState(false);
  const [templateName, setTemplateName] = useState(draftAtMount?.templateName ?? '');
  const [templateNameError, setTemplateNameError] = useState('');
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [dirty, setDirty] = useState(draftAtMount?.dirty ?? false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(new Set());
  const [historyByExercise, setHistoryByExercise] = useState<Record<string, ClientExerciseHistoryItem[]>>({});
  const historyTargets = [...new Map(entries.map(entry => [entry.exercise.id, { id: entry.exercise.id, name: entry.exercise.name }])).values()];
  const historyTargetsKey = historyTargets.map(target => target.id).sort().join(',');
  const { data: latestByExercise = {} } = useQuery({
    queryKey: ['builder-latest-exercise-performance', trainerId, activeClientId, workoutId, historyTargetsKey],
    enabled: Boolean(activeClientId && historyTargetsKey),
    queryFn: () => loadLatestExercisePerformances({ clientId: activeClientId!, targets: historyTargets, excludeWorkoutId: workoutId }),
    staleTime: 60_000,
    retry: false,
  });
  const [historyNextPage, setHistoryNextPage] = useState<Record<string, number | null>>({});
  const [historyLoadingId, setHistoryLoadingId] = useState<string | null>(null);
  const [historyErrorId, setHistoryErrorId] = useState<string | null>(null);
  const [scheduleSlotToDelete, setScheduleSlotToDelete] = useState<AvailableScheduleSlot | null>(null);

  // New exercise form
  const [newExName, setNewExName] = useState('');
  const [newExCategory, setNewExCategory] = useState('');
  const [newExEquipment, setNewExEquipment] = useState<ExerciseEquipment>('Без оборудования');
  const [newExVariationType, setNewExVariationType] = useState<ExerciseVariationType>('none');
  const [newExNotes, setNewExNotes] = useState('');
  const [newExSimilarId, setNewExSimilarId] = useState<string | null>(null);
  const [newExSimilarityProfile, setNewExSimilarityProfile] = useState<ExerciseSimilarityProfile | null>(null);
  const [addingEx, setAddingEx] = useState(false);
  const [editingExercise, setEditingExercise] = useState<Exercise | null>(null);
  const backScreen = returnTo ?? (activeClientId ? 'client' : 'workout-builder');
  const showBackButton = Boolean(returnTo || clientId || workoutId || templateId);
  const draftNow=():WorkoutBuilderDraft=>({editState:editSession.serialize(),serverUpdatedAt:workoutUpdatedAtRef.current,selectedClientId,workoutName,workoutDate,workoutTime,entries:entriesRef.current,templateName,dirty:true,expanded});
  editSession.retain=state=>storeBuilderDraft(retainedDraftKey,{...draftNow(),editState:state});
  const markDirty = () => {
    builderRevisionRef.current += 1;
    dirtyRef.current = true;
    setDirty(true);
  };

  const markEntriesDirty = () => {
    entryEditsRevisionRef.current += 1;
    markDirty();
  };

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  usePublishAiContext(trainerId,{screen:'builder',clientId:activeClientId,workoutId:workoutId??undefined,date:workoutDate||undefined,time:workoutTime||undefined,editorDirty:dirty||saving});
  const replacementEntry = entries.find(entry => entry.tempId === replacementEntryId) ?? null;
  const replacementCandidates = useMemo(() => {
    const usedExerciseIds = new Set(entries.filter(entry => entry.tempId !== replacementEntryId).map(entry => entry.exercise.id));
    return exercises.filter(exercise => !usedExerciseIds.has(exercise.id));
  }, [entries, exercises, replacementEntryId]);
  const standardExercises = useMemo(() => [...exercises, ...hiddenExercises].filter(exercise => !exercise.is_custom), [exercises, hiddenExercises]);
  const logicalEntryId = useCallback((entry: WorkoutEntry) => entry.groupSlotId ?? entry.tempId, []);

  const replaceBuilderExercise = (exercise: Exercise) => {
    if (!replacementEntryId) return;
    setEntries(current => current.map(entry => entry.tempId === replacementEntryId
      ? {...replaceExercisePreservingPlan(entry, exercise),copySources:undefined,initialSets:entry.initialSets?.map(set=>({...set,variation_value:entry.exercise.variation_type===exercise.variation_type?set.variation_value:null}))}
      : entry));
    markEntriesDirty();
    setReplacementEntryId(null);
  };

  const deleteScheduleSlot = async () => {
    if (!scheduleSlotToDelete) return;
    const id = scheduleSlotToDelete.id;
    try {
      await deleteWorkoutCompletely(id);
      setScheduleSlotToDelete(null);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: workoutDetailQueryKey(trainerId, id),
          exact: true,
          refetchType: 'none',
        }),
        queryClient.invalidateQueries({
          queryKey: scheduleSlotsQueryKey(trainerId, activeClientId ?? ''),
          exact: true,
        }),
        queryClient.invalidateQueries({
          queryKey: clientWorkoutsQueryKey(trainerId, activeClientId ?? ''),
          exact: true,
        }),
        queryClient.invalidateQueries({
          queryKey: dashboardDayWorkoutsQueryKey(trainerId, scheduleSlotToDelete.date),
          exact: true,
        }),
        queryClient.invalidateQueries({
          queryKey: dashboardMonthWorkoutsQueryKey(trainerId, scheduleSlotToDelete.date.slice(0, 7)),
          exact: true,
        }),
      ]);
    } catch (error) {
      console.error('Delete client schedule slot error:', error);
      alert('Не удалось удалить запись. Попробуйте ещё раз.');
    }
  };

  const resetBuilderDraft = () => {
    onDraftClear?.();
    setEntries([]);
    setWorkoutName('');
    workoutUpdatedAtRef.current = null;
    setWorkoutDate(scheduledDate ?? '');
    setWorkoutTime(scheduledTime ? scheduledTime.substring(0, 5) : '');
    setSelectedTemplateId('');
    setTemplateName('');
    setTemplateNameError('');
    setShowSaveAsTemplate(false);
    dirtyRef.current = false;
    setDirty(false);
    setExpanded(null);
  };

  useEffect(() => {
    if (restoredDraft.current) return;
    setSelectedClientId(clientId ?? '');
  }, [clientId]);

  useEffect(() => {
    if (scheduleSlotsError) {
      console.error('Load available client schedule slots error:', scheduleSlotsError);
    }
  }, [scheduleSlotsError]);

  useEffect(() => {
    const hasDraftContent = Boolean(
      workoutName ||
      workoutDate ||
      workoutTime ||
      entries.length > 0 ||
      templateName ||
      dirty ||
      (!clientId && selectedClientId)
    );

    if (!hasDraftContent) {
      if (trainerId) setDraftStored(clearBuilderDraft(retainedDraftKey));
      onDraftClear?.();
      return;
    }

    const draft: WorkoutBuilderDraft = {
      editState:editSession.serialize(), serverUpdatedAt: workoutUpdatedAtRef.current,
      selectedClientId,
      workoutName,
      workoutDate,
      workoutTime,
      entries,
      templateName,
      dirty,
      expanded,
    };
    if (trainerId) setDraftStored(storeBuilderDraft(retainedDraftKey, draft));
    onDraftChange?.(draft);
  }, [clientId, dirty, entries, expanded, onDraftChange, onDraftClear, selectedClientId, templateName, workoutDate, workoutName, workoutTime, retainedDraftKey, trainerId, editRevision, editSession]);

  const muscleGroups = useMemo(() => orderExerciseCategories(
    [...exercises, ...hiddenExercises].map(exercise => exercise.muscle_group),
  ), [exercises, hiddenExercises]);

  const exerciseCategoryOptions = useMemo(
    () => muscleGroups.filter(group => group !== 'all'),
    [muscleGroups]
  );

  const filtered = useMemo(() => orderCatalogForFavorites(searchExerciseCatalog(
    exercises.filter(exercise => muscleFilter === 'all' || exercise.muscle_group === muscleFilter),
    search,
  ), isPro ? favoriteIds : new Set<string>(), search), [exercises, favoriteIds, isPro, search, muscleFilter]);
  const favoriteQuickAccess = useMemo(() =>
    !search.trim() && isPro ? filtered.filter(exercise => favoriteIds.has(exercise.id)).slice(0, 6) : [],
    [favoriteIds, filtered, isPro, search]);
  const handleFavoriteClick = (exerciseId: string) => {
    if (!isPro) { setShowProNotice(true); return; }
    setFavoriteError('');
    void toggleFavorite(exerciseId).catch(() => setFavoriteError('Не удалось сохранить избранное. Попробуйте ещё раз.'));
  };
  const filteredHiddenExercises = useMemo(() => hiddenExercises.filter(exercise =>
    muscleFilter === 'all' || exercise.muscle_group === muscleFilter
  ), [hiddenExercises, muscleFilter]);
  const exerciseSafetyById = useMemo(() => new Map(
    [...exercises, ...hiddenExercises].map(exercise => [
      exercise.id,
      assessExerciseForLimitations(exercise, client?.limitations ?? ''),
    ])
  ), [client?.limitations, exercises, hiddenExercises]);

  useEffect(() => {
    setHistoryByExercise({});
    setHistoryNextPage({});
    setHistoryErrorId(null);
  }, [trainerId, activeClientId, workoutId]);

  const historyScope = `${trainerId}:${activeClientId ?? ''}:${workoutId ?? ''}`;
  const historyCacheKey = (id: string) => `${historyScope}:${id}`;
  const historyScopeRef = useRef(historyScope);
  historyScopeRef.current = historyScope;
  const historyRequestRef = useRef(0);
  useEffect(() => {
    historyRequestRef.current += 1;
    setHistoryLoadingId(null);
    return () => { historyRequestRef.current += 1; };
  }, [historyScope]);

  const expandedEntry = entries.find(entry => entry.tempId === expanded);
  const fetchExerciseHistoryPage = useCallback(async (exerciseId: string, page: number) => {
    if (!activeClientId || historyLoadingId) return;
    const scope = historyScopeRef.current;
    const cacheKey = `${scope}:${exerciseId}`;
    const request = ++historyRequestRef.current;
    const isCurrent = () => scope === historyScopeRef.current && request === historyRequestRef.current;
    setHistoryLoadingId(exerciseId);
    setHistoryErrorId(null);
    try {
      const result = await loadExerciseHistory({
        clientId: activeClientId,
        exerciseId,
        excludeWorkoutId: workoutId,
        page,
      });
      if (!isCurrent()) return;
      setHistoryByExercise(current => ({
        ...current,
        [cacheKey]: page === 0 ? result.items : [...(current[cacheKey] ?? []), ...result.items],
      }));
      setHistoryNextPage(current => ({ ...current, [cacheKey]: result.nextPage }));
    } catch (error) {
      if (!isCurrent()) return;
      console.error('Load exercise history error:', error);
      setHistoryErrorId(exerciseId);
    } finally {
      if (isCurrent()) setHistoryLoadingId(null);
    }
  }, [activeClientId, historyLoadingId, workoutId]);

  useEffect(() => {
    const exerciseId = expandedEntry?.exercise.id;
    if (!exerciseId || !activeClientId || historyByExercise[`${historyScope}:${exerciseId}`] !== undefined) return;
    if (historyErrorId !== exerciseId) void fetchExerciseHistoryPage(exerciseId, 0);
  }, [activeClientId, expandedEntry?.exercise.id, fetchExerciseHistoryPage, historyByExercise, historyErrorId, historyScope]);

  // Reset the editor once when the route changes; cached detail is applied below.
  useEffect(() => {
    if (restoredDraft.current) return;
    workoutLoadEntryRevisionRef.current = entryEditsRevisionRef.current;
    setEntries([]);
    entriesRef.current = [];
    setWorkoutName('');
    workoutUpdatedAtRef.current = null;
    setWorkoutDate(scheduledDate ?? '');
    setWorkoutTime(scheduledTime ? scheduledTime.substring(0, 5) : '');
    setTemplateName('');
    setTemplateNameError('');
    dirtyRef.current = false;
    setDirty(false);
  }, [workoutId, scheduledDate, scheduledTime]);

  useEffect(() => {
    if (restoredDraft.current || !workoutId || !workoutDetailQuery.isSuccess) return;
    if (dirtyRef.current || entryEditsRevisionRef.current !== workoutLoadEntryRevisionRef.current) return;
    const workout = workoutDetailQuery.data;
    if (!workout) return;

    editSession.initialize(workout);
    setWorkoutName(workout.name);
    workoutUpdatedAtRef.current = workout.updated_at;
    originalWorkoutDateRef.current = workout.scheduled_date;
    setSelectedTemplateId(workout.template_id ?? '');
    if (scheduledDate === undefined) setWorkoutDate(workout.scheduled_date ?? '');
    if (scheduledTime === undefined) setWorkoutTime(workout.scheduled_time?.substring(0, 5) ?? '');

    const loadedEntries = workout.workout_exercises.map(exercise => ({
      tempId: crypto.randomUUID(),
      workoutExerciseId: exercise.id,
      hasPerformedSets:exercise.workout_exercise_sets.some(s=>s.completed),
      initialSets:exercise.workout_exercise_sets.slice().sort((a,b)=>a.set_number-b.set_number).map(s=>({weight:s.weight==null?null:Number(s.weight),reps:s.reps,duration_seconds:s.duration_seconds??null,rpe:s.rpe==null?null:Number(s.rpe),variation_value:s.variation_value})),
      exercise: exercise.exercise!,
      sets: exercise.prescribed_sets,
      reps: exercise.prescribed_reps,
      rpe: exercise.prescribed_rpe,
      rest: exercise.rest_seconds,
      weight: exercise.prescribed_weight ?? null,
      weightUnit: weightUnitOf(exercise.weight_unit), measurementType: measurementTypeOf(exercise.measurement_type), durationSeconds: exercise.prescribed_duration_seconds ?? null,
      groupId: exercise.group_slot?.group_id ?? null,
      groupSlotId: exercise.group_slot_id,
      groupOrder: exercise.group_slot?.position ?? null,
      continuationIndex: exercise.continuation_index ?? 0,
      roundOffset: exercise.round_offset ?? 0,
    }));
    entriesRef.current = loadedEntries;
    setEntries(loadedEntries);
  }, [scheduledDate, scheduledTime, workoutDetailQuery.data, workoutDetailQuery.isSuccess, workoutId, editSession]);

  const addExercise = (exercise: Exercise) => {
    const mode = recommendedMeasurement(exercise.name);
    setEntries(prev => [...prev, { tempId: crypto.randomUUID(), exercise, sets: 3, reps: mode==='time'?0:10, rpe: null, rest: 90, weight: null, weightUnit:'kg', measurementType:mode, durationSeconds:null }]);
    markEntriesDirty();
    setShowExPicker(false);
    setSearch('');
  };

  const changeEntryMeasurement = (id: string, choice: MeasurementChoice, clear: boolean) => {
    if (savingRef.current) return;
    markEntriesDirty();
    setEntries(current => current.map(entry => entry.tempId === id ? {
      ...entry, ...choice,
      ...(measurementTypeOf(entry.measurementType)!==choice.measurementType ? {reps:0,durationSeconds:null,initialSets:entry.initialSets?.map(set=>({...set,reps:0,duration_seconds:null})),measurementClearConfirmed:entry.measurementClearConfirmed||clear} : {}),
    } : entry));
  };

  const removeEntry = (tempId: string) => {
    const target = entriesRef.current.find(entry => entry.tempId === tempId);
    if (!target) return;
    const logicalId = logicalEntryId(target);
    markEntriesDirty();
    setEntries(prev => dissolveSingletonGroups(prev.filter(entry => logicalEntryId(entry) !== logicalId)));
    setSelectedEntryIds(current => { const next = new Set(current); next.delete(logicalId); return next; });
  };

  const moveEntry = (tempId: string, dir: 'up' | 'down') => setEntries(prev => {
    const idx = prev.findIndex(e => e.tempId === tempId);
    if (idx < 0) return prev;
    const next = moveLogicalBlock(prev, idx, dir);
    if (next === prev) return prev;
    markEntriesDirty();
    return next;
  });

  const combineSelectedEntries = () => {
    const selectedLogicalIds = [...selectedEntryIds];
    if (selectedLogicalIds.length < 2) return;
    const groupId = crypto.randomUUID();
    setEntries(current => {
      const orderedLogicalIds = current
        .map(logicalEntryId)
        .filter((id, index, all) => selectedEntryIds.has(id) && all.indexOf(id) === index);
      if (orderedLogicalIds.length < 2) return current;
      const selectedSet = new Set(orderedLogicalIds);
      const firstSelectedIndex = current.findIndex(entry => selectedSet.has(logicalEntryId(entry)));
      const insertAt = current.slice(0, firstSelectedIndex)
        .filter(entry => !selectedSet.has(logicalEntryId(entry))).length;
      const grouped = orderedLogicalIds.flatMap((logicalId, groupOrder) => {
        const segments = current.filter(entry => logicalEntryId(entry) === logicalId);
        const groupSlotId = segments[0]?.groupSlotId ?? crypto.randomUUID();
        return segments.map(entry => ({ ...entry, groupId, groupSlotId, groupOrder }));
      });
      const rest = normalizeExerciseGroupOrders(dissolveSingletonGroups(
        current.filter(entry => !selectedSet.has(logicalEntryId(entry))),
      ));
      rest.splice(insertAt, 0, ...grouped);
      return rest;
    });
    setSelectedEntryIds(new Set());
    markEntriesDirty();
  };

  const dissolveGroup = (groupId: string) => {
    setEntries(current => dissolveExerciseGroup(current, groupId));
    markEntriesDirty();
  };

  const updateEntry = (tempId: string, field: keyof WorkoutEntry, value: WorkoutEntry[keyof WorkoutEntry]) => {
    markEntriesDirty();
    setEntries(prev => prev.map(e => e.tempId === tempId ? { ...e, [field]: value, initialSets:updatePlannedSets(e,field,value) } : e));
  };

  const applyPreviousValues=(entry:WorkoutEntry)=>{
    const history=latestByExercise[entry.exercise.id];
    const match=history&&[history,...(history.comparisonHistory??[])].find(h=>weightUnitOf(h.weightUnit)===weightUnitOf(entry.weightUnit)&&measurementTypeOf(h.measurementType)===measurementTypeOf(entry.measurementType)&&new Set(h.performedSets.map(s=>s.sourceExerciseId)).size<=1);
    if(!match||entry.hasPerformedSets)return;
    if(!window.confirm('Заменить показатели этого упражнения предыдущими выполненными подходами?'))return;
    const initialSets=match.performedSets.map(set=>({weight:set.weight,reps:set.reps,duration_seconds:set.durationSeconds,rpe:entry.rpe,variation_value:set.variation??null}));
    markEntriesDirty();setEntries(current=>current.map(e=>e.tempId===entry.tempId?{...e,sets:initialSets.length,initialSets,weight:initialSets[0]?.weight??null,reps:initialSets[0]?.reps??0,durationSeconds:initialSets[0]?.duration_seconds??null,copySources:initialSets.map(()=>'actual')}:e));
  };
  const createFallbackEntries = (template: WorkoutTemplate) => {
    const key = template.name.toLowerCase();
    const fallback = READY_TEMPLATE_FALLBACKS[key] ?? READY_TEMPLATE_FALLBACKS[template.category.toLowerCase()];
    if (!fallback) return [];
    return fallback.ids
      .map((id, index) => (
        exercises.find(exercise => exercise.id === id) ??
        exercises.find(exercise => exercise.name.toLowerCase() === fallback.names[index]?.toLowerCase())
      ))
      .filter((exercise): exercise is Exercise => Boolean(exercise))
      .map(exercise => ({
        tempId: crypto.randomUUID(),
        exercise,
        sets: 0,
        reps: 0,
        rpe: null,
        rest: 0,
        weight: null,
      }));
  };

  const applyTemplate = async (template: WorkoutTemplate) => {
    const requestId = ++templateApplyRequestRef.current;
    const entryEditsRevision = entryEditsRevisionRef.current;
    const { data: te, error } = await supabase.from('workout_template_exercises')
      .select('*, exercise:exercise_library(*)').eq('template_id', template.id).order('order_index');
    if (templateApplyRequestRef.current !== requestId || entryEditsRevisionRef.current !== entryEditsRevision) return;
    if (error) {
      console.warn('Load template exercises error, using fallback if possible:', error);
    }

    const runtimeGroupIds = new Map<string, string>();
    ((te as any[]) ?? []).forEach(t => {
      if (t.group_id && !runtimeGroupIds.has(t.group_id)) runtimeGroupIds.set(t.group_id, crypto.randomUUID());
    });
    const templateEntries = ((te as any[]) ?? [])
      .filter(t => t.exercise)
      .map((t: any) => ({
        tempId: crypto.randomUUID(),
        exercise: t.exercise,
        sets: Number(t.target_sets) || 0,
        reps: Number(t.target_reps) || 0,
        rpe: t.target_rpe ?? null,
        rest: Number(t.rest_seconds) || 0,
        weight: t.target_weight ?? null,
        weightUnit: weightUnitOf(t.weight_unit), measurementType: measurementTypeOf(t.measurement_type), durationSeconds: t.target_duration_seconds ?? null,
        groupId: t.group_id ? runtimeGroupIds.get(t.group_id) ?? null : null,
        groupSlotId: t.group_id ? crypto.randomUUID() : null,
        groupOrder: t.group_order ?? null,
        continuationIndex: 0,
        roundOffset: 0,
      }));
    const nextEntries = templateEntries.length > 0 ? templateEntries : createFallbackEntries(template);

    if (nextEntries.length === 0) {
      alert('Не удалось загрузить упражнения шаблона.');
      setShowTplPicker(false);
      return;
    }

    entryEditsRevisionRef.current += 1;
    entriesRef.current = nextEntries;
    setEntries(nextEntries);
    setWorkoutName(template.name);
    setSelectedTemplateId(template.id);
    setTemplateName('');
    setTemplateNameError('');
    dirtyRef.current = false;
    setDirty(false);
    setShowTplPicker(false);
  };

  const copyPreviousWorkout = (workout: PreviousWorkoutPlan, mode: WorkoutCopyMode = 'repeat') => {
    if(workout.clientId!==activeClientId)return;
    if((entriesRef.current.length||dirtyRef.current) && !window.confirm('Заменить текущую программу? Несохранённые изменения будут заменены.'))return;
    const groupIds=new Map<string,string>(), slotIds=new Map<string,string>();
    const fresh=(map:Map<string,string>,id:string|null)=>{if(!id)return null;if(!map.has(id))map.set(id,crypto.randomUUID());return map.get(id)!;};
    setEntries(workout.exercises.map(item => ({
      tempId: crypto.randomUUID(),
      exercise: item.exercise,
      ...copiedWorkoutExercisePlan(item,mode),
      groupId:fresh(groupIds,item.groupId),groupSlotId:fresh(slotIds,item.groupSlotId),groupOrder:item.groupOrder,continuationIndex:item.continuationIndex,roundOffset:item.roundOffset,
    })));
    setWorkoutName(workout.name);
    setSelectedTemplateId('');
    setExpanded(null);
    markEntriesDirty();
  };

  useEffect(() => {
    if (restoredDraft.current) return;
    if (!templateId || templates.length === 0 || entries.length > 0) return;
    const template = templates.find(t => t.id === templateId);
    if (template) {
      applyTemplate(template);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId, templates, entries.length, exercises.length]);

  const handleBack = () => {
    if (dirty && !window.confirm('Выйти без сохранения тренировки? Изменения будут потеряны.')) return;
    onDraftClear?.();

    if (!activeClientId && !returnTo) {
      resetBuilderDraft();
      return;
    }

    onNavigate(backScreen, backScreen === 'client' && activeClientId ? { clientId: activeClientId } : undefined);
  };

  useAndroidBack(handleBack);
  const deleteTemplate = async (id: string) => {
    await deleteWorkoutTemplate(id);
    setDeleteTemplateId(null);
    await reloadTemplates();
  };

  const resetExerciseForm = () => {
    setNewExName('');
    setNewExCategory('');
    setNewExEquipment('Без оборудования');
    setNewExVariationType('none');
    setNewExNotes('');
    setNewExSimilarId(null);
    setNewExSimilarityProfile(null);
  };

  const openCreateExercise = () => {
    setEditingExercise(null);
    resetExerciseForm();
    setShowExPicker(false);
    setSearch('');
    setMuscleFilter('all');
    setShowNewExercise(true);
  };

  const openEditExercise = (exercise: Exercise) => {
    setEditingExercise(exercise);
    setNewExName(exercise.name);
    setNewExCategory(exercise.category || exercise.muscle_group);
    setNewExEquipment(EXERCISE_EQUIPMENT_OPTIONS.includes(exercise.equipment) ? exercise.equipment : 'Без оборудования');
    setNewExVariationType(exercise.variation_type ?? 'none');
    setNewExNotes(exercise.notes || '');
    setNewExSimilarId(exercise.similar_exercise_id ?? null);
    setNewExSimilarityProfile(exercise.similarity_profile ?? null);
    setShowExPicker(false);
    setShowNewExercise(true);
  };

  const closeExerciseForm = () => {
    const wasEditing = Boolean(editingExercise);
    setShowNewExercise(false);
    setEditingExercise(null);
    resetExerciseForm();
    if (wasEditing) setShowExPicker(true);
  };

  const archiveExercise = async (exercise: Exercise) => {
    await supabase.from('trainer_hidden_exercises').delete()
      .eq('trainer_id', getTrainerId()).eq('exercise_id', exercise.id);
    const { error } = await supabase.from('exercise_library')
      .update({ is_archived: true })
      .eq('id', exercise.id)
      .eq('trainer_id', getTrainerId());
    if (error) {
      console.error('Archive exercise error:', error);
      alert('Не удалось удалить упражнение из пула.');
      return;
    }
    await reloadExercises();
  };

  const setExerciseHidden = async (exercise: Exercise, hidden: boolean) => {
    try {
      if (hidden) await hideExercise(exercise.id);
      else await showExercise(exercise.id);
    } catch (error) {
      console.error('Update exercise visibility error:', error);
      alert('Не удалось изменить видимость упражнения.');
    }
  };

  const saveNewExercise = async () => {
    if (!newExName.trim() || !newExCategory) return;
    setAddingEx(true);
    try {
      await ensureTrainerProfile();
      const payload = {
        trainer_id: getTrainerId(),
        name: newExName.trim(),
        category: newExCategory,
        pattern: inferExercisePattern(newExName, newExCategory, editingExercise?.pattern),
        goal: editingExercise?.goal || '',
        notes: newExNotes.trim(),
        muscle_group: newExCategory,
        equipment: newExEquipment,
        variation_type: isUpperBodyDumbbellExercise(newExEquipment, newExCategory) && newExVariationType === 'grip_width'
          ? 'none'
          : newExVariationType,
        is_custom: true,
        is_archived: false,
        similar_exercise_id: newExSimilarId,
        similarity_profile: newExSimilarityProfile,
      };
      const query = editingExercise
        ? supabase.from('exercise_library').update(payload).eq('id', editingExercise.id).eq('trainer_id', getTrainerId())
        : supabase.from('exercise_library').insert(payload);
      const { data, error } = await query.select().maybeSingle();
      if (error) throw error;
      if (data && !editingExercise) {
        addExercise(data);
      }
      await reloadExercises();
      resetExerciseForm();
      setShowNewExercise(false);
      if (editingExercise) setShowExPicker(true);
      setEditingExercise(null);
    } catch (err) {
      console.error('Save exercise error:', err);
      alert('Не удалось создать упражнение.');
    } finally {
      setAddingEx(false);
    }
  };

  const saveWorkout = async (saveTemplate = false) => {
    if (savingRef.current || entriesRef.current.length === 0) return;
    const saveIdentity=captureTrainerIdentity();
    if (workoutId && restoredDraft.current && !editSession.revision) {
      alert('Не удалось подтвердить исходную версию черновика. Изменения остаются на экране; перед сохранением нужно сверить их с актуальной тренировкой.');
      return;
    }
    const saveRevision = builderRevisionRef.current;
    const entriesToSave = entriesRef.current;
    if (activeClientId && saveTemplate && templateName.trim()) {
      if (await clientTemplateNameExists(activeClientId, templateName.trim())) {
        const message = 'Такое название шаблона уже есть. Пожалуйста, выберите другое.';
        setTemplateNameError(message);
        alert(message);
        return;
      }
    }
    if (savingRef.current || builderRevisionRef.current !== saveRevision || !mountedRef.current || !isTrainerIdentityCurrent(saveIdentity)) return;
    if (activeClientId && !workoutId && !workoutDate) {
      if (scheduleSlotsLoading || scheduleSlotsError) {
        alert('Не удалось проверить свободные записи клиента. Попробуйте сохранить ещё раз.');
        return;
      }
      if (availableScheduleSlots.length > 0 && !window.confirm(
        `У клиента ${availableScheduleSlots.length === 1 ? 'есть пустая запись' : 'есть пустые записи'} в расписании. ` +
        'Сохранить отдельную тренировку без даты? Чтобы использовать существующую запись, нажмите «Отмена» и выберите её в параметрах.'
      )) return;
    }
    savingRef.current=true;
    setSaving(true);
    try {
      if (activeClientId) {
        const finalWorkoutId = await saveWorkoutPlan({
          workoutId, editSession,
          expectedUpdatedAt: workoutUpdatedAtRef.current,
          templateId: selectedTemplateId || null,
          clientId: activeClientId,
          name: workoutName || 'Новая тренировка',
          scheduledDate: workoutDate || null,
          scheduledTime: workoutTime || null,
          entries: entriesToSave,
        });

        if (finalWorkoutId) {
          const acknowledged=editSession.baseline?.workout_exercises??[];
          const identities=new Map(entriesToSave.map((entry,i)=>[entry.tempId,acknowledged[i]?.id]));
          const next=entriesRef.current.map(entry=>({...entry,workoutExerciseId:identities.get(entry.tempId)??entry.workoutExerciseId,
            ...(identities.has(entry.tempId)?{measurementClearConfirmed:false}:{})}));
          entriesRef.current=next;setEntries(next);
          if (builderRevisionRef.current !== saveRevision || !mountedRef.current || !isTrainerIdentityCurrent(saveIdentity)) return;
          // Save as CLIENT template if requested (from client profile context)
          if (saveTemplate && templateName.trim()) {
            const savedTemplate = await saveTemplateEntries(templateName.trim(), 'client', activeClientId, entriesToSave);
            if (!savedTemplate) return;
            setShowSaveAsTemplate(false);
            setTemplateName('');
          }

          const affectedDates = new Set(
            [originalWorkoutDateRef.current, workoutDate || null]
              .filter((date): date is string => Boolean(date)),
          );
          if (workoutId && workoutId !== finalWorkoutId) {
            queryClient.setQueryData(clientWorkoutsQueryKey(trainerId, activeClientId), current =>
              reconcileRescheduledWorkouts(current as Array<{
                id: string; name: string; status: string; template_id: string | null;
                scheduled_date: string | null; scheduled_time: string | null;
              }> | undefined, workoutId, finalWorkoutId, workoutDate || null, workoutTime || null));
          }
          const invalidations = [
            queryClient.invalidateQueries({
              queryKey: workoutDetailQueryKey(trainerId, finalWorkoutId),
              exact: true,
              refetchType: 'none',
            }),
            queryClient.invalidateQueries({
              queryKey: clientWorkoutsQueryKey(trainerId, activeClientId),
              exact: true,
            }),
            queryClient.invalidateQueries({
              queryKey: scheduleSlotsQueryKey(trainerId, activeClientId),
              exact: true,
            }),
          ];
          if (workoutId && workoutId !== finalWorkoutId) {
            invalidations.push(queryClient.invalidateQueries({
              queryKey: workoutDetailQueryKey(trainerId, workoutId),
              exact: true,
              refetchType: 'none',
            }));
          }
          for (const date of affectedDates) {
            invalidations.push(
              queryClient.invalidateQueries({
                queryKey: dashboardDayWorkoutsQueryKey(trainerId, date),
                exact: true,
              }),
              queryClient.invalidateQueries({
                queryKey: dashboardMonthWorkoutsQueryKey(trainerId, date.slice(0, 7)),
                exact: true,
              }),
            );
          }
          await Promise.all(invalidations);

          onDraftClear?.();clearBuilderDraft(retainedDraftKey);
          dirtyRef.current = false;
          setDirty(false);
          const targetScreen = returnTo ?? 'client';
          onNavigate(targetScreen, targetScreen === 'client' ? { clientId: activeClientId } : undefined);
        }
      } else if (saveTemplate && templateName.trim()) {
        const savedTemplate = await saveTemplateEntries(templateName.trim(), 'trainer', undefined, entriesToSave);
        if (!savedTemplate) return;
        if (builderRevisionRef.current !== saveRevision) return;
        resetBuilderDraft();
      }
    } catch (err) {
      console.error('Save error:', err);
      alert((err as { code?: string })?.code === '23505'
        ? 'На это время уже назначена заполненная тренировка. Обе тренировки сохранены; выберите другое время.'
        : 'Не удалось сохранить тренировку с упражнениями. Проверьте подключение и попробуйте ещё раз.');
    }
    finally { savingRef.current=false;setSaving(false); }
  };

  const downloadBuilderDraft=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(draftNow(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='CoachMode-builder-draft.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const reviewBuilderServer=async(retry=false,fromAi=false)=>{
    if(fromAi&&(dirtyRef.current||editSession.pending||editSession.conflict))return;
    if(savingRef.current)return;savingRef.current=true;setSaving(true);
    try{
      localStorage.setItem('coachflowBuilderDraftArchive:'+trainerId+':'+crypto.randomUUID(),JSON.stringify(draftNow()));
      const result=retry?await resolveWorkoutPending(editSession):null;
      const id=result?.workout_id??editSession.workoutId;if(!id)throw Error('Unknown workout');
      const detail=result?.snapshot??await readWorkoutEditSnapshot(id);
      if(!detail||detail.trainer_id!==trainerId||getTrainerId()!==trainerId)throw Error('Identity changed');
      if(fromAi&&dirtyRef.current)return;
      editSession.acceptServer(detail);
      restoredDraft.current=true;workoutUpdatedAtRef.current=detail.updated_at;
      const loaded=detail.workout_exercises.map(e=>({tempId:crypto.randomUUID(),workoutExerciseId:e.id,exercise:e.exercise!,hasPerformedSets:e.workout_exercise_sets.some(s=>s.completed),initialSets:e.workout_exercise_sets.slice().sort((a,b)=>a.set_number-b.set_number).map(s=>({weight:s.weight==null?null:Number(s.weight),reps:s.reps,duration_seconds:s.duration_seconds??null,rpe:s.rpe==null?null:Number(s.rpe),variation_value:s.variation_value})),sets:e.prescribed_sets,reps:e.prescribed_reps,rpe:e.prescribed_rpe,rest:e.rest_seconds,weight:e.prescribed_weight??null,weightUnit:weightUnitOf(e.weight_unit),measurementType:measurementTypeOf(e.measurement_type),durationSeconds:e.prescribed_duration_seconds??null,groupId:e.group_slot?.group_id??null,groupSlotId:e.group_slot_id,groupOrder:e.group_slot?.position??null,continuationIndex:e.continuation_index,roundOffset:e.round_offset}));
      entriesRef.current=loaded;setEntries(loaded);setWorkoutName(detail.name);setWorkoutDate(detail.scheduled_date??'');setWorkoutTime(detail.scheduled_time?.substring(0,5)??'');setSelectedClientId(detail.client_id);dirtyRef.current=false;setDirty(false);
      storeBuilderDraft(retainedDraftKey,{...draftNow(),dirty:false});
    }catch{alert('Сверка не завершена. Текущие правки остаются на экране; не закрывайте его до сохранения или скачивания копии.');}
    finally{savingRef.current=false;setSaving(false);}
  };

  useAiDomainUpdates(trainerId,async()=>{if(!workoutId||dirtyRef.current||savingRef.current||editSession.pending||editSession.conflict)return;const detail=await readWorkoutEditSnapshot(workoutId);if(detail.edit_revision!==editSession.revision)await reviewBuilderServer(false,true);});

  const saveTemplateEntries = async (
    name: string,
    category: 'trainer' | 'client',
    cid?: string,
    entriesToSave = entriesRef.current,
  ) => {
    const result = await createWorkoutTemplate(name, category, entriesToSave, cid);
    if (!result.ok) {
      if (result.reason === 'duplicate-name') {
        const message = 'Такое название шаблона уже есть. Пожалуйста, выберите другое.';
        setTemplateNameError(message);
        alert(message);
      }
      return false;
    }

    await reloadTemplates();
    return true;
  };

  const saveAsTrainerTemplate = async () => {
    if (!templateName.trim() || entries.length === 0) return;
    setSavingTemplate(true);
    try {
      const saveRevision = builderRevisionRef.current;
      const entriesToSave = entriesRef.current;
      const savedTemplate = await saveTemplateEntries(templateName.trim(), 'trainer', undefined, entriesToSave);
      if (!savedTemplate) return;
      if (builderRevisionRef.current !== saveRevision) return;
      resetBuilderDraft();
    } catch (err) { console.error('Save template error:', err); }
    finally { setSavingTemplate(false); }
  };

  const saveAsClientTemplate = async () => {
    if (!activeClientId || !templateName.trim() || entries.length === 0) return;
    setSavingTemplate(true);
    try {
      const saveRevision = builderRevisionRef.current;
      const entriesToSave = entriesRef.current;
      if (await clientTemplateNameExists(activeClientId, templateName.trim())) {
        const message = 'Такое название шаблона уже есть. Пожалуйста, выберите другое.';
        setTemplateNameError(message);
        alert(message);
        return;
      }
      const savedTemplate = await saveTemplateEntries(templateName.trim(), 'client', activeClientId, entriesToSave);
      if (!savedTemplate) return;
      if (builderRevisionRef.current !== saveRevision) return;
      setShowSaveAsTemplate(false);
      setTemplateName('');
      setTemplateNameError('');
    } catch (err) { console.error('Save client template error:', err); }
    finally { setSavingTemplate(false); }
  };


  return (
    <div className="cf-workout-screen min-h-screen bg-gray-50">
      <DraftArchiveButton label="Другие черновики на устройстве" prefix={retainedDraftKey+':draft:'} excludeKey={draftSlots.owned(retainedDraftKey)} revision={editRevision} />
      <DraftArchiveButton prefix={'coachflowBuilderDraftArchive:'+trainerId+':'} revision={editRevision} />
      {(editSession.conflict||editSession.pending?.outcome)&&<aside role="alert" className="m-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-900"><p>Сохранение не подтверждено или тренировка изменена другой сессией. {draftStored&&editSession.recoveryAvailable?'Ваш черновик остаётся на устройстве.':'Локальную копию сохранить не удалось. Не закрывайте экран.'}</p>{!editSession.conflict&&<button disabled={saving} className="btn-ghost text-xs" onClick={()=>void reviewBuilderServer(true)}>Проверить исход запроса и загрузить сохранённое</button>}<button disabled={saving} className="btn-ghost text-xs" onClick={()=>{if(window.confirm('Сохранить текущий черновик отдельно и загрузить серверную версию?'))void reviewBuilderServer();}}>Сверить и загрузить серверную версию</button></aside>}
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center gap-3">
          {showBackButton && (
            <button onClick={handleBack} className="btn-ghost px-2 py-1.5"><ArrowLeft className="w-5 h-5" /></button>
          )}
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-bold text-gray-900">Конструктор</h1>
            {client && <p className="text-xs text-gray-400 truncate">Для <span data-no-translate>{client.first_name} {client.last_name}</span></p>}
          </div>
          {entries.length > 0 && <button
            onClick={() => {
              if (activeClientId) saveWorkout(false);
              else {
                setTemplateName(prev => prev || workoutName);
                setShowSaveAsTemplate(true);
              }
            }}
            disabled={saving || entries.length === 0}
            className="btn-primary gap-1.5 text-sm px-3 py-2 shrink-0"
          >
            {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
            {activeClientId ? 'Сохранить' : 'Сохранить шаблон'}
          </button>}
        </div>
      </div>

      <div className="px-4 pt-4">
        <input
          type="text"
          value={workoutName}
          onChange={e => { setWorkoutName(e.target.value); markDirty(); }}
          placeholder="Название тренировки (напр., Верх тяга)"
          className="cf-meta-name"
        />
      </div>

      {!clientId && (
        <div className="px-4 mt-3">
          <label className="text-[10px] text-gray-400 uppercase tracking-wider">Клиент</label>
          <select
            value={selectedClientId}
            onChange={e => { setSelectedClientId(e.target.value); markDirty(); }}
            className="input-field mt-0.5 w-full"
          >
            <option value="">Без клиента - сохранить как шаблон</option>
            {clients.map(c => (
              <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>
            ))}
          </select>
        </div>
      )}

      <details className="cf-metadata-disclosure mx-4 mt-3">
        <summary>Параметры · {workoutDate || 'Без даты'}{workoutTime ? ` · ${workoutTime}` : ''} · шаблоны</summary>
      <div className="cf-meta-controls mt-3">
        <div className="min-w-0">
          <DatePickerField
            value={workoutDate}
            onChange={value => { setWorkoutDate(value); markDirty(); }}
            label="Дата тренировки"
            className="w-full"
          />
        </div>
        <div className="min-w-0">
          <TimeWheelField
            value={workoutTime}
            onChange={value => { setWorkoutTime(value); markDirty(); }}
            className="w-full"
          />
        </div>
      </div>

      {availableScheduleSlots.length > 0 && (
        <div className="mt-2">
          <div className="rounded-xl border border-primary-100 bg-primary-50/60 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-primary-700">
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              Записи клиента
            </div>
            <div className="mt-2 flex gap-2 overflow-x-auto pb-0.5">
              {availableScheduleSlots.map(slot => {
                const selected = workoutDate === slot.date && workoutTime === slot.time;
                const [year, month, day] = slot.date.split('-');
                return (
                  <button
                    key={slot.id}
                    type="button"
                    {...bindScheduleActions({
                      onClick: () => {
                        setWorkoutDate(slot.date);
                        setWorkoutTime(slot.time);
                        markDirty();
                      },
                      actions: [{
                        id: 'delete',
                        label: 'Удалить запись',
                        icon: <Trash2 className="h-4 w-4" />,
                        danger: true,
                        onSelect: () => setScheduleSlotToDelete(slot),
                      }],
                    })}
                    className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-primary-500 bg-primary-500 text-white'
                        : 'border-primary-200 bg-white text-primary-700 hover:border-primary-400'
                    }`}
                    aria-pressed={selected}
                  >
                    {day}.{month}.{year} · {slot.time}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {scheduleSlotToDelete && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5">
            <h3 className="text-base font-bold text-gray-900">Удалить запись?</h3>
            <p className="mt-2 text-sm text-gray-500">
              {scheduleSlotToDelete.date} · {scheduleSlotToDelete.time}. Пустая запись клиента будет удалена.
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setScheduleSlotToDelete(null)} className="btn-secondary flex-1">Отмена</button>
              <button type="button" onClick={() => void deleteScheduleSlot()} className="flex-1 rounded-lg bg-red-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-600">Удалить</button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-3">
        <button onClick={() => setShowTplPicker(true)} className="btn-secondary gap-1.5 text-sm w-full"><Copy className="w-4 h-4" />Шаблон</button>
      </div>

      {activeClientId && entries.length > 0 && (
        <div className="mt-2">
          <button
            onClick={() => {
              setTemplateName(prev => prev || workoutName);
              setTemplateNameError('');
              setShowSaveAsTemplate(true);
            }}
            className="btn-secondary w-full gap-2 text-sm"
          >
            <Copy className="w-4 h-4" />
            Сохранить как шаблон
          </button>
        </div>
      )}

      </details>
      <div className="px-4 mt-4">
        <button type="button" onClick={() => setShowExPicker(true)} className="btn-primary w-full gap-2"><Plus className="h-4 w-4" />Добавить упражнение</button>
      </div>
      <div className="px-4 mt-4 space-y-2">
        {selectionMode && (
          <div className="cf-selection-bar">
            <button type="button" className="btn-ghost text-xs" onClick={() => { setSelectionMode(false); setSelectedEntryIds(new Set()); }}>Отмена</button>
            <span className="text-xs text-gray-500">Выбрано: {selectedEntryIds.size}</span>
            {selectedEntryIds.size >= 2 && <button type="button" onClick={() => { combineSelectedEntries(); setSelectionMode(false); }} className="btn-primary gap-1.5 text-xs">
              <Link2 className="h-4 w-4" />Объединить ({selectedEntryIds.size})
            </button>}
          </div>
        )}
        <ExerciseComposition rows={entries} rowKey={entry => entry.tempId} expandedKey={expanded}
          onMove={(entry, direction) => moveEntry(entry.tempId, direction)} renderRow={entry => {
          const expandedRow = entries.find(candidate => candidate.tempId === expanded);
          const isExp = expanded === entry.tempId || Boolean(expandedRow && (
            (entry.groupId && expandedRow.groupId === entry.groupId) ||
            (entry.groupSlotId && expandedRow.groupSlotId === entry.groupSlotId)
          ));
          const logicalId = logicalEntryId(entry);
          const selected = selectedEntryIds.has(logicalId);
          const isLogicalStart = entries.findIndex(candidate => logicalEntryId(candidate) === logicalId) === entries.indexOf(entry);
          const toggleSelection = () => setSelectedEntryIds(current => {
            const next = new Set(current);
            if (next.has(logicalId)) next.delete(logicalId); else next.add(logicalId);
            return next;
          });
          return (
            <SwipeActionSurface key={entry.tempId} selected={selected} disabled={selectionMode || !isLogicalStart}
              onDelete={isLogicalStart ? () => removeEntry(entry.tempId) : undefined}
              holdProps={!selectionMode && isLogicalStart ? bindExerciseActions({
                actions: [
                  { id: 'select', label: 'Выбрать', icon: <Check className="h-4 w-4" />, onSelect: () => { setSelectionMode(true); setSelectedEntryIds(new Set([logicalId])); } },
                  { id: 'replace', label: 'Заменить', icon: <ArrowRightLeft className="h-4 w-4" />, onSelect: () => setReplacementEntryId(entry.tempId) },
                  ...(entry.groupId ? [{ id: 'ungroup', label: 'Разъединить группу', icon: <Unlink2 className="h-4 w-4" />, onSelect: () => dissolveGroup(entry.groupId!) }] : []),
                  { id: 'delete', label: 'Удалить', icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => removeEntry(entry.tempId) },
                ],
              }) : undefined}>
            <div className="cf-exercise-row overflow-hidden">
              <div className="cf-exercise-summary" role={selectionMode ? 'checkbox' : undefined}
                aria-checked={selectionMode ? selected : undefined} tabIndex={selectionMode ? 0 : undefined}
                onClick={selectionMode ? toggleSelection : undefined}
                onKeyDown={selectionMode ? event => {
                  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleSelection(); }
                } : undefined}>
                <div className="cf-exercise-leading shrink-0">
                  {selectionMode && isLogicalStart && <span className="cf-selection-indicator" data-selected={selected} aria-hidden="true"><Check className="h-3.5 w-3.5" /></span>}
                  {!selectionMode && <div data-drag-handle data-no-swipe className="cf-drag-handle pressable-none" aria-label="Удерживайте для перемещения"><GripVertical className="w-4 h-4 pointer-events-none" /></div>}
                </div>
                <button type="button" data-hold-source tabIndex={selectionMode ? -1 : undefined} className="pressable-none flex-1 min-w-0 text-left py-2" aria-expanded={selectionMode ? undefined : isExp} onClick={selectionMode ? undefined : () => setExpanded(isExp ? null : entry.tempId)}>
                  <p className="text-sm font-semibold text-gray-900">{entry.exercise.name}</p>
                  {(entry.continuationIndex ?? 0) > 0 && <p className="text-[10px] text-primary-500">Продолжение замены</p>}
                  <p className="text-xs text-gray-400">{entry.exercise.muscle_group} &middot; {entry.initialSets?`${entry.sets} подх. · индивидуальный план`:`${entry.sets}×${measurementTypeOf(entry.measurementType)==='time'?`${entry.durationSeconds??'—'} сек`:entry.reps}`}{!entry.initialSets&&entry.rpe ? ` @ ${entry.rpe} RPE` : ''}{!entry.initialSets&&entry.weight ? ` · ${formatWeight(entry.weight,entry.weightUnit)}` : ''}</p>
                  {latestByExercise[entry.exercise.id] && <p className="mt-0.5 text-xs text-gray-500" aria-label="Предыдущий результат, только для просмотра">
                    Ранее: {latestByExercise[entry.exercise.id]!.performedSets.length} подх. · {formatPerformance(latestByExercise[entry.exercise.id]!.lastWeight,latestByExercise[entry.exercise.id]!.lastReps,latestByExercise[entry.exercise.id]!.lastDurationSeconds,latestByExercise[entry.exercise.id]!.weightUnit,latestByExercise[entry.exercise.id]!.measurementType)}
                  </p>}
                </button>
              </div>
              {isExp && (
                <WorkoutInputFlow className="cf-workout-inputs px-3.5 pb-3.5 border-t border-gray-50 pt-3 space-y-3">
                  <div className="flex items-center justify-end gap-1">
                    <button type="button" className="btn-ghost gap-1 px-2 text-xs" onClick={() => setReplacementEntryId(entry.tempId)}><ArrowRightLeft className="h-3.5 w-3.5" />Заменить</button>
                    <button type="button" className="btn-ghost gap-1 px-2 text-xs text-red-500" onClick={() => removeEntry(entry.tempId)}><Trash2 className="h-3.5 w-3.5" />Удалить</button>
                  </div>
                  {entry.initialSets && <p className="text-xs text-gray-500">Общие значения применяются ко всем подходам. Ниже можно изменить каждый отдельно.</p>}
                  <div className="cf-builder-fields">
                    {[
                      { label: exerciseWeightLabel(entry.exercise.equipment).replace('кг',weightUnitLabel(entry.weightUnit)), val: displayWeight(entry.weight,entry.weightUnit) ?? '', field: 'weight' },
                      { label: 'Подходы', val: entry.sets || '', field: 'sets' },
                      { label: secondLabel(entry.measurementType), val: measurementTypeOf(entry.measurementType)==='time'?entry.durationSeconds??'':entry.reps||'', field: measurementTypeOf(entry.measurementType)==='time'?'durationSeconds':'reps' },
                      { label: 'RPE', val: entry.rpe ?? '', field: 'rpe' },
                      { label: 'Отдых(с)', val: entry.rest || '', field: 'rest' },
                    ].map(col => (
                      <div key={col.field}>
                        {col.field==='weight'||col.field==='reps'||col.field==='durationSeconds' ?
                          <MeasurementHeading kind={col.field==='weight'?'weight':'second'} weightUnit={entry.weightUnit} measurementType={entry.measurementType}
                            hasSecondValues={entry.reps!==0||entry.durationSeconds!=null||!!workoutDetailQuery.data?.workout_exercises.find(row=>row.id===entry.workoutExerciseId)?.workout_exercise_sets.some(set=>set.reps!==0||set.duration_seconds!=null)}
                            disabled={saving} onChange={(choice,clear)=>changeEntryMeasurement(entry.tempId,choice,clear)} />
                          : <label className="block truncate text-[9px] text-gray-400 uppercase tracking-wide" title={col.label}>{col.label}</label>}
                        <ZeroClearingNumberInput value={col.val===''?null:Number(col.val)}
                          data-set-input
                          aria-label={col.label}
                          onValueChange={value => updateEntry(entry.tempId, col.field as keyof WorkoutEntry,
                            col.field==='weight'?weightInKg(value===''?null:Number(value),entry.weightUnit):col.field==='durationSeconds'?(value===''?null:Number(value)):col.field==='rpe'?(value?Number(value):null):parseInt(value)||0)}
                          className="input-field cf-number-input text-center mt-0.5" min={0} max={col.field === 'rpe' ? 10 : undefined} step={col.field==='durationSeconds'?'any':col.field === 'rpe' || col.field === 'weight' ? 0.5 : 1} placeholder={col.field === 'rpe' || col.field === 'weight' ? '-' : undefined} />
                      </div>
                    ))}
                  </div>
                  {entry.initialSets && <PlannedSetsEditor sets={entry.initialSets} measurement={entry} variationType={entry.exercise.variation_type} sources={entry.copySources} disabled={entry.hasPerformedSets||saving} onChange={sets=>{markEntriesDirty();setEntries(current=>current.map(e=>e.tempId===entry.tempId?{...e,initialSets:sets}:e));}} />}
                  {latestByExercise[entry.exercise.id] && !entry.hasPerformedSets && <button type="button" className="btn-ghost min-h-11 text-xs text-primary-600" onClick={()=>applyPreviousValues(entry)}>Использовать прошлые показатели</button>}
                  {latestByExercise[entry.exercise.id] && <div className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-600" aria-label="Подходы прошлой тренировки, только для просмотра">
                    <p className="font-medium text-gray-700">Прошлая тренировка · {latestByExercise[entry.exercise.id]!.date ?? 'без даты'}</p>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">{latestByExercise[entry.exercise.id]!.performedSets.map(set => <span key={set.setNumber}>
                      {set.setNumber}. {formatPerformance(set.weight,set.reps,set.durationSeconds,latestByExercise[entry.exercise.id]!.weightUnit,latestByExercise[entry.exercise.id]!.measurementType)}
                    </span>)}</div>
                  </div>}
                  <details className="cf-disclosure">
                    <summary>
                      {historyByExercise[historyCacheKey(entry.exercise.id)]?.[0]
                        ? `Последний раз: ${formatPerformance(historyByExercise[historyCacheKey(entry.exercise.id)][0].lastWeight,historyByExercise[historyCacheKey(entry.exercise.id)][0].lastReps,historyByExercise[historyCacheKey(entry.exercise.id)][0].lastDurationSeconds,historyByExercise[historyCacheKey(entry.exercise.id)][0].weightUnit,historyByExercise[historyCacheKey(entry.exercise.id)][0].measurementType)} · История`
                        : 'История этого упражнения'}
                    </summary>
                  <div className="px-3 pb-3">
                    <div className="flex items-center gap-1.5 mb-2">
                      <History className="w-3.5 h-3.5 text-gray-400" />
                      <span className="text-xs font-semibold text-gray-700">История клиента</span>
                    </div>
                    {(historyByExercise[historyCacheKey(entry.exercise.id)] ?? []).length > 0 ? (
                      <div className="space-y-2">
                        <PerformanceTrend key={entry.exercise.id} label="Вес последнего подхода · загруженная история" unit="кг"
                          points={[...(historyByExercise[historyCacheKey(entry.exercise.id)] ?? [])].reverse().filter(item=>item.measurementType!=='time').map(item => ({ date: item.date ?? 'Без даты', value: item.lastWeight, detail: formatPerformance(item.lastWeight,item.lastReps,item.lastDurationSeconds,item.weightUnit,item.measurementType) }))} />
                        {historyByExercise[historyCacheKey(entry.exercise.id)]!.map((item, historyIndex) => (
                          <div key={`${item.workoutName}-${item.date}-${historyIndex}`} className="rounded-md bg-white px-2.5 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-medium text-gray-800 truncate">{item.workoutName}</p>
                              <span className="text-[10px] text-gray-400 shrink-0">{item.date ?? 'Без даты'}</span>
                            </div>
                            {historyIndex === 0 && (
                              <p className="mt-1 text-xs font-medium text-gray-700">
                                Последний раз: {formatPerformance(item.lastWeight,item.lastReps,item.lastDurationSeconds,item.weightUnit,item.measurementType)}
                              </p>
                            )}
                            <p className="text-xs text-gray-500 mt-1">
                              {item.setCount} подх. · {item.avgWeight ? `${formatWeight(item.avgWeight,item.weightUnit)} ср.` : 'вес не указан'}{item.measurementType==='time'?` · ${item.lastDurationSeconds??'—'} сек`:` · повт. ${item.repsRange}`}
                            </p>
                            <ExerciseVariationHistory type={entry.exercise.variation_type} values={item.variations} />
                            {item.notes && <p data-no-translate className="text-xs text-gray-400 mt-1 line-clamp-2">{item.notes}</p>}
                          </div>
                        ))}
                        {historyNextPage[historyCacheKey(entry.exercise.id)] !== null && historyNextPage[historyCacheKey(entry.exercise.id)] !== undefined && (
                          <button type="button" disabled={historyLoadingId === entry.exercise.id}
                            onClick={() => void fetchExerciseHistoryPage(entry.exercise.id, historyNextPage[historyCacheKey(entry.exercise.id)]!)}
                            className="btn-ghost w-full py-2 text-xs text-primary-600">
                            {historyLoadingId === entry.exercise.id ? 'Загружаем…' : 'Показать ещё'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className={`text-xs ${historyErrorId === entry.exercise.id ? 'text-red-400' : 'text-gray-400'}`}>
                        {historyLoadingId === entry.exercise.id
                          ? 'Проверяем историю…'
                          : historyErrorId === entry.exercise.id
                            ? 'Не удалось загрузить историю'
                            : !activeClientId ? 'Выберите клиента, чтобы увидеть историю'
                              : historyByExercise[historyCacheKey(entry.exercise.id)] === undefined ? 'История ещё не загружена'
                                : 'Ранее не выполнялось'}
                      </p>
                    )}
                    {activeClientId && historyLoadingId !== entry.exercise.id && (historyErrorId === entry.exercise.id || historyByExercise[historyCacheKey(entry.exercise.id)] === undefined) && <button type="button" disabled={Boolean(historyLoadingId)} className="btn-ghost text-xs" onClick={() => void fetchExerciseHistoryPage(entry.exercise.id, 0)}>{historyErrorId === entry.exercise.id ? 'Повторить загрузку' : 'Загрузить историю'}</button>}
                    {(historyByExercise[historyCacheKey(entry.exercise.id)] ?? []).length === 0 && historyNextPage[historyCacheKey(entry.exercise.id)] != null && <button type="button" disabled={Boolean(historyLoadingId)} className="btn-ghost text-xs" onClick={() => void fetchExerciseHistoryPage(entry.exercise.id, historyNextPage[historyCacheKey(entry.exercise.id)]!)}>Проверить более ранние тренировки</button>}
                  </div>
                  </details>
                  {client?.limitations && entry.exercise.muscle_group === 'Ноги' && (
                    <div className="flex items-center gap-1.5 p-2 bg-amber-50 rounded-lg border border-amber-100">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-500" /><p className="text-xs text-amber-700">Ограничение клиента: <span data-no-translate>{client.limitations}</span></p>
                    </div>
                  )}
                </WorkoutInputFlow>
              )}
            </div>
            </SwipeActionSurface>
          );
        }} />
      </div>

      {replacementEntry && (
        <ExerciseReplacementModal
          source={replacementEntry.exercise}
          candidates={replacementCandidates}
          onClose={() => setReplacementEntryId(null)}
          onSelect={replaceBuilderExercise}
        />
      )}

      {entries.length > 0 && (
        <div className="px-4 mt-4"><div className="card p-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2"><Dumbbell className="w-4 h-4 text-gray-400" /><span className="text-sm text-gray-600">{entries.length} упр.</span></div>
          <div className="flex items-center gap-2"><Clock className="w-4 h-4 text-gray-400" /><span className="text-sm text-gray-600">~{entries.reduce((s, e) => s + e.sets, 0)} подходов</span></div>
        </div></div>
      )}

      {entries.length === 0 && (
        <div className="px-4 mt-8">
          <div className="text-center">
            <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-3"><Dumbbell className="w-7 h-7 text-gray-300" /></div>
            <p className="text-sm font-medium text-gray-600">Начните создавать тренировку</p>
            <p className="text-xs text-gray-400 mt-1">Добавьте упражнения или выберите шаблон</p>
          </div>
          {activeClientId && (
            <PreviousWorkoutsStrip
              clientId={activeClientId}
              excludeWorkoutId={workoutId}
              onCopyWorkout={copyPreviousWorkout}
            />
          )}
        </div>
      )}

      {(!draftStored||!editSession.recoveryAvailable) && dirty && <p role="alert" className="mx-4 mt-3 text-xs text-amber-700">Не удалось сохранить черновик на устройстве. Не закрывайте приложение до сохранения на сервере. <button type="button" className="underline" onClick={downloadBuilderDraft}>Скачать черновик</button></p>}

      {/* Exercise Picker Modal */}
      {showExPicker && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end" style={visualViewportStyle}>
          <div className="bg-white w-full max-h-full rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100 shrink-0 bg-white">
              <div className="flex items-center justify-between mb-3"><h2 className="text-base font-bold text-gray-900">Добавить упражнение</h2><button onClick={() => setShowExPicker(false)} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button></div>
              <div className="relative"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Поиск упражнений..." className="input-field pl-9" autoFocus /></div>
              {favoriteQuickAccess.length > 0 && <div className="mt-2 flex gap-1.5 overflow-x-auto" aria-label="Любимые упражнения">
                {favoriteQuickAccess.map(exercise => <button key={exercise.id} type="button" onClick={() => addExercise(exercise)}
                  className="shrink-0 rounded-full bg-primary-50 px-2.5 py-1 text-xs text-primary-700">★ {exercise.name}</button>)}
              </div>}
              {(favoriteError || favoriteLoadError) && isPro && <p role="alert" className="mt-2 text-xs text-red-600">{favoriteError || 'Избранное временно недоступно.'}</p>}
              <div className="flex gap-1.5 mt-2.5 overflow-x-auto scrollbar-hide">
                {muscleGroups.map(g => (<button key={g} onClick={() => setMuscleFilter(g)} className={`pressable shrink-0 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${muscleFilter === g ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{g === 'all' ? 'Все' : g}</button>))}
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scroll-pb-4">
              {filtered.map(ex => {
                const safety = exerciseSafetyById.get(ex.id);
                return (
                  <div key={ex.id} className="flex items-center border-b border-gray-50">
                    <button type="button" aria-label={`Добавить упражнение: ${ex.name}`}
                      {...bindExerciseActions({
                      onClick: () => addExercise(ex),
                      actions: [
                        ...(ex.is_custom && ex.trainer_id === getTrainerId() ? [{ id: 'edit', label: 'Редактировать', icon: <Pencil className="h-4 w-4" />, onSelect: () => openEditExercise(ex) }] : []),
                        { id: 'hide', label: 'Скрыть', icon: <EyeOff className="h-4 w-4" />, onSelect: () => void setExerciseHidden(ex, true) },
                        ...(ex.is_custom && ex.trainer_id === getTrainerId() ? [{ id: 'delete', label: 'Удалить', icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void archiveExercise(ex) }] : []),
                      ],
                    })}
                      className="pressable flex min-w-0 flex-1 select-none items-center gap-3 p-3.5 pr-1 text-left hover:bg-gray-50 data-[pressed=true]:bg-primary-50 [-webkit-touch-callout:none]">
                    <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0"><Dumbbell className="w-4 h-4 text-gray-400" /></div>
                    <div className="flex-1 min-w-0">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="truncate text-sm font-medium text-gray-900">{ex.name}</p>
                        {ex.is_custom && <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-medium text-gray-500">Мои</span>}
                        {safety && <span title={safety.message} className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium ${safety.severity === 'avoid' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'}`}>Проверить</span>}
                      </div>
                      <p className="text-xs text-gray-400">{ex.muscle_group} &middot; {ex.category} &middot; {ex.equipment}</p>
                      {safety && <p className={`mt-0.5 line-clamp-1 text-[10px] ${safety.severity === 'avoid' ? 'text-red-500' : 'text-amber-600'}`}>{safety.profiles.map(profile => profile.label).join(', ')}</p>}
                    </div>
                      <Plus className="h-4 w-4 shrink-0 text-primary-400" />
                    </button>
                    <button type="button" data-no-hold aria-label={`${favoriteIds.has(ex.id) ? 'Убрать из любимых' : 'Добавить в любимые'}: ${ex.name}`}
                      aria-pressed={favoriteIds.has(ex.id)} title="Любимые упражнения"
                      onClick={event => { event.stopPropagation(); handleFavoriteClick(ex.id); }}
                      className={`mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${favoriteIds.has(ex.id) ? 'text-amber-500' : 'text-gray-300'}`}>
                      <Star className="h-4 w-4" fill={favoriteIds.has(ex.id) ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                );
              })}
              {filtered.length === 0 && <div className="p-8 text-center"><p className="text-sm text-gray-400">Ничего не найдено</p></div>}
              {filteredHiddenExercises.length > 0 && (
                <div className="border-t border-gray-100">
                  <button onClick={() => setShowHiddenExercises(value => !value)} className="flex w-full items-center justify-between bg-gray-50 px-4 py-3 text-sm font-medium text-gray-600">
                    <span>Скрытые упражнения ({filteredHiddenExercises.length})</span>
                    {showHiddenExercises ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  {showHiddenExercises && filteredHiddenExercises.map(exercise => (
                    <button
                      key={exercise.id}
                      {...bindExerciseActions({
                        onClick: () => addExercise(exercise),
                        actions: [
                          ...(exercise.is_custom && exercise.trainer_id === getTrainerId() ? [{ id: 'edit', label: 'Редактировать', icon: <Pencil className="h-4 w-4" />, onSelect: () => openEditExercise(exercise) }] : []),
                          { id: 'show', label: 'Показать', icon: <Eye className="h-4 w-4" />, onSelect: () => void setExerciseHidden(exercise, false) },
                          ...(exercise.is_custom && exercise.trainer_id === getTrainerId() ? [{ id: 'delete', label: 'Удалить', icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void archiveExercise(exercise) }] : []),
                        ],
                      })}
                      className="pressable flex w-full select-none items-center gap-3 border-t border-gray-50 p-3.5 text-left hover:bg-gray-50 [-webkit-touch-callout:none]"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100"><Dumbbell className="h-4 w-4 text-gray-400" /></div>
                      <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5"><p className="truncate text-sm font-medium text-gray-700">{exercise.name}</p>{exercise.is_custom && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-medium text-gray-500">Мои</span>}</div><p className="text-xs text-gray-400">{exercise.muscle_group} &middot; {exercise.equipment}</p></div>
                      <EyeOff className="h-4 w-4 text-gray-300" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="p-3 border-t border-gray-100 shrink-0 bg-white">
              <button onClick={openCreateExercise} className="btn-primary w-full gap-2 text-sm"><PlusCircle className="w-4 h-4" />Создать своё упражнение</button>
            </div>
          </div>
        </div>
      )}

      <HoldActionMenu menu={scheduleActionMenu} onClose={closeScheduleActions} onChoose={chooseScheduleAction} />
      <HoldActionMenu menu={exerciseActionMenu} onClose={closeExerciseActions} onChoose={chooseExerciseAction} />
      {showProNotice && <ProFeatureNotice onClose={() => setShowProNotice(false)} />}

      {/* New Exercise Modal */}
      {showNewExercise && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end" style={visualViewportStyle}>
          <div className="bg-white w-full max-h-full min-h-0 rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100 shrink-0">
              <div className="flex items-center justify-between"><h2 className="text-base font-bold text-gray-900">{editingExercise ? 'Редактировать упражнение' : 'Создать упражнение'}</h2><button onClick={closeExerciseForm} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button></div>
            </div>
            <div ref={createExerciseScroll.scrollerRef} onFocusCapture={createExerciseScroll.onFocusCapture} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-24 space-y-4">
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Название упражнения</label>
                <input type="text" value={newExName} onChange={e => setNewExName(e.target.value)} placeholder="Например: Жим гантелей сидя" className="input-field mt-0.5" autoFocus />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Категория</label>
                <select value={newExCategory} onChange={e => setNewExCategory(e.target.value)} className="input-field mt-0.5">
                  <option value="">Выберите категорию</option>
                  {exerciseCategoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Оборудование</label>
                <select value={newExEquipment} onChange={event => setNewExEquipment(event.target.value as ExerciseEquipment)} className="input-field mt-0.5">
                  {EXERCISE_EQUIPMENT_OPTIONS.map(equipment => <option key={equipment} value={equipment}>{equipment}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Дополнительный параметр <span className="text-gray-300">(необязательно)</span></label>
                <select value={newExVariationType} onChange={event => setNewExVariationType(event.target.value as ExerciseVariationType)} className="input-field mt-0.5">
                  <option value="none">Нет</option>
                  {!isUpperBodyDumbbellExercise(newExEquipment, newExCategory) && <option value="grip_width">Хват</option>}
                  <option value="stance_width">Постановка ног</option>
                </select>
              </div>
              <SimilarExerciseField
                exerciseName={newExName}
                exercises={standardExercises}
                selectedId={newExSimilarId}
                selectedProfile={newExSimilarityProfile}
                onChange={exercise => {
                  setNewExSimilarId(exercise?.id ?? null);
                  setNewExSimilarityProfile(exercise ? buildExerciseSimilarityProfile(exercise) : null);
                }}
              />
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Дополнительные заметки <span className="text-gray-300">(необязательно)</span></label>
                <textarea value={newExNotes} onChange={e => setNewExNotes(e.target.value)} placeholder="Техника выполнения, особенности..." className="input-field mt-0.5 resize-none" rows={3} />
              </div>
            </div>
            <div className="shrink-0 p-3 border-t border-gray-100">
              <button onClick={saveNewExercise} disabled={!newExName.trim() || !newExCategory || addingEx} className="btn-primary w-full py-3">
                {addingEx ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : editingExercise ? 'Сохранить изменения' : 'Создать и добавить'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Template Picker Modal with Tabs */}
      {showTplPicker && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
          <div className="bg-white w-full max-h-[70vh] rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900">Выбрать шаблон</h2>
                <button onClick={() => setShowTplPicker(false)} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
              </div>
              <p className="text-xs text-gray-400 mt-1">Текущие упражнения будут заменены</p>
            </div>

            {/* Tabs */}
            <div className="flex gap-1 border-b border-gray-100 px-4 overflow-x-auto">
              {[
                { id: 'ready', label: 'Готовые' },
                { id: 'my', label: 'Мои' },
                { id: 'clients', label: 'Клиенты' },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setTplTab(tab.id as 'ready' | 'my' | 'clients')}
                  className={`px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors relative ${
                    tplTab === tab.id
                      ? 'text-primary-600'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {tab.label}
                  {tplTab === tab.id && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary-600" />}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto">
              {tplTab === 'ready' && (
                <>
                  {templates.filter(t => t.is_global || t.category === 'global').length > 0 ? (
                    templates.filter(t => t.is_global || t.category === 'global').map(t => (
                      <button key={t.id} {...bindTemplatePress(t, () => void applyTemplate(t))} className="w-full select-none text-left p-4 hover:bg-gray-50 border-b border-gray-50 data-[pressed=true]:bg-primary-50 [-webkit-touch-callout:none]">
                        <p className="text-sm font-medium text-gray-900">{t.name}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{t.description}</p>
                      </button>
                    ))
                  ) : (
                    <div className="p-8 text-center"><p className="text-sm text-gray-400">Готовых шаблонов нет</p></div>
                  )}
                </>
              )}

              {tplTab === 'my' && (
                <>
                  {templates.filter(t => t.category === 'trainer').length > 0 ? (
                    templates.filter(t => t.category === 'trainer').map(t => (
                      <div key={t.id} className="flex items-center gap-2 p-4 hover:bg-gray-50 border-b border-gray-50 group">
                        <button {...bindTemplatePress(t, () => void applyTemplate(t))} className="flex-1 select-none text-left min-w-0 [-webkit-touch-callout:none]">
                          <p className="text-sm font-medium text-gray-900">{t.name}</p>
                          <p className="text-xs text-gray-400 mt-0.5">{t.description}</p>
                        </button>
                        <button
                          onClick={() => setDeleteTemplateId(t.id)}
                          className="p-2 text-gray-300 hover:text-red-500 data-[pressed=true]:text-red-600 transition-colors"
                          aria-label="Удалить шаблон"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="p-8 text-center"><p className="text-sm text-gray-400">Ваших шаблонов нет</p></div>
                  )}
                </>
              )}

              {tplTab === 'clients' && (
                <>
                  {!clientId && (
                    <div className="p-4 border-b border-gray-50">
                      <label className="text-[10px] text-gray-400 uppercase tracking-wider">Клиент</label>
                      <select
                        value={selectedClientId}
                        onChange={e => setSelectedClientId(e.target.value)}
                        className="input-field mt-0.5 w-full"
                      >
                        <option value="">Выберите клиента</option>
                        {clients.map(c => (
                          <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {templates.filter(t => t.category === 'client' && t.client_id === activeClientId).length > 0 ? (
                    templates.filter(t => t.category === 'client' && t.client_id === activeClientId).map(t => (
                      <div key={t.id} className="flex items-center gap-2 p-4 hover:bg-gray-50 border-b border-gray-50 group">
                        <button {...bindTemplatePress(t, () => void applyTemplate(t))} className="flex-1 select-none text-left min-w-0 data-[pressed=true]:bg-primary-50 [-webkit-touch-callout:none]">
                          <p className="text-sm font-medium text-gray-900">{t.name}</p>
                          <p className="text-xs text-gray-400 mt-0.5">{t.description}</p>
                        </button>
                        <button
                          onClick={() => setDeleteTemplateId(t.id)}
                          className="p-2 text-gray-300 hover:text-red-500 data-[pressed=true]:text-red-600 transition-colors"
                          aria-label="Удалить шаблон"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="p-8 text-center"><p className="text-sm text-gray-400">Шаблонов для этого клиента нет</p></div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <TemplateHoldPreview preview={templatePreview} />

      {/* Delete Template Confirmation */}
      {deleteTemplateId && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            <h3 className="text-base font-bold text-gray-900 mb-2">Удалить шаблон?</h3>
            <p className="text-sm text-gray-500 mb-4">Это действие нельзя отменить.</p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteTemplateId(null)} className="btn-secondary flex-1">Отмена</button>
              <button onClick={() => deleteTemplate(deleteTemplateId)} className="bg-red-500 text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-red-600 flex-1">Удалить</button>
            </div>
          </div>
        </div>
      )}

      {/* Save Modal — context-aware */}
      {showSaveAsTemplate && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            {activeClientId ? (
              <>
                <h3 className="text-base font-bold text-gray-900 mb-1">Сохранить как шаблон</h3>
                <p className="text-sm text-gray-500 mb-4">Шаблон будет доступен в шаблонах этого клиента и не заменит сохранение самой тренировки.</p>
                <input
                  type="text"
                  value={templateName}
                  onChange={e => { setTemplateName(e.target.value); setTemplateNameError(''); }}
                  placeholder="Название шаблона (необязательно)"
                  className="input-field w-full mb-4"
                />
                {templateNameError && <p className="text-xs text-red-500 -mt-2 mb-3">{templateNameError}</p>}
                <div className="flex gap-2">
                  <button onClick={() => { setShowSaveAsTemplate(false); setTemplateName(''); setTemplateNameError(''); }} className="btn-secondary flex-1">
                    Отмена
                  </button>
                  <button onClick={saveAsClientTemplate} disabled={savingTemplate || !templateName.trim()} className="btn-primary flex-1">
                    {savingTemplate ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin inline-block" /> : 'Сохранить шаблон'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-base font-bold text-gray-900 mb-1">Сохранить шаблон</h3>
                <p className="text-sm text-gray-500 mb-4">Шаблон будет доступен в разделе "Мои шаблоны".</p>
                <input
                  type="text"
                  value={templateName}
                  onChange={e => { setTemplateName(e.target.value); setTemplateNameError(''); }}
                  placeholder="Название шаблона"
                  className="input-field w-full mb-4"
                  autoFocus
                />
                <div className="flex gap-2">
                  <button onClick={() => { setShowSaveAsTemplate(false); setTemplateName(''); }} className="btn-secondary flex-1">
                    Отмена
                  </button>
                  <button onClick={saveAsTrainerTemplate} disabled={savingTemplate || !templateName.trim()} className="btn-primary flex-1">
                    {savingTemplate ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin inline-block" /> : 'Сохранить'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
