import { getEntitlementSnapshot } from '../lib/entitlementState';
import Dumbbell from './CoachModeDumbbellIcon';
import {usePublishAiContext} from '../lib/aiWorkspaceContext';
import {toLocalDateValue as toDateValue} from '../lib/localCalendarDate';
import { Users, Calendar, TrendingUp, Zap, ChevronDown, ChevronLeft, ChevronRight, X, Trash2, Pencil, Clock, UserRound, Check, Plus } from 'lucide-react';
import { useState, useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  clientWorkoutsQueryKey,
  dashboardDayWorkoutsQueryKey,
  dashboardMonthWorkoutsQueryKey,
  scheduleSlotsQueryKey,
  useClientWorkouts,
  useClients,
  useTrainerProfile,
} from '../lib/hooks';
import { supabase, getTrainerId } from '../lib/supabase';
import { startupStage } from '../lib/startupStage';
import { hasProAccess } from '../lib/subscriptionConfig';
import type { Screen } from '../lib/types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteWorkoutCompletely, rescheduleWorkout, scheduleEmptyWorkout, unscheduleWorkout } from '../lib/workoutService';
import TimeWheel from './TimeWheel';
import { usePreferences } from '../lib/preferencesContext';
import { useWorkoutHoldPreview } from '../lib/useWorkoutHoldPreview';
import WorkoutHoldPreview from './WorkoutHoldPreview';
import HoldActionMenu from './HoldActionMenu';
import SwipeActionSurface from './SwipeActionSurface';
import BottomSheet from './BottomSheet';
import TimeWheelField from './TimeWheelField';
import { useHoldActionMenu } from '../lib/useHoldActionMenu';
import { workoutDetailQueryKey } from '../lib/workoutDetail';
import { clientColorValue } from '../lib/personalization';
import { useTrialActivity } from '../lib/trialActivity';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import CalendarDayPreview from './CalendarDayPreview';
import { useCalendarDayPreview } from '../lib/useCalendarDayPreview';
import { calendarWorkoutsForDate } from '../lib/calendarDayPreview';

interface TodayWorkout {
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  status: string;
  name: string;
  client_id: string;
  client?: { first_name: string; last_name: string; color_label?: string | null } | null;
  workout_exercises?: { id: string }[];
}

const hasWorkoutContent = (workout: TodayWorkout) =>
  workout.status === 'completed' || Boolean(workout.workout_exercises?.length);

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; adminModeControl?: ReactNode; }



const fromDateValue = (value: string) => new Date(`${value}T00:00:00`);

const dashboardDateStorageKey = () => `coachflowDashboardDate:${getTrainerId()}`;

const initialDashboardDate = () => {
  const today = toDateValue(new Date());
  try {
    const stored = sessionStorage.getItem(dashboardDateStorageKey());
    return stored && /^\d{4}-\d{2}-\d{2}$/.test(stored) && !Number.isNaN(fromDateValue(stored).getTime()) ? stored : today;
  } catch {
    return today;
  }
};

const isSameMonth = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

const getCalendarDays = (monthDate: Date) => {
  const first = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const startOffset = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(first.getDate() - startOffset);

  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return day;
  });
};

type GreetingPeriod = 'morning' | 'day' | 'evening' | 'night';

const greetingByPeriod: Record<GreetingPeriod, { text: string; emojis: string[] }> = {
  morning: { text: 'Доброе утро', emojis: ['🌄', '☕', '☀️', '🥞', '🐓'] },
  day: { text: 'Добрый день', emojis: ['☀️', '🏙️', '🌤️', '💻', '🏃'] },
  evening: { text: 'Добрый вечер', emojis: ['🌇', '🌅', '🌆', '🍷', '🛋️'] },
  night: { text: 'Доброй ночи', emojis: ['💤', '🛌', '🌌', '🌙', '🌃'] },
};

const englishGreetingByPeriod: Record<GreetingPeriod, string> = {
  morning: 'Good morning',
  day: 'Good afternoon',
  evening: 'Good evening',
  night: 'Good night',
};

const getGreetingPeriod = (date: Date): GreetingPeriod => {
  const hour = date.getHours();
  if (hour >= 4 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'day';
  if (hour >= 17 && hour < 23) return 'evening';
  return 'night';
};

const buildDashboardGreeting = (date = new Date()) => {
  const period = getGreetingPeriod(date);
  const config = greetingByPeriod[period];
  const emoji = config.emojis[Math.floor(Math.random() * config.emojis.length)];
  return { period, label: `${config.text} ${emoji}` };
};

export default function Dashboard({ onNavigate, adminModeControl }: Props) {
  const trainerId = getTrainerId();
  const { language } = usePreferences();
  const locale = language === 'en' ? 'en-US' : 'ru-RU';
  const { clients, loading: clientsLoading, error: clientsError, reload: reloadClients } = useClients();
  const { profile: trainerProfile, loading: trainerNameLoading } = useTrainerProfile();
  const queryClient = useQueryClient();
  const { preview: workoutPreview, bindWorkoutPress } = useWorkoutHoldPreview();
  const { menu: workoutActionMenu, bindHoldActions: bindWorkoutActions, closeMenu: closeWorkoutActions, chooseAction: chooseWorkoutAction } = useHoldActionMenu();
  const { menu: clientActionMenu, bindHoldActions: bindClientActions, closeMenu: closeClientActions, chooseAction: chooseClientAction } = useHoldActionMenu();
  const [selectedDate, setSelectedDate] = useState(initialDashboardDate);
  const [calendarMonth, setCalendarMonth] = useState(() => fromDateValue(initialDashboardDate()));
  const [showCalendar, setShowCalendar] = useState(false);
  usePublishAiContext(trainerId,{screen:showCalendar?'calendar':'dashboard',date:selectedDate});
  const calendarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showCalendar) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!calendarRef.current?.contains(event.target as Node)) setShowCalendar(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [showCalendar]);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingTimeId, setEditingTimeId] = useState<string | null>(null);
  const [editingTimeValue, setEditingTimeValue] = useState('');
  const [recentlySavedTimeId, setRecentlySavedTimeId] = useState<string | null>(null);
  const [changingClientWorkoutId, setChangingClientWorkoutId] = useState<string | null>(null);
  useTrialActivity(showScheduleModal || Boolean(editingTimeId) || Boolean(changingClientWorkoutId));
  const isPro = hasProAccess(trainerId);
  const entitlement = getEntitlementSnapshot();
  const isTrial = isPro && entitlement?.trainer_id === trainerId && entitlement.source === 'trial';
  const hasNoClients = !clientsLoading && !clientsError && clients.length === 0;
  const [dashboardGreeting, setDashboardGreeting] = useState(buildDashboardGreeting);
  const trainerName = trainerProfile?.first_name.trim() ?? '';
  const calendarYearMonth = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}`;
  const {preview:dayPreview,previewId,instructionsId,bindDatePreview,dismissDatePreview}=useCalendarDayPreview(`${trainerId}:${calendarYearMonth}:${showCalendar}`);

  const { data: todayWorkouts = [], isLoading: todayLoading, error: todayWorkoutsError, refetch: reloadToday } = useQuery({
    queryKey: dashboardDayWorkoutsQueryKey(trainerId, selectedDate),
    enabled: Boolean(trainerId),
    staleTime: 45_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('workouts')
        .select('id, scheduled_date, scheduled_time, status, name, client_id, client:clients(first_name, last_name), workout_exercises(id)')
        .eq('trainer_id', trainerId)
        .eq('scheduled_date', selectedDate)
        .in('status', ['draft', 'scheduled', 'completed'])
        .order('scheduled_time', { ascending: true });
      if (error) throw error;
      return (data as unknown as TodayWorkout[] | null) ?? [];
    },
  });
  useEffect(() => {
    if (clientsError || todayWorkoutsError) startupStage('ошибка загрузки данных');
    else if (!clientsLoading && !todayLoading && !trainerNameLoading) startupStage('данные загружены');
  }, [clientsError, todayWorkoutsError, clientsLoading, todayLoading, trainerNameLoading]);

  const monthWorkoutsQuery = useQuery({
    queryKey: dashboardMonthWorkoutsQueryKey(trainerId, calendarYearMonth),
    enabled: Boolean(trainerId),
    staleTime: 2 * 60_000,
    retry: false,
    queryFn: async () => {
      const start = `${calendarYearMonth}-01`;
      const end = toDateValue(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0));
      const { data, error } = await supabase.from('workouts')
        .select('id, scheduled_date, scheduled_time, status, name, client_id, client:clients(first_name, last_name)')
        .eq('trainer_id', trainerId)
        .gte('scheduled_date', start)
        .lte('scheduled_date', end)
        .in('status', ['draft', 'scheduled', 'completed']);
      if (error) throw error;
      return (data as unknown as TodayWorkout[] | null) ?? [];
    },
  });
  const monthWorkouts=monthWorkoutsQuery.data;
  const monthWorkoutDates = useMemo(() => new Set((monthWorkouts??[]).map(workout=>workout.scheduled_date)), [monthWorkouts]);
  const monthWorkoutDatesError=monthWorkoutsQuery.error;
  // Adjacent dates reuse the same day cache as ordinary calendar navigation.
  const previewDate=dayPreview?.date??selectedDate;
  const outsideMonth=previewDate.slice(0,7)!==calendarYearMonth;
  const previewDayQuery=useQuery({
    queryKey:dashboardDayWorkoutsQueryKey(trainerId,previewDate),
    enabled:Boolean(trainerId&&showCalendar&&dayPreview&&outsideMonth),staleTime:45_000,retry:false,
    queryFn:async()=>{
      const {data,error}=await supabase.from('workouts')
        .select('id, scheduled_date, scheduled_time, status, name, client_id, client:clients(first_name, last_name), workout_exercises(id)')
        .eq('trainer_id',trainerId).eq('scheduled_date',previewDate).in('status',['draft','scheduled','completed'])
        .order('scheduled_time',{ascending:true});
      if(error)throw error;return(data as unknown as TodayWorkout[]|null)??[];
    },
  });
  const previewQuery=outsideMonth?previewDayQuery:monthWorkoutsQuery;
  const previewWorkouts=useMemo(()=>calendarWorkoutsForDate(previewQuery.data??[],previewDate),[previewQuery.data,previewDate]);

  useEffect(()=>{
    let away=false,lastRefresh=-Infinity,disposed=false;
    const refresh=()=>{
      if(document.visibilityState!=='visible'||performance.now()-lastRefresh<1000)return;
      lastRefresh=performance.now();
      void Promise.all(['day','month'].map(kind=>queryClient.invalidateQueries({queryKey:['workouts',trainerId,kind]},{cancelRefetch:false})));
    };
    const visibility=()=>{if(document.visibilityState!=='visible')away=true;else if(away){away=false;refresh();}};
    const blur=()=>{away=true;};const focus=()=>{if(away){away=false;refresh();}};
    const pageShow=(event:PageTransitionEvent)=>{if(event.persisted)refresh();};
    document.addEventListener('visibilitychange',visibility);window.addEventListener('blur',blur);window.addEventListener('focus',focus);
    window.addEventListener('pageshow',pageShow);window.addEventListener('online',refresh);
    let removeNative:(()=>void)|undefined;
    if(Capacitor.isNativePlatform())void App.addListener('appStateChange',({isActive})=>{
      if(!isActive){away=true;dismissDatePreview();}else if(away){away=false;refresh();}
    }).then(handle=>{if(disposed)void handle.remove();else removeNative=()=>{void handle.remove();};})
      .catch(error=>console.warn('Calendar lifecycle listener unavailable:',error));
    return()=>{disposed=true;removeNative?.();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('blur',blur);
      window.removeEventListener('focus',focus);window.removeEventListener('pageshow',pageShow);window.removeEventListener('online',refresh);};
  },[queryClient,trainerId,dismissDatePreview]);

  useEffect(() => {
    if (todayWorkoutsError) console.error('Load dashboard workouts error:', todayWorkoutsError);
  }, [todayWorkoutsError]);

  useEffect(() => {
    if (monthWorkoutDatesError) console.error('Load month workout dates error:', monthWorkoutDatesError);
  }, [monthWorkoutDatesError]);

  const todayDate = toDateValue(new Date());
  const selectedDateObj = fromDateValue(selectedDate);
  const headerDateLabel = selectedDateObj.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const selectedDateLabel = selectedDate === todayDate
    ? 'Сегодня'
    : selectedDateObj.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const greetingLabel = language === 'en'
    ? dashboardGreeting.label.replace(greetingByPeriod[dashboardGreeting.period].text, englishGreetingByPeriod[dashboardGreeting.period])
    : dashboardGreeting.label;

  useEffect(() => {
    try {
      if (selectedDate === todayDate) sessionStorage.removeItem(dashboardDateStorageKey());
      else sessionStorage.setItem(dashboardDateStorageKey(), selectedDate);
    } catch {
      // Session persistence is optional; dashboard navigation still works without it.
    }
  }, [selectedDate, todayDate]);

  const returnToToday = () => {
    const today = new Date();
    setSelectedDate(toDateValue(today));
    setCalendarMonth(today);
    setShowCalendar(false);
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      setDashboardGreeting(current => {
        const next = buildDashboardGreeting();
        return next.period === current.period ? current : next;
      });
    }, 60_000);

    return () => window.clearInterval(timer);
  }, []);

  const todayStats = useMemo(() => {
    const total = todayWorkouts.length;
    const uniqueClients = new Set(todayWorkouts.map(w => w.client_id)).size;
    return { total, uniqueClients };
  }, [todayWorkouts]);

  const invalidateWorkoutDate = (date: string) => Promise.all([
    queryClient.invalidateQueries({
      queryKey: dashboardDayWorkoutsQueryKey(trainerId, date),
      exact: true,
    }),
    queryClient.invalidateQueries({
      queryKey: dashboardMonthWorkoutsQueryKey(trainerId, date.slice(0, 7)),
      exact: true,
    }),
  ]);

  const formatTime = (timeStr: string | null) => {
    if (!timeStr) return '--:--';
    return timeStr.substring(0, 5);
  };

  const openWorkoutFromRow = (workout: TodayWorkout) => {
    onNavigate('progression', { workoutId: workout.id, clientId: workout.client_id, returnTo: 'dashboard' });
  };

  const openWorkoutBuilder = (workout: TodayWorkout) => {
    onNavigate('workout-builder', {
      clientId: workout.client_id,
      workoutId: workout.id,
      scheduledDate: workout.scheduled_date,
      scheduledTime: workout.scheduled_time || '',
      returnTo: 'dashboard',
    });
  };

  const deleteWorkout = async (id: string) => {
    const workout = todayWorkouts.find(w => w.id === id);
    if (workout?.status === 'draft') {
      await deleteWorkoutCompletely(id);
    } else {
      await unscheduleWorkout(id);
    }
    setDeleteId(null);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: workoutDetailQueryKey(trainerId, id),
        exact: true,
        refetchType: 'none',
      }),
      invalidateWorkoutDate(workout?.scheduled_date ?? selectedDate),
      workout?.client_id
        ? queryClient.invalidateQueries({
          queryKey: clientWorkoutsQueryKey(trainerId, workout.client_id),
          exact: true,
        })
        : Promise.resolve(),
      workout?.client_id
        ? queryClient.invalidateQueries({
          queryKey: scheduleSlotsQueryKey(trainerId, workout.client_id),
          exact: true,
        })
        : Promise.resolve(),
    ]);
  };

  const updateTime = async (id: string, newTime: string) => {
    if (!newTime) return;
    const resultingWorkoutId = await rescheduleWorkout(id, selectedDate, newTime);
    setEditingTimeId(null);
    setEditingTimeValue('');
    setRecentlySavedTimeId(id);
    const workout = todayWorkouts.find(item => item.id === id);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: workoutDetailQueryKey(trainerId, id), exact: true, refetchType: 'none',
      }),
      resultingWorkoutId !== id
        ? queryClient.invalidateQueries({
          queryKey: workoutDetailQueryKey(trainerId, resultingWorkoutId), exact: true, refetchType: 'none',
        })
        : Promise.resolve(),
      queryClient.invalidateQueries({
        queryKey: dashboardDayWorkoutsQueryKey(trainerId, selectedDate),
        exact: true,
      }),
      workout?.client_id
        ? queryClient.invalidateQueries({
          queryKey: clientWorkoutsQueryKey(trainerId, workout.client_id),
          exact: true,
        })
        : Promise.resolve(),
      workout?.client_id
        ? queryClient.invalidateQueries({
          queryKey: scheduleSlotsQueryKey(trainerId, workout.client_id),
          exact: true,
        })
        : Promise.resolve(),
    ]);
    window.setTimeout(() => {
      setRecentlySavedTimeId(current => current === id ? null : current);
    }, 1800);
  };

  const startTimeEdit = (id: string, value: string | null) => {
    setEditingTimeId(id);
    setEditingTimeValue(value?.substring(0, 5) || '09:00');
  };

  const cancelTimeEdit = () => {
    setEditingTimeId(null);
    setEditingTimeValue('');
  };

  const changeWorkoutClient = async (nextClientId: string) => {
    if (!changingClientWorkoutId) return;
    const workout = todayWorkouts.find(item => item.id === changingClientWorkoutId);
    if (!workout || workout.client_id === nextClientId) {
      setChangingClientWorkoutId(null);
      return;
    }

    const previousClientId = workout.client_id;
    const { data: updatedWorkout, error } = await supabase
      .from('workouts')
      .update({ client_id: nextClientId, updated_at: new Date().toISOString() })
      .eq('id', workout.id)
      .eq('trainer_id', getTrainerId())
      .select('id, client_id, status')
      .single();
    if (error) {
      console.error('Change workout client error:', error);
      alert('Не удалось заменить клиента. Попробуйте ещё раз.');
      return;
    }
    if (!updatedWorkout || updatedWorkout.client_id !== nextClientId || updatedWorkout.status !== workout.status) {
      console.error('Change workout client verification failed:', { updatedWorkout, expectedClientId: nextClientId, expectedStatus: workout.status });
      alert('Не удалось подтвердить замену клиента. Обновите экран и повторите.');
      return;
    }

    setChangingClientWorkoutId(null);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: workoutDetailQueryKey(trainerId, workout.id), exact: true, refetchType: 'none',
      }),
      queryClient.invalidateQueries({
        queryKey: dashboardDayWorkoutsQueryKey(trainerId, selectedDate),
        exact: true,
      }),
      queryClient.invalidateQueries({
        queryKey: clientWorkoutsQueryKey(trainerId, previousClientId),
        exact: true,
      }),
      queryClient.invalidateQueries({
        queryKey: clientWorkoutsQueryKey(trainerId, nextClientId),
        exact: true,
      }),
      queryClient.invalidateQueries({
        queryKey: scheduleSlotsQueryKey(trainerId, previousClientId),
        exact: true,
      }),
      queryClient.invalidateQueries({
        queryKey: scheduleSlotsQueryKey(trainerId, nextClientId),
        exact: true,
      }),
    ]);
  };

  const sb: Record<string, string> = { completed: 'badge-green', scheduled: 'badge-blue', draft: 'badge-gray', skipped: 'badge-red' };
  const statusRu: Record<string, string> = { completed: 'Завершена', scheduled: 'Запланировано', draft: 'Черновик', skipped: 'Пропущена' };
  const pendingDeleteWorkout = deleteId ? todayWorkouts.find(w => w.id === deleteId) : null;
  const pendingClientChangeWorkout = changingClientWorkoutId ? todayWorkouts.find(w => w.id === changingClientWorkoutId) : null;

  return (
    <div className="cf-dashboard pb-20">
      <div className="cf-dashboard-watermark" aria-hidden="true">
        <span className="cf-dashboard-watermark-shape">
          <span className="cf-dashboard-watermark-symbol" />
        </span>
        <span className="cf-dashboard-watermark-name">COACH MODE</span>
      </div>
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] text-gray-400 font-medium uppercase tracking-widest">{headerDateLabel}</p>
            <h1 className="text-xl font-bold text-gray-900 mt-0.5 [overflow-wrap:anywhere]">{greetingLabel}{!trainerNameLoading && trainerName ? `, ${trainerName}` : ''}</h1>
          </div>
          <button
            onClick={() => onNavigate('subscription')}
            className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              isPro
                ? 'bg-gradient-to-r from-primary-600 to-emerald-500 text-white shadow-sm'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}
          >
            {isTrial ? 'Trial Pro' : isPro ? 'Pro' : 'Free'}
          </button>
        </div>
        {adminModeControl && <div className="border-t border-gray-100 px-4 py-2.5">{adminModeControl}</div>}
      </div>

      {(clientsError || todayWorkoutsError) && <div role="alert" className="mx-4 mt-3 rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-700">
        Не удалось загрузить данные. Проверьте соединение и повторите запрос.
        <button type="button" className="ml-2 font-semibold text-primary-700" onClick={() => { void reloadClients(); void reloadToday(); }}>Повторить</button>
      </div>}

      {/* Stats */}
      <div className="mx-4 mt-3 flex items-center justify-center rounded-lg border border-gray-100 bg-white/60 px-2 py-2">
        {[
          { icon: Users, bg: 'bg-primary-50', ic: 'text-primary-600', val: todayStats.uniqueClients, label: 'Клиентов' },
          { icon: Calendar, bg: 'bg-emerald-50', ic: 'text-emerald-600', val: todayStats.total, label: 'Записей' },
          { icon: TrendingUp, bg: 'bg-amber-50', ic: 'text-amber-600', val: todayWorkouts.filter(w => w.status === 'completed').length, label: 'Завершено' },
        ].map((s, i) => (
          <div key={i} className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 px-1.5 ${i > 0 ? 'border-l border-gray-100' : ''}`}>
            <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${s.bg}`}>
              <s.icon className={`h-3 w-3 ${s.ic}`} />
            </div>
            <div className="min-w-0 leading-none">
              <span className="text-sm font-semibold text-gray-800">{s.val}</span>
              <span className="ml-1 text-[9px] text-gray-400">{s.label}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Today Schedule */}
      <div className="px-4 mt-4">
        <div ref={calendarRef} className="relative mb-3 flex min-h-7 items-center justify-between gap-3">
          <button
            type="button" data-calendar-toggle aria-expanded={showCalendar} aria-label={language==='en'?'Choose date':'Выбрать дату'}
            onClick={() => setShowCalendar(prev => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-900 uppercase tracking-widest"
          >
            {selectedDateLabel}
            <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${showCalendar ? 'rotate-180' : ''}`} />
          </button>
          {selectedDate !== todayDate && (
            <button
              type="button"
              onClick={returnToToday}
              className="pressable inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium text-primary-500 transition-colors hover:bg-primary-50 hover:text-primary-600"
              aria-label="Вернуться к сегодняшней дате"
            >
              <Calendar className="h-3 w-3" aria-hidden="true" />
              Сегодня
            </button>
          )}
          {showCalendar && (
            <div data-dashboard-calendar className="absolute top-7 left-0 right-0 z-30 rounded-xl border border-gray-100 bg-white p-3 shadow-xl">
              <p id={instructionsId} className="sr-only">{language==='en'?'Hold a date to preview. Keyboard: Alt + Down Arrow, Escape to close; Page Up/Down to read longer lists.':'Удерживайте дату для предпросмотра. Клавиатура: Alt + стрелка вниз, Escape — закрыть; Page Up/Down — прокрутить длинный список.'}</p>
              <div className="flex items-center justify-between mb-3">
                <button
                  type="button" aria-label={language==='en'?'Previous month':'Предыдущий месяц'}
                  onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
                  className="btn-ghost p-1.5"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <p className="text-sm font-semibold text-gray-900 capitalize">{calendarMonth.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</p>
                <button
                  type="button" aria-label={language==='en'?'Next month':'Следующий месяц'}
                  onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
                  className="btn-ghost p-1.5"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {(language === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']).map(day => (
                  <div key={day} className="py-1 text-[10px] font-medium text-gray-400">{day}</div>
                ))}
                {getCalendarDays(calendarMonth).map(day => {
                  const value = toDateValue(day);
                  const isSelected = value === selectedDate;
                  const isToday = value === todayDate;
                  const hasWorkouts = monthWorkoutDates.has(value);
                  return (
                    <button
                      key={value}
                      type="button" aria-label={day.toLocaleDateString(locale,{day:'numeric',month:'long',year:'numeric'})} aria-current={isToday?'date':undefined}
                      {...bindDatePreview(value,() => {
                        setSelectedDate(value);
                        setCalendarMonth(day);
                        setShowCalendar(false);
                      })}
                      className={`cf-calendar-date pressable relative h-10 rounded-lg text-sm transition-colors ${
                        isSelected
                          ? 'bg-primary-600 text-white font-semibold'
                          : isSameMonth(day, calendarMonth)
                            ? 'text-gray-900 hover:bg-gray-100'
                            : 'text-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {day.getDate()}
                      {hasWorkouts && (
                        <span className={`absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${isSelected ? 'bg-white' : 'bg-primary-500'}`} />
                      )}
                      {isToday && !isSelected && (
                        <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary-300" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        {todayLoading ? (
          <div className="space-y-2">{[1,2,3].map(i => <div key={i} className="card p-3 animate-pulse h-12" />)}</div>
        ) : (
          <div className="cf-dashboard-schedule space-y-2">
            {todayWorkouts.map(w => {
              const clientName = w.client ? `${w.client.first_name} ${w.client.last_name}` : 'Клиент';
              const hasWorkout = hasWorkoutContent(w);
              const workoutPressProps = w.status === 'completed'
                ? bindWorkoutPress(w, () => openWorkoutFromRow(w))
                : bindWorkoutActions({
                    onClick: () => openWorkoutFromRow(w),
                    actions: hasWorkoutContent(w)
                      ? [
                          { id: 'edit', label: 'Редактировать', icon: <Pencil className="h-4 w-4" />, onSelect: () => openWorkoutBuilder(w) },
                          { id: 'delete', label: 'Удалить', icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => setDeleteId(w.id) },
                        ]
                      : [
                          { id: 'create', label: 'Создать', icon: <Dumbbell className="h-4 w-4" />, onSelect: () => openWorkoutBuilder(w) },
                        ],
                  });
              return (
                <SwipeActionSurface key={w.id} disabled={w.status === 'completed'}
                  onDelete={w.status === 'completed' ? undefined : () => deleteWorkout(w.id)} deleteLabel="Убрать">
                <div className="card overflow-hidden p-2.5 hover:border-gray-200 transition-colors">
                  <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-2">
                    <button
                      type="button"
                      onClick={() => startTimeEdit(w.id, w.scheduled_time)}
                      className="pressable group/time row-span-2 flex min-h-20 min-w-0 flex-col justify-center gap-2 rounded-xl bg-gray-50 px-2 py-2 text-left transition-colors hover:bg-primary-50"
                      aria-label={`Изменить время: ${formatTime(w.scheduled_time)}`}
                    >
                      <span className="flex items-center justify-between text-[9px] uppercase tracking-wide text-gray-400">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <Pencil className="h-2.5 w-2.5 text-gray-300 transition-colors group-hover/time:text-primary-500" aria-hidden="true" />
                      </span>
                      <span className="truncate text-xs font-semibold tabular-nums text-gray-700">{formatTime(w.scheduled_time)}</span>
                    </button>

                    <button
                      type="button"
                      {...bindClientActions({
                        onClick: () => onNavigate('client', { clientId: w.client_id }),
                        actions: [{
                          id: 'replace-client',
                          label: 'Заменить клиента',
                          icon: <UserRound className="h-4 w-4" />,
                          onSelect: () => setChangingClientWorkoutId(w.id),
                        }],
                      })}
                      className="pressable group/client col-start-2 row-start-1 flex min-h-9 min-w-0 items-end rounded-t-lg px-2 pt-1 text-left transition-colors hover:bg-gray-50"
                      aria-label={`Открыть клиента: ${clientName}`}
                      title={clientName}
                    >
                      {isPro && clientColorValue(clients.find(c => c.id === w.client_id)?.color_label) && <span className="mr-1.5 inline-block h-2 w-2 shrink-0 rounded-full align-middle" style={{ backgroundColor: clientColorValue(clients.find(c => c.id === w.client_id)?.color_label)! }} aria-label="Цветовая метка клиента" />}
                      <span data-no-translate className="inline-block max-w-[calc(100%-1rem)] truncate align-middle text-sm font-semibold text-gray-900">{clientName}</span>
                    </button>

                    <button
                      type="button"
                      {...workoutPressProps}
                      className="pressable group/workout col-start-2 row-start-2 flex min-h-11 min-w-0 select-none items-start justify-start gap-2 rounded-b-lg px-2 pb-1 text-left transition-colors hover:bg-gray-50 [-webkit-touch-callout:none]"
                      aria-label={`Открыть тренировку: ${hasWorkout ? w.name : 'Тренировка'}`}
                      title={hasWorkout ? w.name : 'Тренировка'}
                    >
                      <span className="block max-w-[72%] truncate text-sm text-gray-500">{hasWorkout ? w.name : 'Тренировка'}</span>
                      {recentlySavedTimeId === w.id
                        ? <span className="shrink-0 text-[10px] font-medium text-emerald-600">Сохранено</span>
                        : <span className={`shrink-0 ${sb[w.status] ?? 'badge-gray'}`}>{statusRu[w.status] ?? w.status}</span>}
                    </button>
                  </div>
                </div>
                </SwipeActionSurface>
              );
            })}

            {hasNoClients ? <div className="card p-4 text-left"><p className="font-semibold text-sm text-gray-900">Начните с клиента</p><p className="mt-1 text-sm text-gray-600">Добавьте клиента, проведите первую тренировку и используйте её результаты при составлении следующей.</p><button type="button" className="btn-primary w-full mt-3 min-h-11 gap-2" onClick={() => onNavigate('clients')}><Plus className="h-4 w-4"/>Добавить первого клиента</button></div> : <button
              onClick={() => setShowScheduleModal(true)}
              className="pressable w-full rounded-2xl border border-dashed border-gray-200 bg-white/60 p-3 text-left transition-colors hover:border-primary-200 hover:bg-primary-50/40"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-12 items-center justify-center rounded-xl bg-gray-50 text-xs font-medium text-gray-400">--:--</span>
                <Plus className="h-4 w-4 text-primary-500" />
                <span className="text-sm text-gray-500">Записать на дату</span>
              </div>
            </button>}
          </div>
        )}
      </div>

      {/* Upgrade Card */}
      {!isPro && <div className="px-4 mt-6">
        <button onClick={() => onNavigate('subscription')} className="card p-4 w-full text-left hover:border-primary-200 transition-colors group">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center"><Zap className="w-5 h-5 text-white" /></div>
            <div className="flex-1"><p className="text-sm font-semibold text-gray-900">Обновить до Pro</p><p className="text-xs text-gray-400">Безлимит клиентов и персонализация</p></div>
            <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-primary-400 transition-colors" />
          </div>
        </button>
      </div>}

      {pendingClientChangeWorkout && (
        <div className="fixed inset-0 z-[70] flex items-end bg-black/40">
          <div className="max-h-[75vh] w-full overflow-hidden rounded-t-2xl bg-white">
            <div className="flex items-center justify-between border-b border-gray-100 p-4">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-gray-900">Заменить клиента</h2>
                <p className="mt-0.5 truncate text-xs text-gray-400">
                  {formatTime(pendingClientChangeWorkout.scheduled_time)} · {hasWorkoutContent(pendingClientChangeWorkout) ? pendingClientChangeWorkout.name : 'Тренировка'}
                </p>
              </div>
              <button type="button" onClick={() => setChangingClientWorkoutId(null)} className="btn-ghost p-1.5" aria-label="Закрыть">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-[calc(75vh-5rem)] space-y-1 overflow-y-auto p-3">
              {clients.map(client => {
                const selected = client.id === pendingClientChangeWorkout.client_id;
                return (
                  <button
                    key={client.id}
                    type="button"
                    disabled={selected}
                    onClick={() => void changeWorkoutClient(client.id)}
                    className={`pressable flex w-full items-center justify-between rounded-xl px-3 py-3 text-left ${selected ? 'bg-primary-50 text-primary-700' : 'text-gray-800 hover:bg-gray-50'}`}
                  >
                    <span data-no-translate className="truncate text-sm font-medium">{client.first_name} {client.last_name}</span>
                    {selected && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <WorkoutHoldPreview preview={workoutPreview} />
      <CalendarDayPreview preview={showCalendar?dayPreview:null} id={previewId} workouts={previewWorkouts}
        loading={previewQuery.isPending} error={previewQuery.isError} language={language} />
      <HoldActionMenu menu={workoutActionMenu} onClose={closeWorkoutActions} onChoose={chooseWorkoutAction} />
      <HoldActionMenu menu={clientActionMenu} onClose={closeClientActions} onChoose={chooseClientAction} />

      {/* Delete Confirmation Modal */}
      {deleteId && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            <h3 className="text-base font-bold text-gray-900 mb-2">
              {pendingDeleteWorkout?.status === 'draft' ? 'Удалить черновик?' : 'Убрать из расписания?'}
            </h3>
            <p className="text-sm text-gray-500 mb-4">
              {pendingDeleteWorkout?.status === 'draft'
                ? 'Черновик будет удален полностью вместе с упражнениями и результатами.'
                : 'Тренировка останется в плане клиента, но пропадет из календаря на эту дату.'}
            </p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteId(null)} className="btn-secondary flex-1">Отмена</button>
              <button onClick={() => deleteWorkout(deleteId)} className="bg-red-500 text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-red-600 flex-1">
                {pendingDeleteWorkout?.status === 'draft' ? 'Удалить' : 'Убрать'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editingTimeId && (
        <BottomSheet title="Время записи" onClose={cancelTimeEdit}>
            <div className="pb-2">
              <TimeWheel value={editingTimeValue} onChange={setEditingTimeValue} />
              <div className="mt-2 flex justify-end">
              <button onClick={() => updateTime(editingTimeId, editingTimeValue)} className="btn-primary px-5">
                Готово
              </button>
              </div>
            </div>
        </BottomSheet>
      )}

      {/* Schedule Modal */}
      {showScheduleModal && (
        <ScheduleModal
          clients={clients}
          selectedDate={selectedDate}
          selectedDateLabel={selectedDateLabel}
          onClose={() => setShowScheduleModal(false)}
          onSuccess={async (clientId, affectedWorkoutIds) => {
            await Promise.all([
              ...affectedWorkoutIds.map(workoutId => queryClient.invalidateQueries({
                queryKey: workoutDetailQueryKey(trainerId, workoutId),
                exact: true,
                refetchType: 'none',
              })),
              invalidateWorkoutDate(selectedDate),
              queryClient.invalidateQueries({
                queryKey: clientWorkoutsQueryKey(trainerId, clientId),
                exact: true,
              }),
              queryClient.invalidateQueries({
                queryKey: scheduleSlotsQueryKey(trainerId, clientId),
                exact: true,
              }),
            ]);
          }}
        />
      )}
    </div>
  );
}

function ScheduleModal({ clients, selectedDate, selectedDateLabel, onClose, onSuccess }: {
  clients: { id: string; first_name: string; last_name: string }[];
  selectedDate: string;
  selectedDateLabel: string;
  onClose: () => void;
  onSuccess: (clientId: string, affectedWorkoutIds: string[]) => void | Promise<void>;
}) {
  const [selectedClient, setSelectedClient] = useState('');
  const [selectedTime, setSelectedTime] = useState('09:00');
  const [selectedWorkoutId, setSelectedWorkoutId] = useState('');
  const [creating, setCreating] = useState(false);
  const { workouts: selectedClientWorkouts, loading: clientWorkoutsLoading } = useClientWorkouts(selectedClient || null);
  const clientWorkouts = useMemo(
    () => selectedClientWorkouts.filter(workout => workout.status === 'scheduled' || workout.status === 'draft'),
    [selectedClientWorkouts],
  );

  const handleCreate = async () => {
    if (!selectedClient || clientWorkoutsLoading || (clientWorkouts.length > 0 && !selectedWorkoutId)) return;
    if ((!selectedWorkoutId || selectedWorkoutId === 'new') && clientWorkouts.some(workout =>
      workout.scheduled_date === selectedDate && workout.scheduled_time?.substring(0, 5) === selectedTime
    )) {
      alert('На это время уже есть запись клиента. Выберите её вместо создания новой.');
      return;
    }
    setCreating(true);

    try {
      let resultingWorkoutId: string;
      if (selectedWorkoutId && selectedWorkoutId !== 'new') {
        resultingWorkoutId = await rescheduleWorkout(selectedWorkoutId, selectedDate, selectedTime);
      } else {
        resultingWorkoutId = await scheduleEmptyWorkout(selectedClient, selectedDate, selectedTime);
      }

      await onSuccess(selectedClient, [...new Set(
        selectedWorkoutId && selectedWorkoutId !== 'new'
          ? [selectedWorkoutId, resultingWorkoutId] : [resultingWorkoutId],
      )]);
      onClose();
    } catch (err) {
      console.error('Schedule workout error:', err);
      alert((err as { code?: string })?.code === '23505'
        ? 'На это время уже назначена заполненная тренировка. Обе тренировки сохранены; выберите другое время.'
        : 'Не удалось записать тренировку.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <BottomSheet title={`Записать на ${selectedDateLabel.toLowerCase()}`} onClose={onClose}>
        <div className="space-y-4 pb-2">
          <div>
            <label className="text-[10px] text-gray-400 uppercase tracking-wider">Клиент</label>
            <select
              value={selectedClient}
              onChange={e => {
                setSelectedClient(e.target.value);
                setSelectedWorkoutId('');
              }}
              className="input-field mt-0.5 w-full"
            >
              <option value="">Выберите клиента</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>
              ))}
            </select>
          </div>

          {selectedClient && clientWorkouts.length > 0 && (
            <div>
              <label className="text-[10px] text-gray-400 uppercase tracking-wider">Тренировка клиента</label>
              <select
                value={selectedWorkoutId}
                onChange={e => setSelectedWorkoutId(e.target.value)}
                className="input-field mt-0.5 w-full"
              >
                <option value="">Выберите тренировку или новую запись</option>
                {clientWorkouts.map(w => (
                  <option key={w.id} value={w.id}>{w.name} ({w.scheduled_date ?? 'без даты'})</option>
                ))}
                <option value="new">Новая пустая запись — без переноса существующей тренировки</option>
              </select>
              {selectedWorkoutId && selectedWorkoutId !== 'new' && (
                <p className="text-xs text-gray-400 mt-1">Выбранная тренировка будет перенесена на эту дату</p>
              )}
            </div>
          )}

          <TimeWheelField value={selectedTime} onChange={setSelectedTime} className="w-full" />

          <div className="flex justify-end"><button onClick={handleCreate} disabled={!selectedClient || creating || clientWorkoutsLoading || (clientWorkouts.length > 0 && !selectedWorkoutId)} className="btn-primary px-5">
            {creating ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : 'Записать'}
          </button></div>
        </div>
    </BottomSheet>
  );
}
