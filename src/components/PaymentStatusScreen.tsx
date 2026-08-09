import { ArrowLeft, CheckCircle2, Clock3, XCircle } from 'lucide-react';
import type { Screen } from '../lib/types';

type PaymentState = 'placeholder' | 'success' | 'failed';

interface Props {
  state: PaymentState;
  onNavigate: (screen: Screen, data?: Record<string, string>) => void;
}

const CONTENT = {
  placeholder: {
    icon: Clock3,
    iconClass: 'bg-primary-50 text-primary-600',
    title: 'Платёжная система будет подключена позже',
    description: 'Сейчас это тестовый этап оформления. Платёж не создан, деньги не списаны, тариф не изменён.',
  },
  success: {
    icon: CheckCircle2,
    iconClass: 'bg-emerald-50 text-emerald-600',
    title: 'Оплата успешно завершена',
    description: 'После подключения оплаты здесь будет показано подтверждение от сервера. Статус подписки будет обновляться только после проверки платежа.',
  },
  failed: {
    icon: XCircle,
    iconClass: 'bg-red-50 text-red-500',
    title: 'Оплата не завершена',
    description: 'Платёж был отменён или не прошёл. Тариф и данные аккаунта не изменены.',
  },
} as const;

export default function PaymentStatusScreen({ state, onNavigate }: Props) {
  const content = CONTENT[state];
  const Icon = content.icon;

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <header className="border-b border-gray-100 bg-white/80 backdrop-blur-xl">
        <div className="flex items-center gap-3 px-4 py-4">
          <button type="button" onClick={() => onNavigate('subscription')} className="btn-ghost px-2 py-1.5" aria-label="Назад к тарифам">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-lg font-bold text-gray-900">Оформление подписки</h1>
        </div>
      </header>

      <main className="flex flex-1 items-center px-4 py-10">
        <section className="card w-full p-6 text-center">
          <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${content.iconClass}`}>
            <Icon className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-gray-900">{content.title}</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-gray-500">{content.description}</p>

          <button type="button" onClick={() => onNavigate('dashboard')} className="btn-primary mt-6 w-full py-3">
            Вернуться в CoachFlow
          </button>
          {state === 'failed' && (
            <button type="button" onClick={() => onNavigate('subscription')} className="btn-secondary mt-2 w-full py-3">
              Вернуться к тарифам
            </button>
          )}
        </section>
      </main>
    </div>
  );
}
