import { Archive, ChevronRight, History, Inbox, Lightbulb, MessageSquareWarning, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  loadFeedback,
  archiveFeedback,
  archiveResolvedFeedback,
  updateFeedbackStatus,
  type FeedbackItem,
  type FeedbackStatus,
  type FeedbackType,
} from '../lib/feedbackService';
import { triggerLightHaptic } from '../lib/haptics';
import { LONG_PRESS_DELAY_MS, LONG_PRESS_MOVE_TOLERANCE_PX } from '../lib/interactionTimings';

type FeedbackFilter = 'all' | FeedbackType;

const ADMIN_NAVIGATION = [
  { id: 'feedback', label: 'Обращения', enabled: true },
  { id: 'users', label: 'Пользователи', enabled: false },
  { id: 'subscriptions', label: 'Подписки', enabled: false },
  { id: 'payments', label: 'Платежи', enabled: false },
  { id: 'statistics', label: 'Статистика', enabled: false },
  { id: 'ai', label: 'AI', enabled: false },
] as const;

const STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: 'Новое',
  in_progress: 'В работе',
  resolved: 'Решено',
};

const STATUS_CLASSES: Record<FeedbackStatus, string> = {
  new: 'bg-red-50 text-red-600',
  in_progress: 'bg-amber-50 text-amber-600',
  resolved: 'bg-emerald-50 text-emerald-600',
};

export default function AdminDashboard({ adminModeControl }: { adminModeControl?: ReactNode }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<FeedbackFilter>('all');
  const [view, setView] = useState<'inbox' | 'history'>('inbox');
  const [historySearch, setHistorySearch] = useState('');
  const [selectedFeedback, setSelectedFeedback] = useState<FeedbackItem | null>(null);
  const [actionFeedback, setActionFeedback] = useState<FeedbackItem | null>(null);
  const [archiveConfirmFeedback, setArchiveConfirmFeedback] = useState<FeedbackItem | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStart = useRef({ x: 0, y: 0 });
  const suppressNextClick = useRef(false);

  const { data: feedback = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-feedback'],
    queryFn: loadFeedback,
    refetchInterval: 30_000,
  });

  const inboxFeedback = useMemo(() => feedback.filter(item => !item.archived_at), [feedback]);
  const stats = useMemo(() => ({
    new: inboxFeedback.filter(item => item.status === 'new').length,
    inProgress: inboxFeedback.filter(item => item.status === 'in_progress').length,
    resolved: inboxFeedback.filter(item => item.status === 'resolved').length,
  }), [inboxFeedback]);

  const currentFeedback = view === 'inbox' ? inboxFeedback : feedback;
  const filteredFeedback = useMemo(() => {
    const byType = filter === 'all' ? currentFeedback : currentFeedback.filter(item => item.type === filter);
    const query = historySearch.trim().toLocaleLowerCase('ru-RU');
    if (view !== 'history' || !query) return byType;
    return byType.filter(item => {
      const searchable = [item.user?.first_name, item.user?.last_name, item.user?.email]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('ru-RU');
      return searchable.includes(query);
    });
  }, [currentFeedback, filter, historySearch, view]);

  useEffect(() => {
    const cancelPendingPress = () => {
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    };
    window.addEventListener('pointerup', cancelPendingPress);
    window.addEventListener('pointercancel', cancelPendingPress);
    window.addEventListener('scroll', cancelPendingPress, true);
    return () => {
      cancelPendingPress();
      window.removeEventListener('pointerup', cancelPendingPress);
      window.removeEventListener('pointercancel', cancelPendingPress);
      window.removeEventListener('scroll', cancelPendingPress, true);
    };
  }, []);

  const clearLongPressTimer = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };

  const bindFeedbackPress = (item: FeedbackItem) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (!event.isPrimary || event.button !== 0) return;
      clearLongPressTimer();
      suppressNextClick.current = false;
      longPressStart.current = { x: event.clientX, y: event.clientY };
      longPressTimer.current = setTimeout(() => {
        suppressNextClick.current = true;
        triggerLightHaptic();
        setActionFeedback(item);
        longPressTimer.current = null;
      }, LONG_PRESS_DELAY_MS);
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      if (!longPressTimer.current) return;
      if (Math.hypot(event.clientX - longPressStart.current.x, event.clientY - longPressStart.current.y) > LONG_PRESS_MOVE_TOLERANCE_PX) {
        clearLongPressTimer();
      }
    },
    onPointerUp: clearLongPressTimer,
    onPointerCancel: clearLongPressTimer,
    onPointerLeave: clearLongPressTimer,
    onContextMenu: (event: MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      clearLongPressTimer();
      suppressNextClick.current = true;
      setActionFeedback(item);
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (suppressNextClick.current) {
        event.preventDefault();
        suppressNextClick.current = false;
        return;
      }
      setSelectedFeedback(item);
    },
  });

  const changeItemStatus = async (item: FeedbackItem, status: FeedbackStatus) => {
    if (item.status === status) {
      setActionFeedback(null);
      return;
    }
    setUpdatingStatus(true);
    try {
      await updateFeedbackStatus(item.id, status);
      setSelectedFeedback(current => current?.id === item.id ? { ...current, status } : current);
      setActionFeedback(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-feedback'] }),
        queryClient.invalidateQueries({ queryKey: ['new-feedback-count'] }),
      ]);
    } catch (error) {
      console.error('Update feedback status error:', error);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const changeStatus = async (status: FeedbackStatus) => {
    if (!selectedFeedback) return;
    await changeItemStatus(selectedFeedback, status);
  };

  const archiveResolved = async () => {
    setArchiving(true);
    try {
      await archiveResolvedFeedback();
      await queryClient.invalidateQueries({ queryKey: ['admin-feedback'] });
    } catch (error) {
      console.error('Archive resolved feedback error:', error);
    } finally {
      setArchiving(false);
    }
  };

  const archiveItem = async (item: FeedbackItem) => {
    setArchiving(true);
    try {
      await archiveFeedback(item.id);
      setSelectedFeedback(current => current?.id === item.id ? null : current);
      setActionFeedback(null);
      setArchiveConfirmFeedback(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-feedback'] }),
        queryClient.invalidateQueries({ queryKey: ['new-feedback-count'] }),
      ]);
    } catch (error) {
      console.error('Archive feedback error:', error);
    } finally {
      setArchiving(false);
    }
  };

  const requestArchive = (item: FeedbackItem) => {
    setActionFeedback(null);
    if (item.status === 'resolved') {
      void archiveItem(item);
      return;
    }
    setArchiveConfirmFeedback(item);
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-8">
      <header className="sticky top-0 z-30 border-b border-gray-100 bg-white/90 px-4 py-4 backdrop-blur-xl">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-primary-500">CoachFlow Admin</p>
        <h1 className="mt-0.5 text-lg font-bold text-gray-900">Обращения</h1>
        {adminModeControl && <div className="mt-3 border-t border-gray-100 pt-2.5">{adminModeControl}</div>}
      </header>

      <main className="space-y-4 px-4 pt-4">
        <nav className="flex gap-2 overflow-x-auto pb-1 scrollbar-none" aria-label="Разделы админки">
          {ADMIN_NAVIGATION.filter(item => item.enabled).map(item => (
            <button key={item.id} type="button" className="shrink-0 rounded-lg bg-gray-900 px-3 py-2 text-xs font-medium text-white">
              {item.label}
            </button>
          ))}
        </nav>

        <section className="grid grid-cols-3 gap-2">
          <StatCard label="Новые" value={stats.new} tone="text-red-500" />
          <StatCard label="В работе" value={stats.inProgress} tone="text-amber-500" />
          <StatCard label="Решённые" value={stats.resolved} tone="text-emerald-500" />
        </section>

        <div>
          <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
            <button
              type="button"
              onClick={() => setView('inbox')}
              aria-pressed={view === 'inbox'}
              className={`pressable flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium ${view === 'inbox' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400'}`}
            >
              <Inbox className="h-3.5 w-3.5" /> Входящие
            </button>
            <button
              type="button"
              onClick={() => setView('history')}
              aria-pressed={view === 'history'}
              className={`pressable flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium ${view === 'history' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400'}`}
            >
              <History className="h-3.5 w-3.5" /> История
            </button>
          </div>
          {view === 'inbox' && stats.resolved > 0 && (
            <button type="button" onClick={() => void archiveResolved()} disabled={archiving} className="pressable mt-2 ml-auto flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-gray-400 disabled:opacity-50">
              <Archive className="h-3.5 w-3.5" /> Очистить решённые
            </button>
          )}
        </div>

        {view === 'history' && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={historySearch}
              onChange={event => setHistorySearch(event.target.value)}
              className="input-field pl-9"
              placeholder="Поиск по имени или email"
              aria-label="Поиск обращений по имени или email"
            />
          </div>
        )}

        <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
          {([['all', 'Все'], ['bug', 'Проблемы'], ['idea', 'Идеи']] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={`pressable flex-1 rounded-lg py-2 text-xs font-medium ${filter === value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <section className="space-y-2">
          {isLoading ? (
            [1, 2, 3].map(item => <div key={item} className="h-24 animate-pulse rounded-xl bg-white" />)
          ) : isError ? (
            <div className="card p-5 text-center">
              <p className="text-sm font-medium text-gray-700">Не удалось загрузить обращения</p>
              <button type="button" onClick={() => void refetch()} className="btn-secondary mt-3 px-4 py-2 text-sm">Повторить</button>
            </div>
          ) : filteredFeedback.length === 0 ? (
            <div className="py-12 text-center">
              <Inbox className="mx-auto h-9 w-9 text-gray-300" />
              <p className="mt-3 text-sm text-gray-400">Обращений пока нет</p>
            </div>
          ) : filteredFeedback.map(item => (
            <button key={item.id} type="button" {...bindFeedbackPress(item)} className="pressable card flex w-full select-none items-center gap-3 p-4 text-left [-webkit-touch-callout:none]">
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.type === 'bug' ? 'bg-red-50 text-red-500' : 'bg-amber-50 text-amber-500'}`}>
                {item.type === 'bug' ? <MessageSquareWarning className="h-4 w-4" /> : <Lightbulb className="h-4 w-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-gray-800">{item.type === 'bug' ? 'Проблема' : 'Идея'}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${STATUS_CLASSES[item.status]}`}>{STATUS_LABELS[item.status]}</span>
                  {view === 'history' && item.archived_at && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[9px] font-semibold text-gray-400">В архиве</span>}
                  <time className="ml-auto shrink-0 text-[10px] text-gray-300">{formatDate(item.created_at)}</time>
                </div>
                <p className="mt-1 truncate text-sm text-gray-600">{item.message}</p>
                <p className="mt-1 truncate text-[11px] font-medium text-gray-500">{feedbackUserName(item)}</p>
                {item.user?.email && <p className="truncate text-[10px] text-gray-400">{item.user.email}</p>}
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" />
            </button>
          ))}
        </section>
      </main>

      {actionFeedback && (
        <div className="fixed inset-0 z-[130] flex items-end bg-black/40" onClick={() => setActionFeedback(null)}>
          <div className="mx-auto w-full max-w-lg rounded-t-2xl bg-white p-4" onClick={event => event.stopPropagation()}>
            <div className="mb-3 px-1">
              <p className="truncate text-sm font-semibold text-gray-900">{feedbackUserName(actionFeedback)}</p>
              {actionFeedback.user?.email && <p className="truncate text-xs text-gray-400">{actionFeedback.user.email}</p>}
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => void changeItemStatus(actionFeedback, 'in_progress')}
                disabled={updatingStatus || actionFeedback.status === 'in_progress'}
                className="pressable flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm text-gray-700 disabled:opacity-40"
              >
                В работе <span className="h-2 w-2 rounded-full bg-amber-400" />
              </button>
              <button
                type="button"
                onClick={() => void changeItemStatus(actionFeedback, 'resolved')}
                disabled={updatingStatus || actionFeedback.status === 'resolved'}
                className="pressable flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm text-gray-700 disabled:opacity-40"
              >
                Решено <span className="h-2 w-2 rounded-full bg-emerald-500" />
              </button>
              {!actionFeedback.archived_at && (
                <button
                  type="button"
                  onClick={() => requestArchive(actionFeedback)}
                  disabled={archiving}
                  className="pressable flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-sm text-red-500 disabled:opacity-40"
                >
                  <Archive className="h-4 w-4" /> Убрать из входящих
                </button>
              )}
            </div>
            <button type="button" onClick={() => setActionFeedback(null)} className="btn-secondary mt-2 w-full py-3">Отмена</button>
          </div>
        </div>
      )}

      {archiveConfirmFeedback && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-500">
              <Archive className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-gray-900">Убрать нерешённое обращение?</h2>
            <p className="mt-2 text-sm leading-relaxed text-gray-500">
              Обращение ещё имеет статус «{STATUS_LABELS[archiveConfirmFeedback.status]}». Оно исчезнет из входящих, но останется в общей истории.
            </p>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => setArchiveConfirmFeedback(null)} className="btn-secondary flex-1 py-3">Отмена</button>
              <button type="button" onClick={() => void archiveItem(archiveConfirmFeedback)} disabled={archiving} className="flex-1 rounded-lg bg-red-500 px-3 py-3 text-sm font-medium text-white disabled:opacity-50">
                Убрать
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedFeedback && (
        <div className="fixed inset-0 z-[120] flex items-end bg-black/40 sm:items-center sm:p-4">
          <div className="mx-auto max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-gray-900">{selectedFeedback.type === 'bug' ? 'Проблема' : 'Идея'}</h2>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CLASSES[selectedFeedback.status]}`}>{STATUS_LABELS[selectedFeedback.status]}</span>
                </div>
                <p className="mt-1 text-xs text-gray-400">{feedbackUserName(selectedFeedback)} · {formatDate(selectedFeedback.created_at)}</p>
                {selectedFeedback.user?.email && <p className="mt-0.5 text-xs text-gray-400">{selectedFeedback.user.email}</p>}
              </div>
              <button type="button" onClick={() => setSelectedFeedback(null)} className="btn-ghost p-1.5" aria-label="Закрыть"><X className="h-5 w-5" /></button>
            </div>

            <div className="mt-5 rounded-xl bg-gray-50 p-4">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">{selectedFeedback.message}</p>
              {selectedFeedback.additional_context && (
                <div className="mt-4 border-t border-gray-200 pt-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">Почему это полезно</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{selectedFeedback.additional_context}</p>
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-gray-100 p-3"><p className="text-gray-400">Экран</p><p className="mt-1 truncate font-medium text-gray-700">{selectedFeedback.source_screen || 'Не указан'}</p></div>
              <div className="rounded-lg border border-gray-100 p-3"><p className="text-gray-400">Устройство</p><p className="mt-1 truncate font-medium text-gray-700">{String(selectedFeedback.technical_info?.platform || 'Не указано')}</p></div>
            </div>

            <p className="mb-2 mt-5 text-xs font-semibold text-gray-500">Изменить статус</p>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(STATUS_LABELS) as FeedbackStatus[]).map(status => (
                <button
                  key={status}
                  type="button"
                  onClick={() => void changeStatus(status)}
                  disabled={updatingStatus}
                  className={`pressable rounded-lg border px-2 py-2.5 text-xs font-medium disabled:opacity-50 ${selectedFeedback.status === status ? `${STATUS_CLASSES[status]} border-current` : 'border-gray-200 text-gray-500'}`}
                >
                  {STATUS_LABELS[status]}
                </button>
              ))}
            </div>
            {!selectedFeedback.archived_at && (
              <button type="button" onClick={() => requestArchive(selectedFeedback)} disabled={archiving} className="btn-secondary mt-3 w-full gap-2 py-3 disabled:opacity-50">
                <Archive className="h-4 w-4" /> Убрать из входящих
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className="card p-3 text-center"><p className={`text-xl font-bold ${tone}`}>{value}</p><p className="mt-0.5 text-[10px] text-gray-400">{label}</p></div>;
}

function feedbackUserName(item: FeedbackItem) {
  const fullName = [item.user?.first_name, item.user?.last_name].filter(Boolean).join(' ');
  return fullName || 'Без имени';
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}
