import { Check } from 'lucide-react';
import { useState } from 'react';
import type { BillingQuote } from '../lib/billingPreview';
import { getProPrice, SUBSCRIPTION_PLANS, SUBSCRIPTION_PRICES, type BillingPeriod } from '../lib/subscriptionConfig';

const rubles = (kopecks: number) => `${(kopecks / 100).toLocaleString('ru-RU')} ₽`;
export default function ProPricingCards({ quote, welcomeEligible = null, onChoose, renewing = false, loading = false }: {
  quote?: BillingQuote; welcomeEligible?: boolean | null; onChoose?: (period: BillingPeriod) => void; renewing?: boolean; loading?: boolean;
}) {
  const [period, setPeriod] = useState<BillingPeriod>('semiannual');
  const eligible = quote?.welcomeEligible ?? welcomeEligible === true;
  const offer = quote?.offers[period];
  const total = offer?.amount_kopecks ?? getProPrice(period, eligible).total * 100;
  const baseline = offer?.baseline_kopecks ?? SUBSCRIPTION_PRICES.pro.monthly * 100 * (period === 'monthly' ? 1 : 6);
  const savings = offer?.savings_kopecks ?? baseline - total;
  const months = offer?.months ?? (period === 'monthly' ? 1 : 6);
  const discount = quote?.offers.monthly.discount_percent ?? (eligible ? 30 : 0);
  const standardMonth = rubles(quote?.offers.monthly.baseline_kopecks ?? SUBSCRIPTION_PRICES.pro.monthly * 100);
  return <section className="space-y-4" data-pro-pricing>
    <div className="flex gap-1 rounded-xl bg-gray-100 p-1" role="group" aria-label="Период подписки">
      {(['monthly', 'semiannual'] as const).map(value => <button key={value} type="button" onClick={() => setPeriod(value)} aria-pressed={period === value}
        className={`pressable flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg px-2 py-3 text-sm font-medium transition-colors ${period === value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
        {value === 'monthly' ? '1 месяц' : '6 месяцев'}
        {(value === 'semiannual' || discount > 0) && <span className="rounded-md bg-primary-50 px-1.5 py-0.5 text-xs font-semibold text-primary-700">−{value === 'semiannual' ? quote?.offers.semiannual.discount_percent ?? 50 : discount}%</span>}
      </button>)}
    </div>
    <div className={`card p-5 sm:p-6 ${period === 'semiannual' ? 'border-primary-200' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-gray-900">CoachMode Pro</h2>
        {period === 'semiannual' && <span className="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-medium text-primary-700">Максимальная выгода</span>}</div>
      <div key={`${period}-${total}`} className="subscription-price-in mt-5" aria-live="polite" aria-atomic="true">
        {savings > 0 && <del className="block text-sm text-gray-500">{rubles(baseline)}</del>}
        <p className="text-5xl font-bold leading-tight tracking-tight text-gray-900 sm:text-6xl">{rubles(total)}</p>
        <p className="mt-2 text-sm text-gray-600">{period === 'semiannual'
          ? `За 6 месяцев · ${(total / 100 / months).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽/мес.`
          : eligible ? `За первый месяц, далее ${standardMonth}/мес.` : 'За месяц'}</p>
        {savings > 0 && <p className="mt-1 text-sm font-medium text-primary-700">Экономия {rubles(savings)}</p>}
      </div>
      <ul className="my-5 space-y-3">{SUBSCRIPTION_PLANS.pro.features.map(feature => <li key={feature} className="flex items-start gap-2 text-sm text-gray-600"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" /><span>{feature}</span></li>)}</ul>
      {onChoose ? <button type="button" className="btn-primary min-h-12 w-full py-3" disabled={loading || !quote} onClick={() => onChoose(period)}>{loading ? 'Проверяем предложение…' : renewing ? 'Продлить Pro' : 'Подключить Pro'}</button>
        : <a className="btn-primary flex min-h-12 w-full items-center justify-center py-3" href="/app">Войти в CoachMode</a>}
      <p className="mt-3 text-xs leading-relaxed text-gray-600">{period === 'semiannual' ? `${rubles(total)} за каждые 6 месяцев. Скидка первой покупки дополнительно не применяется.`
        : eligible ? `${rubles(total)} только за первую платную подписку при выборе месяца. Следующие покупки — ${standardMonth}.` : `${standardMonth} за каждый месяц доступа.`} Автоматических списаний сейчас нет.</p>
    </div>
  </section>;
}
