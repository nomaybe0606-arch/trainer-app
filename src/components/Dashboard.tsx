import { Users, Calendar, TrendingUp, Zap, Sparkles, ChevronDown, ChevronLeft, ChevronRight, X, Trash2, Pencil, Clock, UserRound, Dumbbell, Check } from 'lucide-react';
import { useState, useEffect, useMemo, useCallback, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useClients } from '../lib/hooks';
import { supabase, getTrainerId, getTrainerProfile } from '../lib/supabase';
import type { Screen } from '../lib/types';
import { useQueryClient } from '@tanstack/react-query';
import { deleteWorkoutCompletely, rescheduleWorkout, scheduleEmptyWorkout, unscheduleWorkout } from '../lib/workoutService';
import TimeWheel from './TimeWheel';
import { usePreferences } from '../lib/preferencesContext';
import { triggerLightHaptic } from '../lib/haptics';
import { LONG_PRESS_DELAY_MS } from '../lib/interactionTimings';
import { useWorkoutHoldPreview } from '../lib/useWorkoutHoldPreview';
import WorkoutHoldPreview from './WorkoutHoldPreview';

interface TodayWorkout {
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  status: string;
  name: string;
  client_id: string;
  client?: { first_name: string; last_name: string } | null;
  workout_exercises?: { id: string }[];
}

const hasWorkoutContent = (workout: TodayWorkout) =>
  workout.status === 'completed' || Boolean(workout.workout_exercises?.length);

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; adminModeControl?: ReactNode; }

const toDateValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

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
  const { language } = usePreferences();
  const locale = language === 'en' ? 'en-US' : 'ru-RU';
  const { clients } = useClients();
  const queryClient = useQueryClient();
  const { preview: workoutPreview, bindWorkoutPress } = useWorkoutHoldPreview();
  const [todayWorkouts, setTodayWorkouts] = useState<TodayWorkout[]>([]);
  const [todayLoading, setTodayLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(initialDashboardDate);
  const [calendarMonth, setCalendarMonth] = useState(() => fromDateValue(initialDashboardDate()));
  const [showCalendar, setShowCalendar] = useState(false);
  const calendarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showCalendar) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!calendarRef.current?.contains(event.target as Node)) setShowCalendar(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [showCalendar]);
  const [monthWorkoutDates, setMonthWorkoutDates] = useState<Set<string>>(new Set());
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingTimeId, setEditingTimeId] = useState<string | null>(null);
  const [editingTimeValue, setEditingTimeValue] = useState('');
  const [recentlySavedTimeId, setRecentlySavedTimeId] = useState<string | null>(null);
  const [changingClientWorkoutId, setChangingClientWorkoutId] = useState<string | null>(null);
  const [workoutActionMenu, setWorkoutActionMenu] = useState<{ workoutId: string; x: number; y: number } | null>(null);
  const clientPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clientPressStart = useRef({ x: 0, y: 0 });
  const suppressClientClick = useRef(false);
  const workoutPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const workoutPressStart = useRef({ x: 0, y: 0 });
  const suppressWorkoutClick = useRef(false);
  const isPro = localStorage.getItem('subscriptionPlan') === 'pro';
  const [trainerName, setTrainerName] = useState('');
  const [trainerNameLoading, setTrainerNameLoading] = useState(true);
  const [dashboardGreeting, setDashboardGreeting] = useState(buildDashboardGreeting);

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
    let isMounted = true;

    async function loadTrainerName() {
      setTrainerName('');
      setTrainerNameLoading(true);

      try {
        const profile = await getTrainerProfile();
        if (!isMounted) return;

        if (!profile) {
          setTrainerName('');
          return;
        }

        setTrainerName(profile.first_name.trim());
      } catch (err) {
        console.error('Load trainer profile error:', err);
        if (isMounted) setTrainerName('');
      } finally {
        if (isMounted) setTrainerNameLoading(false);
      }
    }

    loadTrainerName();
    return () => { isMounted = false; };
  }, []);

  const loadToday = useCallback(async () => {
    setTodayLoading(true);
    try {
      const { data, error } = await supabase.from('workouts')
        .select('id, scheduled_date, scheduled_time, status, name, client_id, client:clients(first_name, last_name), workout_exercises(id)')
        .eq('trainer_id', getTrainerId())
        .eq('scheduled_date', selectedDate)
        .in('status', ['draft', 'scheduled', 'completed'])
        .order('scheduled_time', { ascending: true });
      if (error) throw error;
      setTodayWorkouts((data as any) ?? []);
    } catch (err) {
      console.error('Load dashboard workouts error:', err);
      setTodayWorkouts([]);
    } finally {
      setTodayLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setDashboardGreeting(current => {
        const next = buildDashboardGreeting();
        return next.period === current.period ? current : next;
      });
    }, 60_000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const start = toDateValue(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1));
    const end = toDateValue(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0));

    async function loadMonthWorkoutDates() {
      try {
        const { data, error } = await supabase.from('workouts')
          .select('scheduled_date')
          .eq('trainer_id', getTrainerId())
          .gte('scheduled_date', start)
          .lte('scheduled_date', end)
          .in('status', ['draft', 'scheduled', 'completed']);
        if (error) throw error;
        setMonthWorkoutDates(new Set((data ?? []).map(w => w.scheduled_date).filter(Boolean)));
      } catch (err) {
        console.error('Load month workout dates error:', err);
        setMonthWorkoutDates(new Set());
      }
    }

    loadMonthWorkoutDates();
  }, [calendarMonth]);

  const todayStats = useMemo(() => {
    const total = todayWorkouts.length;
    const uniqueClients = new Set(todayWorkouts.map(w => w.client_id)).size;
    return { total, uniqueClients };
  }, [todayWorkouts]);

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
    setTodayWorkouts(prev => prev.filter(w => w.id !== id));
    await queryClient.invalidateQueries({ queryKey: ['workouts'] });
    await queryClient.invalidateQueries({ queryKey: ['client-workouts'] });
    await loadToday();
  };

  const updateTime = async (id: string, newTime: string) => {
    if (!newTime) return;
    await rescheduleWorkout(id, selectedDate, newTime);
    setEditingTimeId(null);
    setEditingTimeValue('');
    setRecentlySavedTimeId(id);
    await queryClient.invalidateQueries({ queryKey: ['workouts'] });
    await queryClient.invalidateQueries({ queryKey: ['client-workouts'] });
    loadToday();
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

  const cancelClientPress = () => {
    if (clientPressTimer.current) clearTimeout(clientPressTimer.current);
    clientPressTimer.current = null;
  };

  const startClientPress = (event: ReactPointerEvent, workoutId: string) => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelClientPress();
    suppressClientClick.current = false;
    clientPressStart.current = { x: event.clientX, y: event.clientY };
    clientPressTimer.current = setTimeout(() => {
      suppressClientClick.current = true;
      triggerLightHaptic();
      setChangingClientWorkoutId(workoutId);
      clientPressTimer.current = null;
    }, LONG_PRESS_DELAY_MS);
  };

  const moveClientPress = (event: ReactPointerEvent) => {
    if (Math.hypot(event.clientX - clientPressStart.current.x, event.clientY - clientPressStart.current.y) > 8) cancelClientPress();
  };

  const cancelWorkoutPress = () => {
    if (workoutPressTimer.current) clearTimeout(workoutPressTimer.current);
    workoutPressTimer.current = null;
  };

  const startWorkoutPress = (event: ReactPointerEvent, workoutId: string) => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelWorkoutPress();
    suppressWorkoutClick.current = false;
    const x = event.clientX;
    const y = event.clientY;
    workoutPressStart.current = { x, y };
    workoutPressTimer.current = setTimeout(() => {
      suppressWorkoutClick.current = true;
      triggerLightHaptic();
      setWorkoutActionMenu({ workoutId, x, y });
      workoutPressTimer.current = null;
    }, LONG_PRESS_DELAY_MS);
  };

  const moveWorkoutPress = (event: ReactPointerEvent) => {
    if (Math.hypot(event.clientX - workoutPressStart.current.x, event.clientY - workoutPressStart.current.y) > 8) cancelWorkoutPress();
  };

  const closeWorkoutActionMenu = () => {
    setWorkoutActionMenu(null);
    suppressWorkoutClick.current = false;
  };

  useEffect(() => {
    const cancelPendingPresses = () => {
      cancelClientPress();
      cancelWorkoutPress();
    };
    window.addEventListener('pointerup', cancelPendingPresses);
    window.addEventListener('pointercancel', cancelPendingPresses);
    window.addEventListener('scroll', cancelPendingPresses, true);
    return () => {
      cancelPendingPresses();
      window.removeEventListener('pointerup', cancelPendingPresses);
      window.removeEventListener('pointercancel', cancelPendingPresses);
      window.removeEventListener('scroll', cancelPendingPresses, true);
    };
  }, []);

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
    await queryClient.invalidateQueries({ queryKey: ['workouts'] });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['client-workouts', getTrainerId(), previousClientId], refetchType: 'all' }),
      queryClient.invalidateQueries({ queryKey: ['client-workouts', getTrainerId(), nextClientId], refetchType: 'all' }),
    ]);
    await loadToday();
  };

  const sb: Record<string, string> = { completed: 'badge-green', scheduled: 'badge-blue', draft: 'badge-gray', skipped: 'badge-red' };
  const statusRu: Record<string, string> = { completed: 'Завершена', scheduled: 'Запланировано', draft: 'Черновик', skipped: 'Пропущена' };
  const pendingDeleteWorkout = deleteId ? todayWorkouts.find(w => w.id === deleteId) : null;
  const pendingClientChangeWorkout = changingClientWorkoutId ? todayWorkouts.find(w => w.id === changingClientWorkoutId) : null;
  const pendingWorkoutAction = workoutActionMenu
    ? todayWorkouts.find(workout => workout.id === workoutActionMenu.workoutId) ?? null
    : null;

  return (
    <div className="pb-20">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center justify-between">
          <div>
            <p className="text-[10px] text-gray-400 font-medium uppercase tracking-widest">{headerDateLabel}</p>
            <h1 className="text-xl font-bold text-gray-900 mt-0.5">{greetingLabel}{!trainerNameLoading && trainerName ? `, ${trainerName}` : ''}</h1>
          </div>
          <button
            onClick={() => onNavigate('subscription')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              isPro
                ? 'bg-gradient-to-r from-primary-600 to-emerald-500 text-white shadow-sm'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}
          >
            {isPro ? 'Pro' : 'Free'}
          </button>
        </div>
        {adminModeControl && <div className="border-t border-gray-100 px-4 py-2.5">{adminModeControl}</div>}
      </div>

      {/* Stats */}
      <div className="px-4 pt-4 grid grid-cols-3 gap-3">
        {[
          { icon: Users, bg: 'bg-primary-50', ic: 'text-primary-600', val: todayStats.uniqueClients, label: 'Клиентов' },
          { icon: Calendar, bg: 'bg-emerald-50', ic: 'text-emerald-600', val: todayStats.total, label: 'Записей' },
          { icon: TrendingUp, bg: 'bg-amber-50', ic: 'text-amber-600', val: todayWorkouts.filter(w => w.status === 'completed').length, label: 'Завершено' },
        ].map((s, i) => (
          <div key={i} className="card p-3.5">
            <div className={`w-7 h-7 rounded-lg ${s.bg} flex items-center justify-center mb-1.5`}>
              <s.icon className={`w-3.5 h-3.5 ${s.ic}`} />
            </div>
            <p className="text-2xl font-bold text-gray-900">{s.val}</p>
            <p className="text-[10px] text-gray-400 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Today Schedule */}
      <div className="px-4 mt-6">
        <div ref={calendarRef} className="relative mb-3 flex min-h-7 items-center justify-between gap-3">
          <button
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
            <div className="absolute top-7 left-0 right-0 z-30 rounded-xl border border-gray-100 bg-white p-3 shadow-xl">
              <div className="flex items-center justify-between mb-3">
                <button
                  onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
                  className="btn-ghost p-1.5"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <p className="text-sm font-semibold text-gray-900 capitalize">{calendarMonth.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</p>
                <button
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
                      onClick={() => {
                        setSelectedDate(value);
                        setCalendarMonth(day);
                        setShowCalendar(false);
                      }}
                      className={`pressable relative h-10 rounded-lg text-sm transition-colors ${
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
          <div className="space-y-2">
            {todayWorkouts.map(w => {
              const clientName = w.client ? `${w.client.first_name} ${w.client.last_name}` : 'Клиент';
              const hasWorkout = hasWorkoutContent(w);
              const workoutPressProps = w.status === 'completed'
                ? bindWorkoutPress(w, () => openWorkoutFromRow(w))
                : {
                    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => startWorkoutPress(event, w.id),
                    onPointerMove: moveWorkoutPress,
                    onPointerUp: cancelWorkoutPress,
                    onPointerCancel: cancelWorkoutPress,
                    onPointerLeave: cancelWorkoutPress,
                    onContextMenu: (event: React.MouseEvent<HTMLButtonElement>) => event.preventDefault(),
                    onClick: () => {
                      if (suppressWorkoutClick.current) {
                        suppressWorkoutClick.current = false;
                        return;
                      }
                      openWorkoutFromRow(w);
                    },
                  };
              return (
                <div key={w.id} className="card p-2.5 hover:border-gray-200 transition-colors">
                  <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1fr)_1.75rem] items-stretch gap-1.5">
                    <button
                      type="button"
                      onClick={() => startTimeEdit(w.id, w.scheduled_time)}
                      className="pressable group/time flex h-14 min-w-0 flex-col justify-between rounded-lg border border-gray-100 bg-gray-50 px-2 py-1.5 text-left transition-colors hover:border-primary-200 hover:bg-primary-50"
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
                      onPointerDown={event => startClientPress(event, w.id)}
                      onPointerMove={moveClientPress}
                      onPointerUp={cancelClientPress}
                      onPointerCancel={cancelClientPress}
                      onPointerLeave={cancelClientPress}
                      onContextMenu={event => event.preventDefault()}
                      onClick={() => {
                        if (suppressClientClick.current) {
                          suppressClientClick.current = false;
                          return;
                        }
                        onNavigate('client', { clientId: w.client_id });
                      }}
                      className="pressable group/client flex h-14 min-w-0 flex-col justify-between rounded-lg border border-gray-100 bg-gray-50 px-2 py-1.5 text-left transition-colors hover:border-primary-200 hover:bg-primary-50"
                      aria-label={`Открыть клиента: ${clientName}`}
                      title={clientName}
                    >
                      <span className="flex items-center justify-between gap-1 text-[9px] uppercase tracking-wide text-gray-400">
                        <span className="inline-flex min-w-0 items-center gap-1"><UserRound className="h-3 w-3 shrink-0" aria-hidden="true" />Клиент</span>
                        <ChevronRight className="h-3 w-3 shrink-0 text-gray-300 transition-colors group-hover/client:text-primary-500" aria-hidden="true" />
                      </span>
                      <span data-no-translate className="block w-full truncate text-xs font-medium text-gray-800">{clientName}</span>
                    </button>

                    <button
                      type="button"
                      {...workoutPressProps}
                      className={`group/workout flex h-14 min-w-0 select-none flex-col justify-between rounded-lg border border-gray-100 bg-gray-50 px-2 py-1.5 text-left transition-colors hover:border-primary-200 hover:bg-primary-50 [-webkit-touch-callout:none] ${workoutActionMenu?.workoutId === w.id ? 'pressable-none' : 'pressable'}`}
                      aria-label={`Открыть тренировку: ${hasWorkout ? w.name : 'Тренировка'}`}
                      title={hasWorkout ? w.name : 'Тренировка'}
                    >
                      <span className="flex items-center justify-between gap-1 text-[9px] uppercase tracking-wide text-gray-400">
                        <span className="inline-flex min-w-0 items-center gap-1"><Dumbbell className="h-3 w-3 shrink-0" aria-hidden="true" />Тренировка</span>
                        <ChevronRight className="h-3 w-3 shrink-0 text-gray-300 transition-colors group-hover/workout:text-primary-500" aria-hidden="true" />
                      </span>
                      <span className="block w-full truncate text-xs font-medium text-gray-800">{hasWorkout ? w.name : 'Тренировка'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteId(w.id)}
                      className="pressable-icon flex h-14 items-center justify-center rounded-lg text-gray-300 transition-colors hover:bg-red-50 hover:text-red-500 data-[pressed=true]:text-red-600"
                      aria-label="Убрать из расписания"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-2 flex min-w-0 items-center justify-between gap-2 px-1">
                    <div className="min-w-0">
                      {recentlySavedTimeId === w.id
                        ? <span className="text-[10px] font-medium text-emerald-600">Время сохранено</span>
                        : <span className={sb[w.status] ?? 'badge-gray'}>{statusRu[w.status] ?? w.status}</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => openWorkoutBuilder(w)}
                      className="pressable inline-flex min-w-0 items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-medium text-primary-500 hover:bg-primary-50 hover:text-primary-600"
                    >
                      <Sparkles className="h-3 w-3 shrink-0" />
                      <span className="truncate">{hasWorkout ? 'Умное заполнение' : 'Создать с AI'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            <button
              onClick={() => setShowScheduleModal(true)}
              className="card p-3 w-full text-left hover:border-gray-200 transition-colors"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400 font-medium w-12">--:--</span>
                <span className="text-xs text-gray-400">—</span>
                <span className="text-sm text-gray-400 hover:text-gray-900 transition-colors">Записать на дату</span>
              </div>
            </button>
          </div>
        )}
      </div>

      {/* Upgrade Card */}
      {!isPro && <div className="px-4 mt-6">
        <button onClick={() => onNavigate('subscription')} className="card p-4 w-full text-left hover:border-primary-200 transition-colors group">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center"><Zap className="w-5 h-5 text-white" /></div>
            <div className="flex-1"><p className="text-sm font-semibold text-gray-900">Обновить до Pro</p><p className="text-xs text-gray-400">Безлимит клиентов и весь конструктор</p></div>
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

      {workoutActionMenu && pendingWorkoutAction && (
        <div className="fixed inset-0 z-[70]" onClick={closeWorkoutActionMenu}>
          <div
            className="absolute w-44 overflow-hidden rounded-xl border border-gray-100 bg-white p-1.5 shadow-xl"
            style={{
              left: Math.max(12, Math.min(workoutActionMenu.x - 20, window.innerWidth - 188)),
              top: Math.max(
                12,
                Math.min(
                  workoutActionMenu.y + 12,
                  window.innerHeight - (hasWorkoutContent(pendingWorkoutAction) ? 116 : 68)
                )
              ),
            }}
            onClick={event => event.stopPropagation()}
          >
            {hasWorkoutContent(pendingWorkoutAction) ? (
              <>
                <button
                  type="button"
                  onClick={() => openWorkoutBuilder(pendingWorkoutAction)}
                  className="pressable flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  <Pencil className="h-4 w-4 text-gray-400" />
                  Редактировать
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorkoutActionMenu(null);
                    suppressWorkoutClick.current = false;
                    setDeleteId(pendingWorkoutAction.id);
                  }}
                  className="pressable flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                  Удалить
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => openWorkoutBuilder(pendingWorkoutAction)}
                className="pressable flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-50"
              >
                <Dumbbell className="h-4 w-4 text-gray-400" />
                Создать
              </button>
            )}
          </div>
        </div>
      )}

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
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
          <div className="bg-white w-full rounded-t-2xl overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">Время записи</h2>
              <button onClick={cancelTimeEdit} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4">
              <TimeWheel value={editingTimeValue} onChange={setEditingTimeValue} />
              <button onClick={() => updateTime(editingTimeId, editingTimeValue)} className="btn-primary w-full py-3 mt-2">
                Готово
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Modal */}
      {showScheduleModal && (
        <ScheduleModal
          clients={clients}
          selectedDate={selectedDate}
          selectedDateLabel={selectedDateLabel}
          onClose={() => setShowScheduleModal(false)}
          onSuccess={() => {
  loadToday();
  queryClient.invalidateQueries({ queryKey: ['workouts'] });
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
  onSuccess: () => void;
}) {
  const [selectedClient, setSelectedClient] = useState('');
  const [selectedTime, setSelectedTime] = useState('09:00');
  const [selectedWorkoutId, setSelectedWorkoutId] = useState('');
  const [clientWorkouts, setClientWorkouts] = useState<{ id: string; name: string; status: string; scheduled_date: string | null }[]>([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (selectedClient) {
      supabase.from('workouts')
        .select('id, name, status, scheduled_date')
        .eq('client_id', selectedClient)
        .eq('trainer_id', getTrainerId())
        .eq('status', 'scheduled')
        .then(({ data }) => {
          setClientWorkouts((data as any) ?? []);
        });
    } else {
      setClientWorkouts([]);
      setSelectedWorkoutId('');
    }
  }, [selectedClient]);

  const handleCreate = async () => {
    if (!selectedClient) return;
    setCreating(true);

    try {
      if (selectedWorkoutId) {
        await rescheduleWorkout(selectedWorkoutId, selectedDate, selectedTime);
      } else {
        await scheduleEmptyWorkout(selectedClient, selectedDate, selectedTime);
      }

      onSuccess();
      onClose();
    } catch (err) {
      console.error('Schedule workout error:', err);
      alert('Не удалось записать тренировку.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
      <div className="bg-white w-full rounded-t-2xl overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-base font-bold text-gray-900">Записать на {selectedDateLabel.toLowerCase()}</h2>
          <button onClick={onClose} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-4">
          <div>
            <label className="text-[10px] text-gray-400 uppercase tracking-wider">Клиент</label>
            <select
              value={selectedClient}
              onChange={e => setSelectedClient(e.target.value)}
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
              <label className="text-[10px] text-gray-400 uppercase tracking-wider">Запланированная тренировка</label>
              <select
                value={selectedWorkoutId}
                onChange={e => setSelectedWorkoutId(e.target.value)}
                className="input-field mt-0.5 w-full"
              >
                <option value="">Новая запись</option>
                {clientWorkouts.map(w => (
                  <option key={w.id} value={w.id}>{w.name} {w.scheduled_date ? `(${w.scheduled_date})` : ''}</option>
                ))}
              </select>
              {selectedWorkoutId && (
                <p className="text-xs text-gray-400 mt-1">Выбранная тренировка будет перенесена на эту дату</p>
              )}
            </div>
          )}

          <div>
            <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-2 block">Время</label>
            <TimeWheel value={selectedTime} onChange={setSelectedTime} />
          </div>

          <button onClick={handleCreate} disabled={!selectedClient || creating} className="btn-primary w-full py-3">
            {creating ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : 'Записать'}
          </button>
        </div>
      </div>
    </div>
  );
}
