import { ArrowLeft, Check, LockKeyhole, Sparkles, Users, Zap } from 'lucide-react';
import type { Screen } from '../lib/types';
import { getTrainerId } from '../lib/supabase';
import { useEntitlement } from '../lib/entitlements';
import {
  getCurrentSubscriptionPlan,
  SUBSCRIPTION_PLANS,
} from '../lib/subscriptionConfig';

interface Props { returnTo?: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function SubscriptionScreen({ returnTo, onNavigate }: Props) {
  const backScreen = returnTo ?? 'settings';
  const currentPlan = getCurrentSubscriptionPlan(getTrainerId());
  const { entitlement, remainingDays } = useEntitlement();

  return (
    <div className="pb-24 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center gap-3">
          <button onClick={() => onNavigate(backScreen)} className="btn-ghost px-2 py-1.5" aria-label="Назад">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-gray-900">Тарифы</h1>
            <p className="text-xs text-gray-400">Выберите возможности для вашей работы</p>
          </div>
        </div>
      </div>

      <div className="px-4 pt-5 space-y-4">
        {entitlement?.source === 'trial' && <p role="status" className="card p-3 text-sm text-gray-600">Pro Trial · осталось {remainingDays} дн. · без банковской карты</p>}
        {currentPlan === 'free' && <button className="card p-4 w-full text-left text-sm text-primary-700" onClick={() => onNavigate('referrals', { returnTo: 'subscription' })}>Пригласи тренера и получи 10 дней Pro бесплатно</button>}
        {entitlement?.source === 'referral' && <p role="status" className="card p-3 text-sm text-gray-600">Бонусный Pro · осталось {entitlement.referral_remaining_days} дн.</p>}
        <PlanCard
          icon={<Users className="h-5 w-5" />}
          name={SUBSCRIPTION_PLANS.free.name}
          price="До 3 клиентов"
          features={[...SUBSCRIPTION_PLANS.free.features]}
          current={currentPlan === 'free'}
        />

        <PlanCard
          highlighted
          icon={<Zap className="h-5 w-5" />}
          name={SUBSCRIPTION_PLANS.pro.name}
          price={currentPlan === 'pro' ? 'Ваш тариф' : 'Pro за приглашения'}
          actionLabel={currentPlan === 'free' ? 'Оплата пока не подключена' : undefined}
          disabled={currentPlan === 'free'}
          features={[...SUBSCRIPTION_PLANS.pro.features]}
          current={currentPlan === 'pro'}
        />

        <PlanCard
          icon={<Sparkles className="h-5 w-5" />}
          name={SUBSCRIPTION_PLANS.ai.name}
          price="В разработке"
          caption="Будущий тариф — пока недоступен"
          badge="Скоро"
          features={[...SUBSCRIPTION_PLANS.ai.features]}
          actionLabel="В разработке"
          disabled
        />

        <div className="rounded-xl border border-gray-100 bg-white p-4 text-center">
          <LockKeyhole className="mx-auto h-4 w-4 text-gray-300" />
          <p className="mt-2 text-xs text-gray-400">Оплата пока не подключена. В Free доступны стандартные функции и до 3 клиентов.</p>
        </div>
      </div>
    </div>
  );
}

function PlanCard({
  icon,
  name,
  price,
  caption,
  badge,
  features,
  current = false,
  highlighted = false,
  actionLabel,
  disabled = false,
  onAction,
}: {
  icon: React.ReactNode;
  name: string;
  price: string;
  caption?: string;
  badge?: string;
  features: string[];
  current?: boolean;
  highlighted?: boolean;
  actionLabel?: string;
  disabled?: boolean;
  onAction?: () => void;
}) {
  return (
    <section className={`card overflow-hidden p-5 ${highlighted ? 'border-2 border-primary-200' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${highlighted ? 'bg-primary-50 text-primary-600' : 'bg-gray-100 text-gray-500'}`}>
            {icon}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-gray-900">{name}</h2>
              {badge && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-600">{badge}</span>}
            </div>
            <p className="text-base font-semibold text-gray-800">{price}</p>
            {caption && <p className="mt-0.5 text-[11px] text-gray-400">{caption}</p>}
          </div>
        </div>
        {current && <span className="badge-green shrink-0 text-[10px]">Текущий</span>}
      </div>

      <ul className="mt-4 space-y-2.5">
        {features.map(feature => (
          <li key={feature} className="flex items-start gap-2 text-sm text-gray-600">
            <Check className={`mt-0.5 h-4 w-4 shrink-0 ${highlighted ? 'text-primary-500' : 'text-emerald-500'}`} />
            <span>{feature}</span>
          </li>
        ))}
      </ul>

      {actionLabel && (
        <button
          type="button"
          onClick={onAction}
          disabled={disabled}
          className={`mt-5 w-full py-3 ${highlighted ? 'btn-primary' : 'btn-secondary'} disabled:cursor-not-allowed disabled:opacity-50`}
        >
          {actionLabel}
        </button>
      )}
    </section>
  );
}
