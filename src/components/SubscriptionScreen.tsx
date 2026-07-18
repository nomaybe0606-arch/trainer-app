import { ArrowLeft, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import type { Screen } from '../lib/types';

interface Props { returnTo?: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function SubscriptionScreen({ returnTo, onNavigate }: Props) {
  const [billing, setBilling] = useState<'monthly' | 'yearly'>('monthly');
  const [expandedAI, setExpandedAI] = useState(false);
  const backScreen = returnTo ?? 'settings';

  const plans = [
    {
      name: 'Free',
      price: '0',
      period: '',
      current: true,
      features: ['До 3 клиентов', 'Базовые шаблоны', 'История тренировок'],
      color: 'gray',
    },
    {
      name: 'Pro',
      price: billing === 'monthly' ? '199' : '159',
      period: billing === 'monthly' ? '/мес' : '/мес',
      discount: billing === 'yearly' ? '-20%' : '',
      current: false,
      features: ['Безлимит клиентов', 'AI-помощник тренера', 'Аналитика прогресса'],
      aiDetails: ['Создает черновики тренировок', 'Предлагает прогрессию упражнений', 'Предлагает замены упражнений'],
      color: 'primary',
    },
  ];

  return (
    <div className="pb-20 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center gap-3">
          <button onClick={() => onNavigate(backScreen)} className="btn-ghost px-2 py-1.5"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="text-lg font-bold text-gray-900">Подписка</h1>
        </div>
      </div>

      <div className="px-4 pt-6 space-y-6">
        {/* Billing Toggle */}
        <div className="flex gap-2 bg-gray-100 rounded-lg p-1">
          <button
            onClick={() => setBilling('monthly')}
            className={`pressable flex-1 py-2.5 rounded-md font-medium text-sm transition-all ${
              billing === 'monthly'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Месячно
          </button>
          <button
            onClick={() => setBilling('yearly')}
            className={`pressable flex-1 py-2.5 rounded-md font-medium text-sm transition-all relative ${
              billing === 'yearly'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Ежегодно
            {billing === 'yearly' && <span className="absolute -top-2 right-2 text-[10px] bg-emerald-500 text-white px-1.5 py-0.5 rounded">-20%</span>}
          </button>
        </div>

        {/* Plans */}
        {plans.map((plan, i) => {
          const textMap: Record<string, string> = { gray: 'text-gray-900', primary: 'text-primary-900' };
          const borderMap: Record<string, string> = { gray: 'border-gray-200', primary: 'border-primary-200' };
          return (
            <div
              key={i}
              className={`card p-5 ${plan.current ? 'border-gray-200 bg-gray-50/50' : `border-2 ${borderMap[plan.color]}`}`}
            >
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className={`text-lg font-bold ${textMap[plan.color]}`}>{plan.name}</h3>
                  <div className="flex items-baseline gap-0.5 mt-1">
                    <span className="text-2xl font-bold text-gray-900">{plan.price}</span>
                    <span className="text-sm text-gray-400">{plan.period}</span>
                  </div>
                  {plan.discount && <span className="text-xs text-emerald-600 font-medium mt-1 block">{plan.discount}</span>}
                </div>
                {plan.current && <span className="badge-green text-[10px]">Текущий</span>}
              </div>

              <ul className="space-y-2 mb-4">
                {plan.features.map((f, fi) => (
                  <li key={fi} className="flex items-center gap-2 text-sm text-gray-600">
                    <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>

              {/* AI Helper Expandable Section */}
              {plan.aiDetails && (
                <div className="border-t border-gray-200 pt-3 mt-3">
                  <button
                    onClick={() => setExpandedAI(!expandedAI)}
                    className="w-full flex items-center gap-2 text-sm font-medium text-gray-900 hover:text-primary-600 transition-colors"
                  >
                    {expandedAI ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                    Подробнее об AI-помощнике
                  </button>
                  {expandedAI && (
                    <ul className="mt-2 space-y-2 ml-6">
                      {plan.aiDetails.map((detail, di) => (
                        <li key={di} className="flex items-start gap-2 text-xs text-gray-600">
                          <Check className="w-3 h-3 text-primary-600 mt-0.5 shrink-0" />
                          <span>{detail}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {!plan.current && (
                <button className={`pressable-none btn-${plan.color === 'primary' ? 'primary' : 'secondary'} w-full mt-4 py-2.5`}>
                  Upgrade
                </button>
              )}
            </div>
          );
        })}

        <div className="pt-4 text-center">
          <p className="text-xs text-gray-400">Отмена подписки в любое время</p>
          <p className="text-[10px] text-gray-300 mt-1">Все цены указаны в рублях</p>
        </div>
      </div>
    </div>
  );
}
