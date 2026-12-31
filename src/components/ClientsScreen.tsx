import { createClientWithTransport } from '../lib/clientCreation';
import { archiveAccessibleClient } from '../lib/clientAccess';
import { useState } from 'react';
import { Plus, Search, X, ChevronRight, UserPlus, Weight, Trash2, LockKeyhole } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { clientDetailQueryKey, useClients } from '../lib/hooks';
import { supabase, ensureTrainerProfile, getTrainerId } from '../lib/supabase';
import type { Screen } from '../lib/types';
import { FREE_ACTIVE_CLIENT_LIMIT, getCurrentSubscriptionPlan } from '../lib/subscriptionConfig';
import SwipeActionSurface from './SwipeActionSurface';
import HoldActionMenu from './HoldActionMenu';
import { useHoldActionMenu } from '../lib/useHoldActionMenu';
import { clientColorValue } from '../lib/personalization';
import { useTrialActivity } from '../lib/trialActivity';

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function ClientsScreen({ onNavigate }: Props) {
  const queryClient = useQueryClient();
  const { clients, loading, reload, error: clientError } = useClients(true);
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [newFirst, setNewFirst] = useState('');
  const [newLast, setNewLast] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const [newWeight, setNewWeight] = useState('');
  const [newLimitations, setNewLimitations] = useState('');
  const [adding, setAdding] = useState(false);
  const [deleteClientId, setDeleteClientId] = useState<string | null>(null);
  const [showClientLimit, setShowClientLimit] = useState(false);
  useTrialActivity(showAdd || adding);
  const availableCount = clients.filter(client => !client.access_locked).length;
  const pro = getCurrentSubscriptionPlan(getTrainerId()) === 'pro';
  const { menu: clientMenu, bindHoldActions: bindClientActions, closeMenu: closeClientMenu, chooseAction: chooseClientAction } = useHoldActionMenu();

  const openAddClient = () => {
    const freeLimitReached = getCurrentSubscriptionPlan(getTrainerId()) === 'free' && availableCount >= FREE_ACTIVE_CLIENT_LIMIT;
    if (freeLimitReached) {
      setShowClientLimit(true);
      return;
    }
    setShowAdd(true);
  };

  const filtered = search
    ? clients.filter(c => `${c.first_name} ${c.last_name}`.toLowerCase().includes(search.toLowerCase()))
    : clients;

  const addClient = async () => {
    if (!newFirst.trim()) return;
    if (getCurrentSubscriptionPlan(getTrainerId()) === 'free' && availableCount >= FREE_ACTIVE_CLIENT_LIMIT) {
      setShowAdd(false);
      setShowClientLimit(true);
      return;
    }
    setAdding(true);
    try {
      const trainerId = getTrainerId();
      await createClientWithTransport({first_name:newFirst,last_name:newLast,goal:newGoal,weight:newWeight?parseFloat(newWeight):null,limitations:newLimitations}, {
        trainerId,authorize:async()=>{await ensureTrainerProfile();if(getTrainerId()!==trainerId)throw Error('Сессия тренера изменилась. Повторите создание.');},
        async insert(row){const {error}=await supabase.from('clients').insert(row);if(error)throw error;},
      });

      setNewFirst(''); setNewLast(''); setNewGoal(''); setNewWeight(''); setNewLimitations('');
      setShowAdd(false);
      reload();
    } catch (err) {
      console.error('Add client error:', err);
      const message = err instanceof Error ? err.message : 'Проверьте подключение и ограничения базы.';
      alert(`Не удалось создать клиента. ${message}`);
    } finally {
      setAdding(false);
    }
  };

  const deleteClient = async (id: string) => {
    try { await archiveAccessibleClient(id); } catch { setShowClientLimit(true); return; }
    await reload();
    await queryClient.invalidateQueries({
      queryKey: clientDetailQueryKey(getTrainerId(), id),
      exact: true,
    });
  };

  return (
    <div className="pb-20 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center gap-3">
          <h1 className="text-lg font-bold text-gray-900 flex-1">Клиенты</h1>
          <button onClick={openAddClient} className="btn-primary gap-1.5 text-sm px-3.5 py-2">
            <UserPlus className="w-4 h-4" />Добавить
          </button>
        </div>
        <div className="px-4 pb-3">
          <div className="relative cf-motion-search">
            <Search className="cf-motion-search-icon w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Поиск клиентов..." className="input-field pl-9" />
          </div>
        </div>
      </div>

      <div className="cf-client-list px-4 pt-4 space-y-2">
        {clientError ? <p role="alert" className="card p-3 text-xs text-gray-500">Не удалось проверить доступ к клиентам. Проверьте подключение. Данные сохранены. <button type="button" className="font-semibold text-primary-700" onClick={() => { void reload(); }}>Повторить</button></p> : loading ? (
          <div className="space-y-2">{[1,2,3,4].map(i => <div key={i} className="card p-3.5 animate-pulse h-16" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12">
            <UserPlus className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-400">{search ? 'Ничего не найдено' : 'Клиентов пока нет'}</p>
            {!search && <button onClick={openAddClient} className="btn-primary mt-3 gap-1.5 text-sm px-4 py-2"><Plus className="w-4 h-4" />Добавить клиента</button>}
          </div>
        ) : (
          filtered.map(c => (
            <SwipeActionSurface requestOnly key={c.id} disabled={c.access_locked} onDelete={c.access_locked ? undefined : () => setDeleteClientId(c.id)}
              holdProps={bindClientActions({
                actions: c.access_locked ? [] : [{ id: 'delete', label: 'Удалить', icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => setDeleteClientId(c.id) }],
              })}>
            <button
                type="button"
                data-hold-source
                disabled={c.access_locked}
                aria-label={c.access_locked ? `${c.first_name} ${c.last_name}: недоступен в Free` : undefined}
                onClick={() => onNavigate('client', { clientId: c.id })}
                className="card pressable-none flex w-full items-center gap-2 bg-white p-3.5 text-left transition-colors hover:border-gray-200"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className={`w-10 h-10 rounded-full ${pro && clientColorValue(c.color_label) ? '' : 'bg-gradient-to-br from-primary-400 to-primary-600'} flex items-center justify-center text-white text-sm font-semibold shrink-0`}
                    style={pro && clientColorValue(c.color_label) ? { backgroundColor: clientColorValue(c.color_label)! } : undefined}>
                    {c.first_name[0]}{c.last_name[0]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p data-no-translate className="text-sm font-semibold text-gray-900 truncate">{c.first_name} {c.last_name}</p>
                    <div className="flex min-w-0 items-center gap-1.5 text-xs text-gray-400">
                      <span data-no-translate={Boolean(c.goal) || undefined} className="truncate">{c.access_locked ? 'Данные сохранены · доступно в Pro' : c.goal || 'Цель не указана'}</span>
                      {c.weight != null && <><span>&middot;</span><span className="flex items-center gap-0.5"><Weight className="w-3 h-3" />{c.weight}кг</span></>}
                      {c.limitations && <><span>&middot;</span><span data-no-translate className="truncate text-amber-600">{c.limitations}</span></>}
                    </div>
                  </div>
                  {c.access_locked ? <LockKeyhole className="w-4 h-4 text-gray-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />}
                </div>
              </button>
            </SwipeActionSurface>
          ))
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end">
          <div className="bg-white w-full rounded-t-2xl overflow-hidden">
            <div className="p-4 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900">Новый клиент</h2>
                <button onClick={() => setShowAdd(false)} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-gray-400 uppercase tracking-wider">Имя</label>
                  <input type="text" value={newFirst} onChange={e => setNewFirst(e.target.value)} placeholder="Имя" className="input-field mt-0.5" autoFocus />
                </div>
                <div>
                  <label className="text-[10px] text-gray-400 uppercase tracking-wider">Фамилия</label>
                  <input type="text" value={newLast} onChange={e => setNewLast(e.target.value)} placeholder="Фамилия" className="input-field mt-0.5" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-gray-400 uppercase tracking-wider">Вес (кг)</label>
                  <input type="number" value={newWeight} onChange={e => setNewWeight(e.target.value)} placeholder="70" className="input-field mt-0.5" step="0.1" />
                </div>
                <div>
                  <label className="text-[10px] text-gray-400 uppercase tracking-wider">Цель</label>
                  <input type="text" value={newGoal} onChange={e => setNewGoal(e.target.value)} placeholder="Набор массы" className="input-field mt-0.5" />
                </div>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Ограничения по здоровью</label>
                <input type="text" value={newLimitations} onChange={e => setNewLimitations(e.target.value)} placeholder="Травмы, ограничения движений" className="input-field mt-0.5" />
              </div>
              <button onClick={addClient} disabled={!newFirst.trim() || adding} className="btn-primary w-full py-3 mt-2">
                {adding ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" /> : 'Добавить клиента'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteClientId && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            <h3 className="text-base font-bold text-gray-900 mb-2">Удалить клиента?</h3>
            <p className="text-sm text-gray-500 mb-4">Клиент будет скрыт из списка. Это действие лучше подтверждать отдельно, чтобы не удалить его случайно.</p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteClientId(null)} className="btn-secondary flex-1">Отмена</button>
              <button
                onClick={async () => {
                  await deleteClient(deleteClientId);
                  setDeleteClientId(null);
                }}
                className="bg-red-500 text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-red-600 flex-1"
              >
                Удалить клиента
              </button>
            </div>
          </div>
        </div>
      )}

      <HoldActionMenu menu={clientMenu} onClose={closeClientMenu} onChoose={chooseClientAction} />

      {showClientLimit && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
              <UserPlus className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-gray-900">Достигнут лимит Free</h3>
            <p className="mt-2 text-sm leading-relaxed text-gray-500">
              На тарифе Free можно вести до {FREE_ACTIVE_CLIENT_LIMIT} активных клиентов. В Pro количество клиентов не ограничено.
            </p>
            <button
              type="button"
              onClick={() => {
                setShowClientLimit(false);
                onNavigate('subscription', { returnTo: 'clients' });
              }}
              className="btn-primary mt-5 w-full py-3"
            >
              Посмотреть Pro
            </button>
            <button type="button" onClick={() => { setShowClientLimit(false); onNavigate('referrals', { returnTo: 'clients' }); }} className="btn-secondary mt-2 w-full py-3 text-sm">Приглашай коллег — получай Pro</button>
            <button type="button" onClick={() => setShowClientLimit(false)} className="btn-secondary mt-2 w-full py-3">
              Пока остаться на Free
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
