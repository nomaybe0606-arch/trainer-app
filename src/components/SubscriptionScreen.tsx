import { ArrowLeft, Users } from 'lucide-react';
import type { Screen } from '../lib/types';
import { getTrainerId } from '../lib/supabase';
import { useEntitlement } from '../lib/entitlements';
import { useBillingPreview } from '../lib/billingPreview';
import ProPricingCards from './ProPricingCards';
import { getCurrentSubscriptionPlan, SUBSCRIPTION_PLANS } from '../lib/subscriptionConfig';
interface Props { returnTo?: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }
export default function SubscriptionScreen({ returnTo, onNavigate }: Props) {
  const currentPlan = getCurrentSubscriptionPlan(getTrainerId());
  const { entitlement, remainingDays } = useEntitlement();
  const billing = useBillingPreview();
  const ends = entitlement?.pro_access_ends_at;
  return <div className="min-h-screen bg-gray-50 pb-24">
    <header className="sticky top-0 z-30 border-b border-gray-100 bg-white/80 backdrop-blur-xl"><div className="flex items-center gap-3 px-4 py-4">
      <button onClick={() => onNavigate(returnTo ?? 'settings')} className="btn-ghost min-h-11 min-w-11 p-2" aria-label="Назад"><ArrowLeft className="h-5 w-5" /></button>
      <div><h1 className="text-lg font-bold text-gray-900">Подписка</h1><p className="text-xs text-gray-600">Возможности для вашей работы</p></div>
    </div></header>
    <main className="mx-auto max-w-xl space-y-4 px-4 pt-5">
      {currentPlan === 'pro' && <p role="status" className="card p-4 text-sm text-gray-600">{entitlement?.source === 'trial' && !billing.data?.paidActive ? `Trial Pro · осталось ${remainingDays} дн. · без банковской карты` : ends ? `Pro активен до ${new Date(ends).toLocaleDateString('ru-RU')}` : 'Pro активен'}</p>}
      <ProPricingCards quote={billing.data} loading={billing.isPending} renewing={billing.data?.paidActive} onChoose={period => onNavigate('subscription-checkout', { billingPeriod: period })} />
      {billing.isError && <div role="alert" className="card p-4 text-sm text-gray-600">Не удалось загрузить доступное предложение.<button className="btn-secondary mt-3 min-h-11 w-full" onClick={() => { void billing.refetch(); }}>Повторить</button></div>}
      <p className="text-center text-xs text-gray-600">Оплата пока не подключена. Денежные средства не списываются.</p>
      <section className="card p-5"><div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold text-gray-900"><Users className="h-5 w-5 text-gray-500" />Free · 0 ₽</h2>{currentPlan === 'free' && <span className="badge-green text-xs">Текущий</span>}</div>
        <ul className="mt-3 space-y-2 text-sm text-gray-600">{SUBSCRIPTION_PLANS.free.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
      </section>
      <button className="card min-h-12 w-full p-4 text-left text-sm text-primary-700" onClick={() => onNavigate('referrals', { returnTo: 'subscription' })}>Приглашай коллег — получай Pro</button>
    </main>
  </div>;
}
