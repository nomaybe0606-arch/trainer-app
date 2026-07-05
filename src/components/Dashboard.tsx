import { Users, Calendar, TrendingUp, Zap, Sparkles, ChevronDown, ChevronLeft, ChevronRight, X, Trash2, Pencil, Check } from 'lucide-react';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useClients } from '../lib/hooks';
import { supabase, ensureTrainerProfile, getTrainerId, getTrainerProfile } from '../lib/supabase';
import type { Screen } from '../lib/types';
import { useQueryClient } from '@tanstack/react-query';
import { rescheduleWorkout, unscheduleWorkout } from '../lib/workoutService';

interface TodayWorkout {
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  status: string;
  name: string;
  client_id: string;
  client?: { first_name: string; last_name: string } | null;
}

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

const toDateValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const fromDateValue = (value: string) => new Date(`${value}T00:00:00`);

const monthTitle = (date: Date) =>
  date.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });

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

export default function Dashboard({ onNavigate }: Props) {
  const { clients } = useClients();
  const queryClient = useQueryClient();
  const [todayWorkouts, setTodayWorkouts] = useState<TodayWorkout[]>([]);
  const [todayLoading, setTodayLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(() => toDateValue(new Date()));
  const [calendarMonth, setCalendarMonth] = useState(() => fromDateValue(toDateValue(new Date())));
  const [showCalendar, setShowCalendar] = useState(false);
  const [monthWorkoutDates, setMonthWorkoutDates] = useState<Set<string>>(new Set());
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingTimeId, setEditingTimeId] = useState<string | null>(null);
  const [editingTimeValue, setEditingTimeValue] = useState('');
  const [recentlySavedTimeId, setRecentlySavedTimeId] = useState<string | null>(null);
  const isPro = localStorage.getItem('subscriptionPlan') === 'pro';
  const [trainerName, setTrainerName] = useState('');
  const [trainerNameLoading, setTrainerNameLoading] = useState(true);

  const todayDate = toDateValue(new Date());
  const selectedDateObj = fromDateValue(selectedDate);
  const headerDateLabel = selectedDateObj.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' });
  const selectedDateLabel = selectedDate === todayDate
    ? 'Сегодня'
    : selectedDateObj.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' });

  useEffect(() => {
    let isMounted = true;

    async function loadTrainerName() {
      console.log('loading trainer profile');
      setTrainerName('');
      setTrainerNameLoading(true);

      try {
        const profile = await getTrainerProfile();
        console.log('profile result', profile);
        if (!isMounted) return;

        if (!profile) {
          setTrainerName('');
          return;
        }

        const fullName = `${profile.first_name} ${profile.last_name}`.trim();
        setTrainerName(fullName);
      } catch (err) {
        console.error('trainer profile error', err);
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
        .select('id, scheduled_date, scheduled_time, status, name, client_id, client:clients(first_name, last_name)')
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

 const deleteWorkout = async (id: string) => {
  await unscheduleWorkout(id);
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

  const sb: Record<string, string> = { completed: 'badge-green', scheduled: 'badge-blue', draft: 'badge-gray', skipped: 'badge-red' };
  const statusRu: Record<string, string> = { completed: 'Завершена', scheduled: 'Запланировано', draft: 'Черновик', skipped: 'Пропущена' };

  return (
    <div className="pb-20">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center justify-between">
          <div>
            <p className="text-[10px] text-gray-400 font-medium uppercase tracking-widest">{headerDateLabel}</p>
            <h1 className="text-xl font-bold text-gray-900 mt-0.5">Доброе утро{!trainerNameLoading && trainerName ? `, ${trainerName}` : ''}</h1>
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
        <div className="relative mb-3">
          <button
            onClick={() => setShowCalendar(prev => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-900 uppercase tracking-widest"
          >
            {selectedDateLabel}
            <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${showCalendar ? 'rotate-180' : ''}`} />
          </button>
          {showCalendar && (
            <div className="absolute top-7 left-0 right-0 z-30 rounded-xl border border-gray-100 bg-white p-3 shadow-xl">
              <div className="flex items-center justify-between mb-3">
                <button
                  onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
                  className="btn-ghost p-1.5"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <p className="text-sm font-semibold text-gray-900 capitalize">{monthTitle(calendarMonth)}</p>
                <button
                  onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
                  className="btn-ghost p-1.5"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(day => (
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
                      className={`relative h-10 rounded-lg text-sm transition-colors ${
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
              const hasWorkout = w.status === 'scheduled' || w.status === 'completed';
              const isEditingTime = editingTimeId === w.id;
              return (
                <div key={w.id} className="card p-3 flex items-center gap-2 group">
                  {isEditingTime ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="time"
                        value={editingTimeValue}
                        onChange={(e) => setEditingTimeValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') updateTime(w.id, editingTimeValue);
                          if (e.key === 'Escape') cancelTimeEdit();
                        }}
                        autoFocus
                        className="text-xs font-medium w-20 px-2 py-1 border border-primary-300 rounded focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                      <button
                        onClick={() => updateTime(w.id, editingTimeValue)}
                        className="p-1 text-emerald-600 rounded hover:bg-emerald-50 active:bg-emerald-100"
                        aria-label="Сохранить время"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={cancelTimeEdit}
                        className="p-1 text-gray-400 rounded hover:bg-gray-100 active:bg-gray-200"
                        aria-label="Отменить изменение времени"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="w-20 shrink-0">
                      <button
                        onClick={() => startTimeEdit(w.id, w.scheduled_time)}
                        className="inline-flex items-center gap-1 text-xs text-gray-500 font-medium hover:text-primary-600 transition-colors"
                        aria-label="Изменить время"
                      >
                        {formatTime(w.scheduled_time)}
                        <Pencil className="w-3 h-3 text-gray-300" />
                      </button>
                      {recentlySavedTimeId === w.id && (
                        <p className="text-[10px] text-emerald-600 mt-0.5">Сохранено</p>
                      )}
                    </div>
                  )}
                  <span className="text-xs text-gray-400">—</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <button
                        onClick={() => onNavigate('client', { clientId: w.client_id })}
                        className="text-sm font-medium text-gray-900 hover:text-primary-600"
                      >
                        {clientName}
                      </button>
                      <span className="text-sm text-gray-400">—</span>
                      {hasWorkout ? (
                        <>
                          <button
                            onClick={() => onNavigate('progression', { workoutId: w.id, clientId: w.client_id, returnTo: 'dashboard' })}
                            className="text-sm text-gray-700 hover:text-primary-600"
                          >
                            {w.name}
                          </button>
                          <span className={sb[w.status] ?? 'badge-gray'}>{statusRu[w.status] ?? w.status}</span>
                          <button
                            onClick={() => onNavigate('workout-builder', { clientId: w.client_id, workoutId: w.id, scheduledDate: w.scheduled_date, scheduledTime: w.scheduled_time || '', returnTo: 'dashboard' })}
                            className="text-xs text-primary-500 hover:text-primary-600 font-medium flex items-center gap-1 ml-1"
                          >
                            <Sparkles className="w-3 h-3" />умное заполнение
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => onNavigate('workout-builder', { clientId: w.client_id, workoutId: w.id, scheduledDate: w.scheduled_date, scheduledTime: w.scheduled_time || '', returnTo: 'dashboard' })}
                            className="text-sm text-gray-700 hover:text-primary-600"
                          >
                            Тренировка не создана
                          </button>
                          <button
                            onClick={() => onNavigate('workout-builder', { clientId: w.client_id, workoutId: w.id, scheduledDate: w.scheduled_date, scheduledTime: w.scheduled_time || '', returnTo: 'dashboard' })}
                            className="text-xs text-primary-500 hover:text-primary-600 font-medium flex items-center gap-1 ml-1"
                          >
                            <Sparkles className="w-3 h-3" />создать с AI
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => setDeleteId(w.id)}
                    className="p-1 text-gray-300 hover:text-red-500 active:text-red-600 transition-colors"
                    aria-label="Убрать из расписания"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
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
      <div className="px-4 mt-6">
        <button onClick={() => onNavigate('subscription')} className="card p-4 w-full text-left hover:border-primary-200 transition-colors group">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center"><Zap className="w-5 h-5 text-white" /></div>
            <div className="flex-1"><p className="text-sm font-semibold text-gray-900">Обновить до Pro</p><p className="text-xs text-gray-400">Безлимит клиентов и AI-подсказки</p></div>
            <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-primary-400 transition-colors" />
          </div>
        </button>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteId && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            <h3 className="text-base font-bold text-gray-900 mb-2">Убрать из расписания?</h3>
            <p className="text-sm text-gray-500 mb-4">Тренировка останется в плане клиента, но пропадет из календаря на эту дату.</p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteId(null)} className="btn-secondary flex-1">Отмена</button>
              <button onClick={() => deleteWorkout(deleteId)} className="bg-red-500 text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-red-600 flex-1">Убрать</button>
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
  const [selectedHour, setSelectedHour] = useState(9);
  const [selectedMinute, setSelectedMinute] = useState(0);
  const [selectedWorkoutId, setSelectedWorkoutId] = useState('');
  const [clientWorkouts, setClientWorkouts] = useState<{ id: string; name: string; status: string; scheduled_date: string | null }[]>([]);
  const [creating, setCreating] = useState(false);

  const hours = Array.from({ length: 24 }, (_, i) => i);
  const minutes = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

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
      const timeStr = `${selectedHour.toString().padStart(2, '0')}:${selectedMinute.toString().padStart(2, '0')}:00`;

      if (selectedWorkoutId) {
        await rescheduleWorkout(selectedWorkoutId, selectedDate, `${selectedHour.toString().padStart(2, '0')}:${selectedMinute.toString().padStart(2, '0')}`);
      } else {
        await ensureTrainerProfile();
        const { error } = await supabase.from('workouts').insert({
          client_id: selectedClient,
          trainer_id: getTrainerId(),
          name: 'Тренировка',
          status: 'draft',
          scheduled_date: selectedDate,
          scheduled_time: timeStr,
        });
        if (error) throw error;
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
            <div className="relative flex items-center justify-center gap-2 py-4">
              <div className="absolute top-1/2 -translate-y-1/2 left-4 right-4 h-11 bg-gray-100 rounded-lg pointer-events-none" />
              <div className="relative h-44 overflow-y-auto snap-y snap-mandatory scrollbar-hide" style={{ scrollSnapType: 'y mandatory' }}>
                <div className="h-16" />
                {hours.map(h => (
                  <div key={h} className="h-11 flex items-center justify-center snap-center cursor-pointer" onClick={() => setSelectedHour(h)}>
                    <span className={`text-2xl font-light ${selectedHour === h ? 'text-gray-900 font-medium' : 'text-gray-300'}`}>
                      {h.toString().padStart(2, '0')}
                    </span>
                  </div>
                ))}
                <div className="h-16" />
              </div>
              <span className="text-2xl text-gray-400">:</span>
              <div className="relative h-44 overflow-y-auto snap-y snap-mandatory scrollbar-hide" style={{ scrollSnapType: 'y mandatory' }}>
                <div className="h-16" />
                {minutes.map(m => (
                  <div key={m} className="h-11 flex items-center justify-center snap-center cursor-pointer" onClick={() => setSelectedMinute(m)}>
                    <span className={`text-2xl font-light ${selectedMinute === m ? 'text-gray-900 font-medium' : 'text-gray-300'}`}>
                      {m.toString().padStart(2, '0')}
                    </span>
                  </div>
                ))}
                <div className="h-16" />
              </div>
            </div>
          </div>

          <button onClick={handleCreate} disabled={!selectedClient || creating} className="btn-primary w-full py-3">
            {creating ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : 'Записать'}
          </button>
        </div>
      </div>
    </div>
  );
}
