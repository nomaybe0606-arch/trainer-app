export type SubscriptionPlanId = 'free' | 'pro' | 'ai';
export type BillingPeriod = 'monthly' | 'yearly';

export const FREE_ACTIVE_CLIENT_LIMIT = 3;

export const SUBSCRIPTION_PRICES = {
  pro: {
    monthly: 199,
    yearlyMonthlyEquivalent: 159,
  },
} as const;

export const SUBSCRIPTION_PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    features: [
      `До ${FREE_ACTIVE_CLIENT_LIMIT} активных клиентов`,
      'Основной функционал приложения',
      'Конструктор тренировок',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    features: [
      'Без ограничений по количеству клиентов',
      'Весь функционал конструктора',
      'История и аналитика прогресса',
    ],
  },
  ai: {
    id: 'ai',
    name: 'AI',
    features: [
      'Все возможности Pro',
      'AI-помощник тренера',
      'AI-подсказки и анализ тренировок',
    ],
  },
} as const;

export const getProPrice = (period: BillingPeriod) => {
  if (period === 'monthly') {
    return {
      amount: SUBSCRIPTION_PRICES.pro.monthly,
      total: SUBSCRIPTION_PRICES.pro.monthly,
      label: `${SUBSCRIPTION_PRICES.pro.monthly} ₽/мес`,
      periodLabel: '1 месяц',
    };
  }

  const monthly = SUBSCRIPTION_PRICES.pro.yearlyMonthlyEquivalent;
  const total = monthly * 12;
  return {
    amount: monthly,
    total,
    label: `${total.toLocaleString('ru-RU')} ₽/год`,
    periodLabel: '1 год',
  };
};

export const getCurrentSubscriptionPlan = (): 'free' | 'pro' =>
  localStorage.getItem('subscriptionPlan') === 'pro' ? 'pro' : 'free';
