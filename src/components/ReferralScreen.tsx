import { ArrowLeft, Copy, Share2, Users } from 'lucide-react';
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import type { Screen } from '../lib/types';
import { getTrainerId } from '../lib/supabase';
import { loadReferrals } from '../lib/referrals';
import { referralPublicUrl } from '../lib/referralLinks';
export default function ReferralScreen({ onNavigate, returnTo = 'settings' }: { onNavigate: (screen: Screen) => void; returnTo?: Screen }) {
  const [message, setMessage] = useState('');
  const query = useInfiniteQuery({ queryKey: ['referrals', getTrainerId()],
    queryFn: ({ pageParam }) => loadReferrals(pageParam), initialPageParam: null as string | null,
    getNextPageParam: page => page.next_cursor ?? undefined, staleTime: 10_000,
    refetchOnWindowFocus: true, refetchInterval: 30_000, retry: 1 });
  const data = query.data?.pages[0];
  const link = data ? referralPublicUrl(data.code, import.meta.env.VITE_PUBLIC_APP_URL || import.meta.env.VITE_WEB_APP_URL,
    window.location.origin, Capacitor.isNativePlatform()) : null;
  const share = async () => {
    if (!link) return;
    try {
      if (navigator.share) await navigator.share({ title: 'CoachMode', text: 'Приглашаю работать в CoachMode', url: link });
      else { await navigator.clipboard.writeText(link); setMessage('Ссылка скопирована'); }
    } catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage('Не удалось поделиться. Скопируйте ссылку или код.'); }
  };
  return <div className="pb-24 min-h-screen bg-gray-50">
    <header className="sticky top-0 z-30 border-b border-gray-100 bg-white px-4 py-4 flex items-center gap-3">
      <button className="btn-ghost p-2" aria-label="Назад" onClick={() => onNavigate(returnTo)}><ArrowLeft className="w-5 h-5" /></button>
      <h1 className="text-lg font-bold text-gray-900">Пригласить тренера</h1>
    </header>
    <main className="p-4 space-y-4">
      <section className="card p-4 space-y-2"><Users className="w-5 h-5 text-primary-600" />
        <h2 className="text-lg font-semibold text-gray-900">Приглашай коллег — получай Pro</h2>
        <p className="text-sm text-gray-600">Получи 10 дополнительных дней Pro за каждого тренера, который оплатит подписку по твоему приглашению.</p>
        <p className="text-xs leading-relaxed text-gray-600">Приглашённый получает 14 дней Trial Pro. Награда начисляется после его первой успешной оплаты месяца или полугода — один раз за тренера. Дни добавляются к текущему доступу; на Free активируется 10 дней Pro.</p>
      </section>
      {query.isPending && <p role="status" className="text-sm text-gray-600">Загружаем приглашения…</p>}
      {query.isError && <section className="card p-4"><p role="alert" className="text-sm text-gray-600">Реферальная система сейчас недоступна. Проверьте подключение или попробуйте позже.</p><button className="btn-secondary mt-3" onClick={() => { void query.refetch(); }}>Повторить</button></section>}
      {data && <>
        <section className="card p-4 space-y-3">
          <p className="text-xs text-gray-600">Ваш постоянный код: <strong className="select-all text-gray-900">{data.code}</strong></p>
          {link ? <p className="break-all select-all text-sm text-gray-800">{link}</p> : <p className="text-xs text-gray-600">Публичный адрес ещё не настроен. Приглашённый может ввести ваш код при регистрации.</p>}
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary text-xs inline-flex items-center gap-2" disabled={!link} onClick={() => {
              if (!navigator.clipboard) { setMessage('Выделите ссылку и скопируйте вручную.'); return; }
              if (link) void navigator.clipboard.writeText(link).then(() => setMessage('Ссылка скопирована'), () => setMessage('Не удалось скопировать. Выделите ссылку вручную.'));
            }}><Copy className="w-4 h-4" />Скопировать ссылку</button>
            <button className="btn-secondary text-xs inline-flex min-h-11 items-center gap-2" onClick={() => {
              if (!navigator.clipboard) { setMessage('Выделите код и скопируйте вручную.'); return; }
              void navigator.clipboard.writeText(data.code).then(() => setMessage('Код скопирован'), () => setMessage('Не удалось скопировать код.'));
            }}><Copy className="h-4 w-4" />Скопировать код</button>
            <button className="btn-secondary text-xs inline-flex items-center gap-2" disabled={!link} onClick={() => { void share(); }}><Share2 className="w-4 h-4" />Поделиться</button>
          </div><p role="status" className="text-xs text-gray-600">{message}</p>
        </section>
        <dl className="card p-4 space-y-2 text-sm">
          {[['Зарегистрировались', data.invited], ['Наград начислено', data.qualified], ['Заработано дней Pro', data.earned_days], ['Осталось бонусных дней', data.remaining_days]].map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-gray-600">{label}</dt><dd className="shrink-0 text-right font-semibold tabular-nums text-gray-900">{value}</dd></div>)}
        </dl>
        <p className="text-xs text-gray-600">Показаны только статусы приглашений. Имена, контакты и данные клиентов не раскрываются.</p>
        {data.invited === '0' && <p className="text-sm text-gray-600">Пока нет приглашённых тренеров.</p>}
        {query.data?.pages.flatMap(page => page.items).map((item, index) => <article key={item.id} className="card p-4 space-y-2">
          <div className="flex flex-wrap justify-between gap-2 text-sm"><h3 className="font-medium text-gray-900">Приглашённый тренер · {index + 1}</h3><span className="text-xs text-gray-600">{item.reversed ? 'Возврат — награда пересмотрена' : item.rewarded ? 'Награда получена' : 'Ожидается первая оплата'}</span></div>
          <p className="text-xs text-gray-600">Зарегистрировался · {new Date(item.registered_at).toLocaleDateString('ru-RU')}</p>
        </article>)}
        {query.hasNextPage && <button className="btn-secondary w-full" disabled={query.isFetchingNextPage} onClick={() => { void query.fetchNextPage(); }}>Показать ещё</button>}
      </>}
    </main>
  </div>;
}
