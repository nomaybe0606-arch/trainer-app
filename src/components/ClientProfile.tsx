import { completionRate } from '../lib/activeWorkout';
import { compareWorkoutHistory } from '../lib/workoutHistoryOrder';
import Dumbbell from './CoachModeDumbbellIcon';
import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, Plus, Calendar, TrendingUp, AlertTriangle, Weight, FileText, Pencil, X, ChevronDown, ChevronUp, Trash2, Search, Ruler, ChevronRight } from 'lucide-react';
import {
  activeClientsQueryKey,
  clientDetailQueryKey,
  clientWorkoutsQueryKey,
  dashboardDayWorkoutsQueryKey,
  dashboardMonthWorkoutsQueryKey,
  scheduleSlotsQueryKey,
  useClient,
  useClientWorkouts,
  useTemplates,
} from '../lib/hooks';
import { supabase, getTrainerId, captureTrainerIdentity, isTrainerIdentityCurrent } from '../lib/supabase';
import type { Screen } from '../lib/types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteWorkoutTemplate } from '../lib/templateService';
import { deleteWorkoutCompletely, rescheduleWorkout, scheduleEmptyWorkout } from '../lib/workoutService';
import { reconcileRescheduledWorkouts } from '../lib/workoutCache';
import {
  clearClientBrowserData,
  loadTrainerClientExtra,
  saveTrainerClientExtra,
} from '../lib/clientBrowserStorage';
import PerformanceTrend from './PerformanceTrend';
import DatePickerField from './DatePickerField';
import TemplateHoldPreview from './TemplateHoldPreview';
import { useTemplateHoldPreview } from '../lib/useTemplateHoldPreview';
import WorkoutHoldPreview from './WorkoutHoldPreview';
import WorkoutHistoryComment from './WorkoutHistoryComment';
import { useWorkoutHoldPreview } from '../lib/useWorkoutHoldPreview';
import {
  loadClientMeasurements,
  clientMeasurementsQueryKey,
  deleteClientMeasurement,
  saveClientData as saveClientDataService,
  saveClientMeasurement,
  type ClientMeasurement,
} from '../lib/clientProgressService';
import { workoutDetailQueryKey } from '../lib/workoutDetail';
import BottomSheet from './BottomSheet';
import ClientWorkoutSurface from './ClientWorkoutSurface';
import WorkoutMetaEditor from './WorkoutMetaEditor';
import { CLIENT_COLORS, clientColorValue, normalizeClientColor, type ClientColorId } from '../lib/personalization';
import { hasProPersonalization } from '../lib/subscriptionConfig';
import ProFeatureNotice from './ProFeatureNotice';
import { useTrialActivity } from '../lib/trialActivity';

interface Props { clientId: string; returnTo?: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

type MeasurementField = 'weight' | 'chest' | 'waist' | 'hips' | 'biceps' | 'thigh' | 'calf';
type MeasurementFocusKey = MeasurementField | 'notes';

const measurementFields: { key: MeasurementField; label: string; unit: string; placeholder: string }[] = [
  { key: 'weight', label: 'Вес', unit: 'кг', placeholder: '' },
  { key: 'chest', label: 'Грудь', unit: 'см', placeholder: '' },
  { key: 'waist', label: 'Талия', unit: 'см', placeholder: '' },
  { key: 'hips', label: 'Ягодицы', unit: 'см', placeholder: '' },
  { key: 'biceps', label: 'Бицепс', unit: 'см', placeholder: '' },
  { key: 'thigh', label: 'Бедро', unit: 'см', placeholder: '' },
  { key: 'calf', label: 'Икры', unit: 'см', placeholder: '' },
];
const measurementFocusOrder: MeasurementFocusKey[] = ['weight', 'waist', 'biceps', 'calf', 'chest', 'hips', 'thigh', 'notes'];

const emptyMeasurementDraft = () => ({
  measured_at: new Date().toISOString().split('T')[0],
  weight: '',
  chest: '',
  waist: '',
  hips: '',
  biceps: '',
  thigh: '',
  calf: '',
  notes: '',
});

const parseGoalMode = (goal?: string | null) => {
  const value = (goal ?? '').toLowerCase();
  if (/(набор|рост)/i.test(value)) return 'increase';
  if (/(снижение|похудение)/i.test(value)) return 'decrease';
  return 'neutral';
};

export default function ClientProfile({ clientId, returnTo, onNavigate }: Props) {
  const trainerId = getTrainerId();
  const { client, loading: cLoading, reload: reloadClient } = useClient(clientId);
  const queryClient = useQueryClient();
  const { workouts, error: workoutsError, reload: reloadWorkouts } = useClientWorkouts(clientId);
  const { templates, reload: reloadTemplates } = useTemplates();
  const { data: measurements = [] } = useQuery({
    queryKey: clientMeasurementsQueryKey(trainerId, clientId),
    staleTime: 2 * 60_000,
    retry: false,
    queryFn: async () => {
      try {
        return await loadClientMeasurements(clientId);
      } catch (err) {
        console.error('Load measurements error:', err);
        return [];
      }
    },
  });
  const refreshClientCaches = async () => {
    await Promise.all([
      reloadClient(),
      queryClient.invalidateQueries({ queryKey: activeClientsQueryKey(trainerId), exact: true }),
      queryClient.invalidateQueries({ queryKey: ['workouts', trainerId, 'day'] }),
    ]);
  };
  const { preview: templatePreview, bindTemplatePress } = useTemplateHoldPreview();
  const { preview: workoutPreview, bindWorkoutPress } = useWorkoutHoldPreview();
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [tplTab, setTplTab] = useState<'ready' | 'my' | 'clients'>('ready');
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showEditData, setShowEditData] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTemplateId, setDeleteTemplateId] = useState<string | null>(null);
  const [pendingWorkout, setPendingWorkout] = useState<{ id: string; clientId: string; trainerId: string } | null>(null);
  const [workoutDeleteBusy, setWorkoutDeleteBusy] = useState(false);
  const workoutDeleteLock = useRef(false);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [showDateSearch, setShowDateSearch] = useState(false);
  const [searchDate, setSearchDate] = useState('');
  const [foundWorkouts, setFoundWorkouts] = useState<{ id: string; client_id: string; trainer_id: string; name: string; scheduled_date: string; completed_at: string | null; status: string }[]>([]);
  const clientFoundWorkouts = foundWorkouts.filter(w => w.client_id === clientId && w.trainer_id === trainerId);
  const [showCompletedModal, setShowCompletedModal] = useState(false);
  const [showMeasurementsModal, setShowMeasurementsModal] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<{ workoutId: string; date: string; time: string } | null>(null);
  const [editingMeasurementId, setEditingMeasurementId] = useState<string | null>(null);
  const [expandedMeasurementId, setExpandedMeasurementId] = useState<string | null>(null);
  const [measurementDraft, setMeasurementDraft] = useState(emptyMeasurementDraft);
  const measurementRefs = useRef<Record<MeasurementFocusKey, HTMLInputElement | HTMLTextAreaElement | null>>({
    weight: null,
    chest: null,
    waist: null,
    hips: null,
    biceps: null,
    thigh: null,
    calf: null,
    notes: null,
  });

  // Profile edit
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editColor, setEditColor] = useState<ClientColorId | null>(null);
  const [showProNotice, setShowProNotice] = useState(false);

  // Data edit
  const [editWeight, setEditWeight] = useState('');
  const [editGoal, setEditGoal] = useState('');
  const [editLimitations, setEditLimitations] = useState('');

  const [saving, setSaving] = useState(false);
  const [applying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [creatingWorkout, setCreatingWorkout] = useState(false);
  const creatingWorkoutRef = useRef(false);
  useTrialActivity(creatingWorkout);
  const backScreen = returnTo === 'dashboard' ? 'dashboard' : 'clients';
  const goBack = () => onNavigate(backScreen);

  const createWorkoutToday = async () => {
    if (creatingWorkoutRef.current) return;
    if (!navigator.onLine) {
      alert('Для создания тренировки нужно подключение к интернету. Подключитесь и повторите попытку.');
      return;
    }
    creatingWorkoutRef.current = true;
    setCreatingWorkout(true);
    const identity = captureTrainerIdentity();
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    try {
      const workoutId = await scheduleEmptyWorkout(clientId, date, null);
      if (!isTrainerIdentityCurrent(identity)) return;
      await queryClient.invalidateQueries({ queryKey: ['workouts', trainerId] });
      if (!isTrainerIdentityCurrent(identity)) return;
      onNavigate('progression', { workoutId, clientId, returnTo: 'client' });
    } catch (error) {
      if (!isTrainerIdentityCurrent(identity)) return;
      const code = (error as { code?: string }).code;
      alert(code === '42501'
        ? 'Создание тренировки недоступно. Проверьте текущий тариф и доступ к клиенту.'
        : 'Не удалось подтвердить создание тренировки. Проверьте подключение и повторите попытку: будет проверен исходный запрос.');
    } finally {
      creatingWorkoutRef.current = false;
      setCreatingWorkout(false);
    }
  };

  const sb: Record<string, string> = { completed: 'badge-green', scheduled: 'badge-blue', draft: 'badge-gray', skipped: 'badge-red' };
  const statusRu: Record<string, string> = { completed: 'Завершена', scheduled: 'Запланировано', draft: 'Черновик', skipped: 'Пропущена' };
  const goalMode = useMemo(() => parseGoalMode(client?.goal), [client?.goal]);

  const latestMeasurement = measurements[0];
  const clientExtra = useMemo(
    () => loadTrainerClientExtra(getTrainerId(), clientId),
    [clientId],
  );

  const measurementDeltaClass = (delta: number | null) => {
    if (delta == null || delta === 0 || goalMode === 'neutral') return 'text-gray-400 bg-gray-50';
    const good = goalMode === 'increase' ? delta > 0 : delta < 0;
    return good ? 'text-emerald-700 bg-emerald-50' : 'text-red-600 bg-red-50';
  };

  const measurementDeltaText = (current: number | null | undefined, previous: number | null | undefined, unit: string) => {
    if (current == null || previous == null) return null;
    const delta = Math.round((current - previous) * 10) / 10;
    if (delta === 0) return { delta, text: `0 ${unit}` };
    return { delta, text: `${delta > 0 ? '+' : ''}${delta} ${unit}` };
  };

  const previousMeasurementValue = (field: MeasurementField, startIndex = 0) => {
    for (let i = startIndex; i < measurements.length; i += 1) {
      const value = measurements[i]?.[field];
      if (value != null) return value;
    }
    return null;
  };

  const resetMeasurementForm = () => {
    setEditingMeasurementId(null);
    setMeasurementDraft(emptyMeasurementDraft());
  };

  const editMeasurement = (measurement: ClientMeasurement) => {
    setEditingMeasurementId(measurement.id);
    setMeasurementDraft({
      measured_at: measurement.measured_at,
      weight: measurement.weight?.toString() ?? '',
      chest: measurement.chest?.toString() ?? '',
      waist: measurement.waist?.toString() ?? '',
      hips: measurement.hips?.toString() ?? '',
      biceps: measurement.biceps?.toString() ?? '',
      thigh: measurement.thigh?.toString() ?? '',
      calf: measurement.calf?.toString() ?? '',
      notes: measurement.notes ?? '',
    });
  };

  const draftNumber = (key: MeasurementField) => {
    const value = measurementDraft[key];
    return value === '' ? null : parseFloat(value.replace(',', '.'));
  };

  const saveMeasurement = async () => {
    setSaving(true);
    try {
      const payloadValue = (field: MeasurementField) => {
        const value = draftNumber(field);
        return editingMeasurementId ? value : value ?? previousMeasurementValue(field);
      };
      const payload = {
        measured_at: measurementDraft.measured_at,
        weight: payloadValue('weight'),
        chest: payloadValue('chest'),
        waist: payloadValue('waist'),
        hips: payloadValue('hips'),
        biceps: payloadValue('biceps'),
        thigh: payloadValue('thigh'),
        calf: payloadValue('calf'),
        notes: measurementDraft.notes.trim(),
      };

      const nextMeasurements = await saveClientMeasurement(clientId, payload, editingMeasurementId);
      queryClient.setQueryData(
        clientMeasurementsQueryKey(trainerId, clientId),
        nextMeasurements,
      );
      await refreshClientCaches();
      resetMeasurementForm();
    } catch (err) {
      console.error('Save measurement error:', err);
      alert('Не удалось сохранить замер. Проверьте подключение и миграции базы.');
    } finally {
      setSaving(false);
    }
  };

  const removeMeasurement = async (measurement: ClientMeasurement) => {
    if (!window.confirm('Удалить этот замер?')) return;
    try {
      const nextMeasurements = await deleteClientMeasurement(clientId, measurement.id);
      if (editingMeasurementId === measurement.id) resetMeasurementForm();
      setExpandedMeasurementId(current => current === measurement.id ? null : current);
      queryClient.setQueryData(
        clientMeasurementsQueryKey(trainerId, clientId),
        nextMeasurements,
      );
      await refreshClientCaches();
    } catch (err) {
      console.error('Delete measurement error:', err);
      alert('Не удалось удалить замер. Попробуйте ещё раз.');
    }
  };

  const focusNextMeasurementField = (field: MeasurementFocusKey) => {
    const nextField = measurementFocusOrder[measurementFocusOrder.indexOf(field) + 1];
    if (nextField) measurementRefs.current[nextField]?.focus();
  };

  const handleMeasurementEnter = (event: React.KeyboardEvent<HTMLInputElement>, field: MeasurementFocusKey) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    focusNextMeasurementField(field);
  };

  const openEditProfile = () => {
    if (client) {
      setEditFirstName(client.first_name);
      setEditLastName(client.last_name);
      setEditPhone(clientExtra.phone || client.phone || '');
      setEditEmail(clientExtra.email || client.email || '');
      setEditColor(normalizeClientColor(client.color_label));
      setShowEditProfile(true);
    }
  };

  const openEditData = () => {
    if (client) {
      setEditWeight(client.weight?.toString() || '');
      setEditGoal(client.goal || '');
      setEditLimitations(client.limitations || '');
      setShowEditData(true);
    }
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const nextEmail = editEmail.trim();
      const nextPhone = editPhone.trim();
      saveTrainerClientExtra(getTrainerId(), clientId, { email: nextEmail, phone: nextPhone });
      const { data: updatedClient, error } = await supabase.from('clients').update({
        first_name: editFirstName.trim(),
        last_name: editLastName.trim(),
        phone: nextPhone || null,
        email: nextEmail || null,
        ...(hasProPersonalization(getTrainerId()) ? { color_label: editColor } : {}),
      }).eq('id', clientId).eq('trainer_id', getTrainerId()).select('id').maybeSingle();
      if (error) throw error;
      if (!updatedClient) throw new Error('Client unavailable');
      setShowEditProfile(false);
      await refreshClientCaches();
    } catch (err) {
      console.error('Save profile error:', err);
      alert('Не удалось сохранить профиль клиента.');
    } finally {
      setSaving(false);
    }
  };

  const saveClientData = async () => {
    setSaving(true);
    try {
      const nextMeasurements = await saveClientDataService(clientId, {
        weight: editWeight ? parseFloat(editWeight.replace(',', '.')) : null,
        goal: editGoal.trim(),
        limitations: editLimitations.trim(),
      }, latestMeasurement ?? null);
      setShowEditData(false);
      queryClient.setQueryData(
        clientMeasurementsQueryKey(trainerId, clientId),
        nextMeasurements,
      );
      await refreshClientCaches();
    } catch (err) {
      console.error('Save client data error:', err);
      alert('Не удалось сохранить данные клиента.');
    } finally {
      setSaving(false);
    }
  };

  const deleteClient = async () => {
    setDeleting(true);
    try {
      const { data, error } = await supabase
        .from('clients')
        .delete()
        .eq('id', clientId)
        .eq('trainer_id', trainerId)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Client was not found or cannot be deleted');

      clearClientBrowserData(trainerId, clientId);
      queryClient.removeQueries({ queryKey: clientDetailQueryKey(trainerId, clientId), exact: true });
      await queryClient.invalidateQueries({ queryKey: activeClientsQueryKey(trainerId), exact: true });
      onNavigate('clients');
    } catch (error) {
      console.error('Delete client error:', error);
      alert('Не удалось удалить клиента. Попробуйте ещё раз.');
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const deleteTemplate = async (id: string) => {
    setDeleting(true);
    try {
      const template = templates.find(item => item.id === id);
      await deleteWorkoutTemplate(id, template?.category === 'client' ? clientId : undefined);
      setDeleteTemplateId(null);
      await reloadTemplates();
    } catch (error) {
      console.error('Delete client template error:', error);
      alert('Не удалось удалить шаблон клиента. Попробуйте ещё раз.');
    } finally {
      setDeleting(false);
    }
  };

  const requestDeleteWorkout = (id: string) => {
    const workout = workouts.find(w => w.id === id) ?? clientFoundWorkouts.find(w => w.id === id);
    if (workoutDeleteLock.current || !workout || workout.client_id !== clientId || workout.trainer_id !== trainerId) return;
    setPendingWorkout({ id, clientId, trainerId });
  };

  const deleteWorkout = async () => {
    if (!pendingWorkout || workoutDeleteLock.current || pendingWorkout.clientId !== clientId || pendingWorkout.trainerId !== getTrainerId()) return;
    const id = pendingWorkout.id;
    const workout = workouts.find(item => item.id === id) ?? clientFoundWorkouts.find(item => item.id === id);
    if (!workout || workout.client_id !== clientId || workout.trainer_id !== trainerId) return;
    const identity = captureTrainerIdentity();
    workoutDeleteLock.current = true;
    setWorkoutDeleteBusy(true);
    try {
      await deleteWorkoutCompletely(id);
      if (!isTrainerIdentityCurrent(identity)) return;
      setPendingWorkout(null);
      setFoundWorkouts(rows => rows.filter(row => row.id !== id));
      queryClient.setQueryData(clientWorkoutsQueryKey(trainerId, clientId), (rows: typeof workouts | undefined) => rows?.filter(row => row.id !== id));
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: workoutDetailQueryKey(trainerId, id),
        exact: true,
        refetchType: 'none',
      }),
      queryClient.invalidateQueries({ queryKey: clientWorkoutsQueryKey(trainerId, clientId), exact: true }),
      queryClient.invalidateQueries({ queryKey: scheduleSlotsQueryKey(trainerId, clientId), exact: true }),
      workout?.scheduled_date
        ? queryClient.invalidateQueries({
          queryKey: dashboardDayWorkoutsQueryKey(trainerId, workout.scheduled_date),
          exact: true,
        })
        : Promise.resolve(),
      workout?.scheduled_date
        ? queryClient.invalidateQueries({
          queryKey: dashboardMonthWorkoutsQueryKey(trainerId, workout.scheduled_date.slice(0, 7)),
          exact: true,
        })
        : Promise.resolve(),
    ]);
    } catch (error) {
      if (isTrainerIdentityCurrent(identity)) alert((error as Error).message || 'Не удалось удалить тренировку. Проверьте подключение и повторите попытку.');
    } finally {
      workoutDeleteLock.current = false;
      setWorkoutDeleteBusy(false);
    }
  };

  const scheduledWorkouts = workouts.filter(w => w.status === 'scheduled');
  const completedWorkouts = workouts.filter(w => w.status === 'completed').sort(compareWorkoutHistory);
  const nextWorkout = scheduledWorkouts[0];

  const openScheduleEditor = (workout: { id: string; scheduled_date: string | null; scheduled_time?: string | null }) => {
    setEditingSchedule({
      workoutId: workout.id,
      date: workout.scheduled_date ?? '',
      time: workout.scheduled_time?.substring(0, 5) ?? '',
    });
  };

  const saveWorkoutSchedule = async () => {
    if (!editingSchedule) return;
    const previousDate = workouts.find(item => item.id === editingSchedule.workoutId)?.scheduled_date ?? null;
    let resultingWorkoutId: string;
    try {
      resultingWorkoutId = await rescheduleWorkout(
        editingSchedule.workoutId,
        editingSchedule.date,
        editingSchedule.time || null,
      );
    } catch (error) {
      console.error('Reschedule workout error:', error);
      alert((error as { code?: string })?.code === '23505'
        ? 'На это время уже назначена заполненная тренировка. Обе тренировки сохранены; выберите другое время.'
        : 'Не удалось перенести тренировку. Изменения не сохранены.');
      return;
    }
    const workoutId = editingSchedule.workoutId;
    const nextDate = editingSchedule.date;
    queryClient.setQueryData(clientWorkoutsQueryKey(trainerId, clientId), current =>
      reconcileRescheduledWorkouts(current as typeof workouts | undefined, workoutId, resultingWorkoutId, nextDate || null, editingSchedule.time || null));
    setEditingSchedule(null);
    const dates = new Set([previousDate, nextDate].filter((date): date is string => Boolean(date)));
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: workoutDetailQueryKey(trainerId, workoutId), exact: true, refetchType: 'none',
      }),
      resultingWorkoutId !== workoutId
        ? queryClient.invalidateQueries({
          queryKey: workoutDetailQueryKey(trainerId, resultingWorkoutId), exact: true, refetchType: 'none',
        })
        : Promise.resolve(),
      queryClient.invalidateQueries({ queryKey: clientWorkoutsQueryKey(trainerId, clientId), exact: true }),
      queryClient.invalidateQueries({ queryKey: scheduleSlotsQueryKey(trainerId, clientId), exact: true }),
      ...[...dates].flatMap(date => [
        queryClient.invalidateQueries({ queryKey: dashboardDayWorkoutsQueryKey(trainerId, date), exact: true }),
        queryClient.invalidateQueries({ queryKey: dashboardMonthWorkoutsQueryKey(trainerId, date.slice(0, 7)), exact: true }),
      ]),
    ]);
  };

  const resetWorkoutSchedule = async () => {
    if (!editingSchedule) return;
    const previousDate = workouts.find(item => item.id === editingSchedule.workoutId)?.scheduled_date ?? null;
    await rescheduleWorkout(editingSchedule.workoutId, '', null);
    const workoutId = editingSchedule.workoutId;
    queryClient.setQueryData(clientWorkoutsQueryKey(trainerId, clientId), current =>
      reconcileRescheduledWorkouts(current as typeof workouts | undefined, workoutId, workoutId, null, null));
    setEditingSchedule(null);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: workoutDetailQueryKey(trainerId, workoutId), exact: true, refetchType: 'none',
      }),
      queryClient.invalidateQueries({ queryKey: clientWorkoutsQueryKey(trainerId, clientId), exact: true }),
      queryClient.invalidateQueries({ queryKey: scheduleSlotsQueryKey(trainerId, clientId), exact: true }),
      previousDate
        ? queryClient.invalidateQueries({ queryKey: dashboardDayWorkoutsQueryKey(trainerId, previousDate), exact: true })
        : Promise.resolve(),
      previousDate
        ? queryClient.invalidateQueries({
          queryKey: dashboardMonthWorkoutsQueryKey(trainerId, previousDate.slice(0, 7)), exact: true,
        })
        : Promise.resolve(),
    ]);
  };

  const searchByDate = async () => {
    if (!searchDate) return;
    const { data } = await supabase.from('workouts')
      .select('id, client_id, trainer_id, name, scheduled_date, completed_at, status')
      .eq('client_id', clientId)
      .eq('trainer_id', getTrainerId())
      .eq('scheduled_date', searchDate);
    setFoundWorkouts((data as any) ?? []);
  };

  const applyTemplate = (templateId: string) => {
    setShowTemplatePicker(false);
    onNavigate('workout-builder', { clientId, templateId, returnTo: 'client' });
  };
  if (cLoading) return <div className="pb-20"><div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100 px-4 py-4"><div className="animate-pulse h-5 bg-gray-200 rounded w-32" /></div></div>;
  if (!client) return (
    <div className="pb-20">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100 px-4 py-4">
        <button onClick={goBack} className="btn-ghost gap-1.5 text-sm px-2"><ArrowLeft className="w-4 h-4" />Назад</button>
      </div>
      <div className="px-4 pt-12 text-center"><p className="text-gray-400 text-sm">Клиент недоступен. Проверьте подключение и текущий тариф; данные сохранены.</p></div>
    </div>
  );

  const lastWorkout = completedWorkouts[0];
  const historyWorkouts = workouts.filter(w => w.id !== nextWorkout?.id).sort(compareWorkoutHistory);

  return (
    <div className="pb-20 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center gap-3">
          <button onClick={goBack} className="btn-ghost px-2 py-1.5"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="flex min-w-0 flex-1 items-center gap-2 text-lg font-bold text-gray-900">
            {hasProPersonalization(getTrainerId()) && clientColorValue(client.color_label) && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: clientColorValue(client.color_label)! }} aria-label="Цветовая метка клиента" />}
            <span data-no-translate className="min-w-0 [overflow-wrap:anywhere]">{client.first_name} {client.last_name}</span>
          </h1>
          <button onClick={openEditProfile} className="btn-ghost px-2 py-1.5"><Pencil className="w-4 h-4 text-gray-400" /></button>
        </div>
      </div>

      <div className="px-4 pt-4 space-y-4">
        <section className="cf-client-context">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 px-1 text-sm text-gray-600">
            {client.goal && <span data-no-translate className="max-w-full truncate">{client.goal}</span>}
            {client.goal && (latestMeasurement?.weight ?? client.weight) != null && <span aria-hidden="true">·</span>}
            {(latestMeasurement?.weight ?? client.weight) != null && <span>{latestMeasurement?.weight ?? client.weight} кг</span>}
            {(client.goal || (latestMeasurement?.weight ?? client.weight) != null) && client.limitations && <span aria-hidden="true">·</span>}
            {client.limitations && <span data-no-translate className="inline-flex min-w-0 items-center gap-1 text-amber-700"><AlertTriangle className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{client.limitations}</span></span>}
          </div>
          <div className="grid grid-cols-3 divide-x divide-gray-100 rounded-xl bg-white py-2 shadow-sm shadow-gray-100/50">
            <button onClick={() => setShowCompletedModal(true)} className="pressable px-2 py-1 text-center">
              <p className="text-lg font-bold text-gray-900">{completedWorkouts.length}</p>
              <span className="inline-flex items-center justify-center gap-0.5 text-[10px] text-gray-500 uppercase tracking-wider">
                Готово <ChevronRight className="w-3 h-3" />
              </span>
            </button>
            <button onClick={() => setShowPlanModal(true)} className="pressable px-2 py-1 text-center">
              <p className="text-lg font-bold text-gray-900">{scheduledWorkouts.length}</p>
              <span className="inline-flex items-center justify-center gap-0.5 text-[10px] text-gray-500 uppercase tracking-wider">
                План <ChevronRight className="w-3 h-3" />
              </span>
            </button>
            <div className="px-2 py-1 text-center">
              <p className="text-lg font-bold text-emerald-600">{completionRate(workouts)}%</p>
              <p className="text-[10px] text-gray-400 uppercase tracking-wider">Выполнение</p>
            </div>
          </div>
        </section>

        <div>
          <button onClick={createWorkoutToday} disabled={creatingWorkout} aria-busy={creatingWorkout} className="btn-primary w-full gap-2 py-3 text-sm">
            <Plus className="w-4 h-4" />Новая тренировка
          </button>
        </div>

        {workoutsError && <p role="alert" className="mx-4 mt-3 text-xs text-amber-700">Не удалось обновить историю тренировок. Сохранённые данные не удалены. <button type="button" className="underline" onClick={() => { void reloadWorkouts(); }}>Повторить загрузку</button></p>}
      {/* Next Workout - Primary Focus */}
        {nextWorkout ? (
          <div>
            <h3 className="text-xs font-semibold text-gray-900 uppercase tracking-widest mb-3">Следующая тренировка</h3>
            <ClientWorkoutSurface onDelete={() => requestDeleteWorkout(nextWorkout.id)} disabled={workoutDeleteBusy}><div className="card p-4 w-full text-left hover:border-gray-200 transition-colors border-primary-100 bg-primary-50/30">
              <div className="flex items-center justify-between">
                <button
                  onClick={() => onNavigate('progression', { workoutId: nextWorkout.id, clientId: client.id })}
                  className="flex-1 min-w-0"
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary-500 shrink-0" />
                    <p className="text-sm font-semibold text-gray-900 truncate">{nextWorkout.name}</p>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 text-xs text-gray-400">
                    <span>{nextWorkout.scheduled_date ?? 'Без даты'}</span>
                    <span className="badge-blue">{statusRu[nextWorkout.status] ?? nextWorkout.status}</span>
                  </div>
                </button>
                <div className="flex items-center gap-2">
                    <button
                      onClick={() => openScheduleEditor(nextWorkout)}
                      className="p-2 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                      title="Изменить дату и время"
                    >
                      <Calendar className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onNavigate('workout-builder', { clientId: client.id, workoutId: nextWorkout.id })}
                      className="p-2 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                      title="Редактировать тренировку"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                </div>
              </div>
            </div></ClientWorkoutSurface>
          </div>
        ) : (
          <div>
            <h3 className="text-xs font-semibold text-gray-900 uppercase tracking-widest mb-3">Следующая тренировка</h3>
            <div className="card p-6 text-center">
              <Dumbbell className="w-6 h-6 text-gray-300 mx-auto mb-2" />
              <p className="text-sm text-gray-400">Тренировка не запланирована</p>
              <button onClick={() => onNavigate('workout-builder', { clientId: client.id })} className="btn-primary mt-3 gap-1.5 text-xs px-3 py-2">
                <Plus className="w-3 h-3" />Создать
              </button>
            </div>
          </div>
        )}

        {/* Last Workout - Secondary */}
        {lastWorkout && lastWorkout.id !== nextWorkout?.id && (
          <div>
            <h3 className="text-xs font-semibold text-gray-900 uppercase tracking-widest mb-3">Предыдущая тренировка</h3>
            <ClientWorkoutSurface onDelete={() => requestDeleteWorkout(lastWorkout.id)} disabled={workoutDeleteBusy}><div className="card p-3"><button {...bindWorkoutPress(lastWorkout, () => onNavigate('progression', { workoutId: lastWorkout.id, clientId: client.id }))}
              className="w-full text-left data-[pressed=true]:bg-gray-50 transition-colors">
              <div className="flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Dumbbell className="w-4 h-4 text-gray-400 shrink-0" />
                    <p className="text-sm font-semibold text-gray-900 truncate">{lastWorkout.name}</p>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 text-xs text-gray-400">
                    <Calendar className="w-3 h-3" />
                    <span>{lastWorkout.scheduled_date ?? 'Без даты'}</span>
                    <span className="badge-green">{statusRu[lastWorkout.status] ?? lastWorkout.status}</span>
                  </div>
                </div>
              </div>
            </button><WorkoutHistoryComment notes={lastWorkout.notes} /></div></ClientWorkoutSurface>
          </div>
        )}

        {/* History - Collapsible */}
        {workouts.length > 0 && (
          <div>
            <button type="button" onClick={() => setShowHistory(value => !value)} aria-expanded={showHistory} aria-controls="client-workout-history"
              className="w-full mb-3 flex items-center justify-between gap-2 py-2 min-h-11 text-left">
              <span className="text-xs font-semibold text-gray-900 uppercase tracking-widest">История тренировок ({historyWorkouts.length})</span>
              <span className="flex items-center gap-1 text-xs text-gray-500">{showHistory ? <>Свернуть <ChevronUp className="w-3 h-3" /></> : <>Показать <ChevronDown className="w-3 h-3" /></>}</span>
            </button>
            {showHistory && (
              <>
                <div id="client-workout-history" className="card divide-y divide-gray-50">
                  {historyWorkouts.map(w => {
                    const openWorkout = () => onNavigate('progression', { workoutId: w.id, clientId: client.id });
                    const pressProps = w.status === 'completed' ? bindWorkoutPress(w, openWorkout) : { onClick: openWorkout };
                    return (
                      <ClientWorkoutSurface key={w.id} onDelete={() => requestDeleteWorkout(w.id)} disabled={workoutDeleteBusy}><div className="flex items-center gap-2 p-3.5 hover:bg-gray-50 transition-colors">
                        <div className="min-w-0 flex-1">
                        <button
                          {...pressProps}
                          className="w-full min-w-0 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-gray-900 truncate">{w.name}</p>
                            <span className={sb[w.status] ?? 'badge-gray'}>{statusRu[w.status] ?? w.status}</span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <Calendar className="w-3 h-3 text-gray-300" />
                            <p className="text-xs text-gray-400">{w.scheduled_date ?? 'Без даты'}</p>
                          </div>
                        </button>
                        <WorkoutHistoryComment notes={w.notes} />
                        </div>
                      </div></ClientWorkoutSurface>
                    );
                  })}
                </div>
              </>
            )}

          </div>
        )}
        {/* Client Data */}
        <details className="cf-metadata-disclosure">
          <summary>Замеры и сведения о клиенте</summary>
          <div className="px-4 pb-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-gray-900 uppercase tracking-widest">Данные клиента</h3>
            <button onClick={openEditData} className="btn-ghost p-1.5" aria-label="Редактировать данные клиента"><Pencil className="w-4 h-4 text-primary-600" /></button>
          </div>
          <div className="divide-y divide-gray-100 rounded-xl bg-white">
            {(latestMeasurement?.weight ?? client.weight) != null ? (
              <button
                onClick={() => setShowMeasurementsModal(true)}
                className="p-3.5 flex items-center gap-3 w-full text-left hover:bg-gray-50 transition-colors"
              >
                <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center shrink-0"><Weight className="w-4 h-4 text-primary-500" /></div>
                <div className="flex-1"><p className="text-sm font-medium text-gray-900">{latestMeasurement?.weight ?? client.weight} кг</p><p className="text-xs text-gray-400">Последний вес</p></div>
                <span className="text-xs font-medium text-primary-600 bg-primary-50 px-2 py-1 rounded-full">Замеры</span>
                <ChevronRight className="w-4 h-4 text-gray-300" />
              </button>
            ) : (
              <button
                onClick={() => setShowMeasurementsModal(true)}
                className="p-3.5 flex items-center gap-3 w-full text-left hover:bg-gray-50 transition-colors"
              >
                <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0"><Ruler className="w-4 h-4 text-gray-400" /></div>
                <div className="flex-1"><p className="text-sm font-medium text-gray-400">Замеры</p><p className="text-xs text-gray-400">Добавить</p></div>
                <ChevronRight className="w-4 h-4 text-gray-300" />
              </button>
            )}
            {client.measurement_notes && (
              <div className="p-3.5 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center shrink-0"><FileText className="w-4 h-4 text-blue-500" /></div>
                <div className="flex-1"><p data-no-translate className="text-sm font-medium text-gray-900">{client.measurement_notes}</p><p className="text-xs text-gray-400">Замеры и комментарии</p></div>
              </div>
            )}
            {client.notes && (
              <div className="p-3.5 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0"><FileText className="w-4 h-4 text-gray-500" /></div>
                <div className="flex-1"><p data-no-translate className="text-sm font-medium text-gray-900">{client.notes}</p><p className="text-xs text-gray-400">Заметки</p></div>
              </div>
            )}
            {!client.weight && !client.measurement_notes && !client.notes && (
              <div className="p-6 text-center"><p className="text-xs text-gray-400">Данные не заполнены</p></div>
            )}
          </div>
          </div>
        </details>
      </div>

      {/* Template Picker Modal with Tabs */}
      {showTemplatePicker && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
          <div className="bg-white w-full max-h-[70vh] rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900">Выбрать шаблон</h2>
                <button onClick={() => setShowTemplatePicker(false)} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
              </div>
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
                  onClick={() => setTplTab(tab.id as any)}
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
                      <button key={t.id} {...bindTemplatePress(t, () => applyTemplate(t.id))} disabled={applying} className="w-full select-none text-left p-4 hover:bg-gray-50 border-b border-gray-50 data-[pressed=true]:bg-primary-50 [-webkit-touch-callout:none]">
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
                        <button {...bindTemplatePress(t, () => applyTemplate(t.id))} disabled={applying} className="flex-1 select-none text-left min-w-0 [-webkit-touch-callout:none]">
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
                  {templates.filter(t => t.category === 'client' && t.client_id === clientId).length > 0 ? (
                    templates.filter(t => t.category === 'client' && t.client_id === clientId).map(t => (
                      <div key={t.id} className="flex items-center gap-2 p-4 hover:bg-gray-50 border-b border-gray-50 group">
                        <button {...bindTemplatePress(t, () => applyTemplate(t.id))} disabled={applying} className="flex-1 select-none text-left min-w-0 [-webkit-touch-callout:none]">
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

      {/* Delete Template/Workout Confirmation */}
      {deleteTemplateId && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            <h3 className="text-base font-bold text-gray-900 mb-2">
              Удалить шаблон?
            </h3>
            <p className="text-sm text-gray-500 mb-4">
              Шаблон будет удален, уже созданные по нему тренировки не изменятся.
            </p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteTemplateId(null)} className="btn-secondary flex-1">Отмена</button>
              <button
                onClick={() => void deleteTemplate(deleteTemplateId)}
                disabled={deleting}
                className="bg-red-500 text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-red-600 disabled:opacity-50 flex-1"
              >
                {deleting ? 'Удаляем...' : 'Удалить шаблон'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {showEditProfile && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
          <div className="bg-white w-full rounded-t-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900">Редактировать профиль</h2>
                <button onClick={() => setShowEditProfile(false)} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="flex justify-center">
                <div className={`w-20 h-20 rounded-2xl ${editColor ? '' : 'bg-gradient-to-br from-primary-400 to-primary-600'} flex items-center justify-center text-white text-2xl font-bold`} style={editColor ? { backgroundColor: clientColorValue(editColor)! } : undefined}>
                  {editFirstName[0]}{editLastName[0]}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-gray-400 uppercase tracking-wider">Имя</label>
                  <input type="text" value={editFirstName} onChange={e => setEditFirstName(e.target.value)} className="input-field mt-0.5" />
                </div>
                <div>
                  <label className="text-[10px] text-gray-400 uppercase tracking-wider">Фамилия</label>
                  <input type="text" value={editLastName} onChange={e => setEditLastName(e.target.value)} className="input-field mt-0.5" />
                </div>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Телефон</label>
                <input type="tel" value={editPhone} onChange={e => setEditPhone(e.target.value)} placeholder="+7 (999) 123-45-67" className="input-field mt-0.5" />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Email</label>
                <input type="email" value={editEmail} onChange={e => setEditEmail(e.target.value)} placeholder="client@email.com" className="input-field mt-0.5" />
              </div>
              <div>
                <p className="mb-2 text-[10px] uppercase tracking-wider text-gray-400">Цветовая метка · Pro</p>
                {hasProPersonalization(getTrainerId()) ? <div className="flex flex-wrap gap-2" role="group" aria-label="Цветовая метка клиента">
                  <button type="button" onClick={() => setEditColor(null)} aria-label="Без метки" aria-pressed={editColor === null}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 text-xs text-gray-500">—</button>
                  {CLIENT_COLORS.map(color => <button key={color.id} type="button" onClick={() => setEditColor(color.id)}
                    aria-label={color.label} aria-pressed={editColor === color.id} title={color.label}
                    className={`h-9 w-9 rounded-full border-2 ${editColor === color.id ? 'border-gray-900' : 'border-transparent'}`}
                    style={{ backgroundColor: color.value }} />)}
                </div> : <button type="button" onClick={() => setShowProNotice(true)} className="btn-secondary w-full text-sm">Доступно в CoachMode Pro</button>}
              </div>
            </div>
            <div className="p-4 border-t border-gray-100 space-y-2">
              <button onClick={saveProfile} disabled={saving} className="btn-primary w-full py-3">
                {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : 'Сохранить'}
              </button>
              <button onClick={() => setShowDeleteConfirm(true)} className="w-full py-2.5 text-red-500 text-sm font-medium hover:text-red-600 flex items-center justify-center gap-2">
                <Trash2 className="w-4 h-4" />Удалить клиента
              </button>
            </div>
          </div>
        </div>
      )}
      {showProNotice && <ProFeatureNotice onClose={() => setShowProNotice(false)} />}

      {/* Delete Client Confirmation */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            <h3 className="text-base font-bold text-gray-900 mb-2">Удалить клиента?</h3>
            <p className="text-sm text-gray-500 mb-4">Все тренировки клиента будут также удалены. Это действие нельзя отменить.</p>
            <div className="flex gap-2">
              <button onClick={() => setShowDeleteConfirm(false)} className="btn-secondary flex-1">Отмена</button>
              <button onClick={deleteClient} disabled={deleting} className="bg-red-500 text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-red-600 flex-1">
                {deleting ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Client Data Modal */}
      {showEditData && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
          <div className="bg-white w-full rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900">Редактировать данные</h2>
                <button onClick={() => setShowEditData(false)} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Вес (кг)</label>
                <input type="number" value={editWeight} onChange={e => setEditWeight(e.target.value)} placeholder="70" className="input-field mt-0.5" step="0.1" />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Цель</label>
                <input type="text" value={editGoal} onChange={e => setEditGoal(e.target.value)} placeholder="Набор массы, похудение..." className="input-field mt-0.5" />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Ограничения</label>
                <textarea value={editLimitations} onChange={e => setEditLimitations(e.target.value)} placeholder="Травмы, ограничения по здоровью..." className="input-field mt-0.5 resize-none" rows={3} />
              </div>
            </div>
            <div className="p-4 border-t border-gray-100">
              <button onClick={saveClientData} disabled={saving} className="btn-primary w-full py-3">
                {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : 'Сохранить изменения'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Plan Modal */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
          <div className="bg-white w-full max-h-[70vh] rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900">Запланированные тренировки</h2>
                <button onClick={() => setShowPlanModal(false)} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <button onClick={() => setShowDateSearch(true)} className="btn-secondary w-full gap-2 mb-2">
                <Search className="w-4 h-4" />Поиск по дате
              </button>
              {scheduledWorkouts.length === 0 ? (
                <div className="text-center py-8">
                  <Calendar className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                  <p className="text-sm text-gray-400">Нет запланированных тренировок</p>
                </div>
              ) : (
                scheduledWorkouts.map(w => (
                  <ClientWorkoutSurface key={w.id} onDelete={() => requestDeleteWorkout(w.id)} disabled={workoutDeleteBusy}><div className="card p-3 flex items-center gap-2 group">
                    <button
                      onClick={() => { setShowPlanModal(false); onNavigate('progression', { workoutId: w.id, clientId: client.id }); }}
                      className="flex-1 text-left"
                    >
                      <p className="text-sm font-medium text-gray-900">{w.name}</p>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {w.scheduled_date ?? 'Без даты'} {w.scheduled_time ? `· ${w.scheduled_time.substring(0, 5)}` : ''}
                      </p>
                    </button>
                    <button
                      onClick={() => openScheduleEditor(w)}
                      className="p-1.5 text-gray-300 hover:text-primary-500 data-[pressed=true]:text-primary-600 transition-colors"
                      aria-label="Изменить дату и время"
                    >
                      <Calendar className="w-4 h-4" />
                    </button>
                  </div></ClientWorkoutSurface>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Date Search Modal */}
      {showDateSearch && (
        <BottomSheet title="Поиск по дате" onClose={() => setShowDateSearch(false)}>
            <div className="space-y-4 pb-2">
              <div>
                <DatePickerField
                  value={searchDate}
                  onChange={setSearchDate}
                  label="Дата тренировки"
                  className="w-full"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setSearchDate('');
                    setFoundWorkouts([]);
                  }}
                  className="btn-secondary flex-1 py-3"
                >
                  Сбросить
                </button>
                <button onClick={searchByDate} disabled={!searchDate} className="btn-primary flex-1 py-3 flex items-center justify-center gap-2">
                  <Search className="w-4 h-4" />Найти
                </button>
              </div>
              {clientFoundWorkouts.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs text-gray-500">Найдено: {clientFoundWorkouts.length}</p>
                  {clientFoundWorkouts.map(w => (
                    <ClientWorkoutSurface key={w.id} onDelete={() => requestDeleteWorkout(w.id)} disabled={workoutDeleteBusy}><button
                      {...(w.status === 'completed'
                        ? bindWorkoutPress(w, () => { setShowDateSearch(false); setShowPlanModal(false); onNavigate('progression', { workoutId: w.id, clientId: client.id }); })
                        : { onClick: () => { setShowDateSearch(false); setShowPlanModal(false); onNavigate('progression', { workoutId: w.id, clientId: client.id }); } })}
                      className="card p-3 w-full text-left hover:border-gray-200"
                    >
                      <p className="text-sm font-medium text-gray-900">{w.name}</p>
                      <p className="text-xs text-gray-400">{w.scheduled_date}</p>
                    </button></ClientWorkoutSurface>
                  ))}
                </div>
              )}
              {clientFoundWorkouts.length === 0 && searchDate && (
                <p className="text-xs text-gray-400 text-center">Тренировок не найдено</p>
              )}
            </div>
        </BottomSheet>
      )}

      {/* Schedule Edit Modal */}
      {editingSchedule && (
        <BottomSheet title="Дата и время" onClose={() => setEditingSchedule(null)}>
            <div className="space-y-3 pb-2">
              <WorkoutMetaEditor
                date={editingSchedule.date}
                onDateChange={value => setEditingSchedule(prev => prev ? { ...prev, date: value } : prev)}
                time={editingSchedule.time}
                onTimeChange={value => setEditingSchedule(prev => prev ? { ...prev, time: value } : prev)}
              />
              <div className="flex gap-2">
                <button onClick={resetWorkoutSchedule} className="btn-secondary flex-1">
                  Сбросить
                </button>
                <button onClick={saveWorkoutSchedule} disabled={!editingSchedule.date} className="btn-primary flex-1">
                  Сохранить
                </button>
              </div>
            </div>
        </BottomSheet>
      )}

      {/* Completed Workouts Modal */}
      {showCompletedModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
          <div className="bg-white w-full max-h-[70vh] rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900">Завершенные тренировки</h2>
                <button onClick={() => setShowCompletedModal(false)} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {completedWorkouts.length === 0 ? (
                <div className="text-center py-8">
                  <TrendingUp className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                  <p className="text-sm text-gray-400">Нет завершенных тренировок</p>
                </div>
              ) : (
                completedWorkouts.map(w => (
                  <ClientWorkoutSurface key={w.id} onDelete={() => requestDeleteWorkout(w.id)} disabled={workoutDeleteBusy}><div className="card p-3 group">
                    <button
                      {...bindWorkoutPress(w, () => { setShowCompletedModal(false); onNavigate('progression', { workoutId: w.id, clientId: client.id }); })}
                      className="w-full text-left"
                    >
                      <p className="text-sm font-medium text-gray-900">{w.name}</p>
                      <p className="text-xs text-gray-400 mt-0.5">{w.scheduled_date ?? 'Без даты'}</p>
                    </button>
                    <WorkoutHistoryComment notes={w.notes} />
                  </div></ClientWorkoutSurface>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Measurements Modal */}
      {showMeasurementsModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
          <div className="bg-white w-full max-h-[88vh] rounded-t-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900">{editingMeasurementId ? 'Редактировать замер' : 'Замеры'}</h2>
                <button onClick={() => { setShowMeasurementsModal(false); resetMeasurementForm(); }} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="flex justify-center">
                <DatePickerField
                  value={measurementDraft.measured_at}
                  onChange={value => setMeasurementDraft(prev => ({ ...prev, measured_at: value }))}
                  label="Дата замера"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                {measurementFields.map(field => {
                  const editingIndex = editingMeasurementId
                    ? measurements.findIndex(measurement => measurement.id === editingMeasurementId)
                    : -1;
                  const compareValue = editingMeasurementId
                    ? previousMeasurementValue(field.key, editingIndex + 1)
                    : previousMeasurementValue(field.key);
                  const currentValue = draftNumber(field.key);
                  const delta = measurementDeltaText(currentValue, compareValue, field.unit);

                  return (
                    <div key={field.key}>
                      <label className="text-[10px] text-gray-400 uppercase tracking-wider">{field.label} ({field.unit})</label>
                      <input
                        type="number"
                        value={measurementDraft[field.key]}
                        onChange={e => setMeasurementDraft(prev => ({ ...prev, [field.key]: e.target.value }))}
                        onKeyDown={e => handleMeasurementEnter(e, field.key)}
                        ref={element => { measurementRefs.current[field.key] = element; }}
                        tabIndex={measurementFocusOrder.indexOf(field.key) + 1}
                        className="input-field mt-0.5 w-full"
                        placeholder={field.placeholder}
                        step="0.1"
                      />
                      {delta && (
                        <span className={`inline-flex mt-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${measurementDeltaClass(delta.delta)}`}>
                          {delta.text}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Комментарии</label>
                <textarea
                  value={measurementDraft.notes}
                  onChange={e => setMeasurementDraft(prev => ({ ...prev, notes: e.target.value }))}
                  ref={element => { measurementRefs.current.notes = element; }}
                  tabIndex={measurementFocusOrder.indexOf('notes') + 1}
                  className="input-field mt-0.5 w-full resize-none"
                  rows={3}
                  placeholder="Заметки о прогрессе..."
                />
              </div>
              <div className="flex gap-2">
                {editingMeasurementId && (
                  <button onClick={resetMeasurementForm} className="btn-secondary flex-1">Отменить редактирование</button>
                )}
                <button onClick={saveMeasurement} disabled={saving} className="btn-primary flex-1 py-3">
                  {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : 'Сохранить'}
                </button>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-gray-900 uppercase tracking-widest">История</h3>
                <PerformanceTrend label="Вес тела" unit="кг" points={[...measurements].reverse().filter(item => item.weight != null).map(item => ({ date: item.measured_at, value: Number(item.weight) }))} />
                {measurements.length === 0 ? (
                  <div className="rounded-lg bg-gray-50 p-4 text-center">
                    <p className="text-sm text-gray-400">Замеров пока нет</p>
                  </div>
                ) : (
                  measurements.map((measurement, index) => {
                    const isExpanded = expandedMeasurementId === measurement.id;
                    const weightDelta = measurementDeltaText(
                      measurement.weight,
                      previousMeasurementValue('weight', index + 1),
                      'кг'
                    );
                    return (
                      <div
                        key={measurement.id}
                        className="card overflow-hidden"
                      >
                        <div className="flex items-center gap-2 p-3">
                          <button
                            onClick={() => setExpandedMeasurementId(isExpanded ? null : measurement.id)}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-semibold text-gray-900">{measurement.measured_at}</p>
                              <ChevronDown className={`w-4 h-4 text-gray-300 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                            </div>
                            <div className="mt-1 flex items-center gap-2">
                              <span className="text-xs text-gray-400">Вес</span>
                              <span className="text-sm font-medium text-gray-900">
                                {measurement.weight != null ? `${measurement.weight} кг` : 'не указан'}
                              </span>
                              {weightDelta && (
                                <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${measurementDeltaClass(weightDelta.delta)}`}>
                                  {weightDelta.text}
                                </span>
                              )}
                            </div>
                          </button>
                          <button
                            onClick={() => editMeasurement(measurement)}
                            className="btn-ghost p-1.5 text-gray-300 hover:text-primary-500"
                            aria-label="Редактировать замер"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => void removeMeasurement(measurement)}
                            className="btn-ghost p-1.5 text-gray-300 hover:text-red-500"
                            aria-label="Удалить замер"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {isExpanded && (
                          <div className="border-t border-gray-50 p-3 pt-2">
                            <div className="grid grid-cols-2 gap-2">
                              {measurementFields.map(field => {
                                const value = measurement[field.key];
                                if (value == null) return null;
                                const delta = measurementDeltaText(value, previousMeasurementValue(field.key, index + 1), field.unit);
                                return (
                                  <div key={field.key} className="rounded-md bg-gray-50 px-2 py-1.5">
                                    <p className="text-[10px] text-gray-400">{field.label}</p>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-medium text-gray-800">{value} {field.unit}</span>
                                      {delta && <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${measurementDeltaClass(delta.delta)}`}>{delta.text}</span>}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                            {measurement.notes && <p data-no-translate className="text-xs text-gray-500 mt-2">{measurement.notes}</p>}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {pendingWorkout && pendingWorkout.clientId === clientId && pendingWorkout.trainerId === trainerId && <BottomSheet title="Удалить тренировку?" onClose={() => { if (!workoutDeleteLock.current) setPendingWorkout(null); }}>
        <p className="text-sm text-gray-500">Тренировка будет удалена полностью вместе с упражнениями и результатами.</p>
        <div className="mt-4 flex gap-2">
          <button type="button" disabled={workoutDeleteBusy} onClick={() => setPendingWorkout(null)} className="btn-secondary flex-1">Отмена</button>
          <button type="button" disabled={workoutDeleteBusy} onClick={() => void deleteWorkout()} className="btn-primary flex-1">{workoutDeleteBusy ? 'Удаляем...' : 'Удалить тренировку'}</button>
        </div>
      </BottomSheet>}

      <TemplateHoldPreview preview={templatePreview} />
      <WorkoutHoldPreview preview={workoutPreview} />
    </div>
  );
}
