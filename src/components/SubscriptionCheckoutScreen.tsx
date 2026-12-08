import { ArrowLeft, Check, ShieldCheck, Zap } from 'lucide-react';
import type { Screen } from '../lib/types';
import { getProPrice, SUBSCRIPTION_PLANS, type BillingPeriod } from '../lib/subscriptionConfig';
import { useBillingPreview } from '../lib/billingPreview';

interface Props {
  billingPeriod?: BillingPeriod;
  onNavigate: (screen: Screen, data?: Record<string, string>) => void;
}

export default function SubscriptionCheckoutScreen({ billingPeriod = 'monthly', onNavigate }: Props) {
  const { data: billing } = useBillingPreview();
  const price = getProPrice(billingPeriod, billing?.welcomeEligible === true);
  const offer = billing?.offers[billingPeriod];
  const totalLabel = offer ? `${(offer.amount_kopecks / 100).toLocaleString('ru-RU')} ₽` : null;

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <header className="sticky top-0 z-30 border-b border-gray-100 bg-white/80 backdrop-blur-xl">
        <div className="flex items-center gap-3 px-4 py-4">
          <button
            type="button"
            onClick={() => onNavigate('subscription')}
            className="btn-ghost px-2 py-1.5"
            aria-label="Назад к тарифам"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-gray-900">Подтверждение подписки</h1>
            <p className="text-xs text-gray-600">Проверьте выбранные условия</p>
          </div>
        </div>
      </header>

      <main className="space-y-4 px-4 pt-5">
        <section className="card overflow-hidden border-2 border-primary-200">
          <div className="bg-gradient-to-br from-primary-600 to-primary-700 p-5 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-primary-100">Выбранный тариф</p>
                <h2 className="text-xl font-bold">CoachMode Pro</h2>
              </div>
            </div>
          </div>

          <div className="p-5">
            <dl className="space-y-3 border-b border-gray-100 pb-4">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-sm text-gray-600">Период подписки</dt>
                <dd className="text-sm font-semibold text-gray-900">{price.periodLabel}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-sm text-gray-600">К оплате</dt>
                <dd className="text-lg font-bold text-gray-900">{totalLabel ?? 'Проверяем предложение…'}</dd>
              </div>
            </dl>

            <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-gray-600">Возможности Pro</h3>
            <ul className="mt-3 space-y-2.5">
              {SUBSCRIPTION_PLANS.pro.features.map(feature => (
                <li key={feature} className="flex items-start gap-2 text-sm text-gray-600">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="flex items-start gap-3 rounded-xl border border-gray-100 bg-white p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-gray-400" />
          <p className="text-xs leading-relaxed text-gray-600">
            Оплата пока не подключена. Денежные средства не списываются. {billingPeriod === 'semiannual' ? '597 ₽ за каждые 6 месяцев, без дополнительной скидки первой покупки.' : billing?.welcomeEligible ? 'За первый месяц — 139 ₽, следующие покупки — 199 ₽.' : 'За каждый месяц — 199 ₽.'} Автоматических списаний сейчас нет.
          </p>
        </div>

        <button type="button" disabled className="btn-primary w-full gap-2 py-3.5 disabled:opacity-50">
          Оплата пока не подключена
        </button>
        <button type="button" onClick={() => onNavigate('subscription')} className="btn-secondary w-full py-3">
          Вернуться к тарифам
        </button>
      </main>
    </div>
  );
}
