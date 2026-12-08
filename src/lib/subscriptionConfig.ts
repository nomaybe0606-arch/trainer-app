import { serverHasPro } from './entitlementState.ts';
import policy from './subscription-policy.json' with { type: 'json' };

export type SubscriptionPlanId = 'free' | 'pro' | 'ai';
export type BillingPeriod = 'monthly' | 'semiannual';

export const FREE_ACTIVE_CLIENT_LIMIT = 3;

export const SUBSCRIPTION_PRICES = {
  pro: {
    monthly: policy.monthlyKopecks / 100,
    monthlyWelcome: policy.firstMonthlyKopecks / 100,
    semiannual: policy.semiannualKopecks / 100,
    semiannualWelcome: policy.semiannualKopecks / 100,
  },
} as const;

export const SUBSCRIPTION_PLANS = {
  free: {
    id: 'free',
    name: 'Бесплатно',
    features: [
      `До ${FREE_ACTIVE_CLIENT_LIMIT} клиентов`,
      'Стандартные функции',
      'История тренировок',
      'Проведение тренировок',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    features: [
      '∞ клиентов',
      'Эксклюзивные темы',
      'Цветовые метки клиентов',
      'Любимые упражнения ⭐',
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

// Display only. The server independently checks eligibility and snapshots prices.
export const getProPrice = (period: BillingPeriod, welcomeEligible = false) => {
  const prices = SUBSCRIPTION_PRICES.pro;
  const total = period === 'monthly'
    ? welcomeEligible ? prices.monthlyWelcome : prices.monthly
    : welcomeEligible ? prices.semiannualWelcome : prices.semiannual;
  return {
    amount: total,
    total,
    label: `${total.toLocaleString('ru-RU')} ₽`,
    periodLabel: period === 'monthly' ? '1 месяц' : '6 месяцев',
  };
};

// Access comes only from the authenticated server snapshot.
export const hasProAccess = serverHasPro;
export const getCurrentSubscriptionPlan = (userId: string | null | undefined): 'free' | 'pro' =>
  hasProAccess(userId) ? 'pro' : 'free';
export const hasProPersonalization = hasProAccess;
