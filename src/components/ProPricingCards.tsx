import { getProPrice, SUBSCRIPTION_PRICES, type BillingPeriod } from '../lib/subscriptionConfig';

// null means the server has not determined eligibility. Never infer it from Trial.
export default function ProPricingCards({ welcomeEligible = null }: { welcomeEligible?: boolean | null }) {
  const showWelcome = welcomeEligible !== false;
  return (
    <div className="space-y-3" data-pro-pricing>
      {(['monthly', 'semiannual'] as const).map((period: BillingPeriod) => {
        const price = getProPrice(period, showWelcome);
        const baseline = SUBSCRIPTION_PRICES.pro.monthly * (period === 'monthly' ? 1 : 6);
        return (
          <section key={period} className="card p-5 space-y-2">
            <h2 className="text-base font-bold text-gray-900">Pro — {price.periodLabel}</h2>
            {showWelcome && <p className="text-xs text-gray-600">{welcomeEligible === null ? 'При первой успешной покупке' : 'Приветственное предложение'}</p>}
            <div className="flex items-baseline flex-wrap gap-2">
              {(showWelcome || period === 'semiannual') && <del className="text-sm text-gray-500">{baseline.toLocaleString('ru-RU')} ₽</del>}
              <span className="text-2xl font-bold text-gray-900">{price.label}</span>
              {(showWelcome || period === 'semiannual') && <span className="text-xs font-medium text-primary-600">{period === 'monthly' ? 'Скидка 30%' : `Экономия ${showWelcome ? '50' : '20'}%`}</span>}
            </div>
            <p className="text-xs leading-relaxed text-gray-600">
              {showWelcome ? period === 'monthly' ? 'Далее — 199 ₽ в месяц.' : 'Далее — 955 ₽ за шесть месяцев.'
                : period === 'semiannual' ? '159,17 ₽ в месяц при оплате за шесть месяцев.' : 'За один месяц доступа.'}
              {period === 'semiannual' && ' Экономия относительно шести ежемесячных платежей.'}
            </p>
          </section>
        );
      })}
      <p className="text-xs leading-relaxed text-gray-600">{showWelcome ? 'Приветственное предложение — один раз для любого платного тарифа. Пробный Pro — 14 дней без карты. Скидки не суммируются.' : 'Скидки не суммируются. После окончания подписки действует Free, ваши данные сохраняются.'}</p>
    </div>
  );
}
