import { ArrowLeft, Bug, ChevronDown, Lightbulb, Paperclip, Send, X } from 'lucide-react';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Screen } from '../lib/types';
import { feedbackQueryKey, submitFeedback, type FeedbackType } from '../lib/feedbackService';
import { getTrainerId } from '../lib/supabase';
import { useVisualViewportStyle } from '../lib/useVisualViewportStyle';

interface Props {
  returnTo?: Screen;
  sourceScreen?: string;
  onNavigate: (screen: Screen, data?: Record<string, string>) => void;
}

const FAQ_ITEMS = [
  { question: 'Как добавить клиента?', answer: 'Откройте вкладку «Клиенты» и нажмите «Добавить». Заполните имя и при необходимости цель, вес и ограничения.' },
  { question: 'Как создать тренировку?', answer: 'Откройте «Конструктор», выберите клиента, добавьте упражнения и сохраните тренировку или шаблон.' },
  { question: 'Как использовать шаблоны?', answer: 'В конструкторе нажмите «Шаблон» и выберите готовый, свой или клиентский шаблон. Текущий список упражнений будет заменён.' },
  { question: 'Где посмотреть предыдущие тренировки клиента?', answer: 'Откройте профиль клиента и раздел завершённых тренировок. Последние тренировки также доступны для быстрого просмотра в пустой тренировке и конструкторе.' },
  { question: 'Как посмотреть прошлые показатели упражнения?', answer: 'При добавлении упражнения в тренировку приложение показывает последние найденные вес и повторения этого клиента.' },
  { question: 'Как изменить или удалить тренировку?', answer: 'Используйте действия на карточке тренировки. Редактирование открывает конструктор, а удаление требует отдельного подтверждения.' },
  { question: 'Что происходит после достижения лимита клиентов на Free?', answer: 'На Free доступно до трёх активных клиентов. При добавлении четвёртого приложение предложит перейти на Pro.' },
  { question: 'Как перейти на Pro?', answer: 'Откройте «Настройки» → «Подписка», выберите Pro и подтвердите условия. Реальная оплата будет подключена позже.' },
] as const;

export default function HelpScreen({ returnTo, sourceScreen, onNavigate }: Props) {
  const queryClient = useQueryClient();
  const [expandedQuestion, setExpandedQuestion] = useState<string | null>(null);
  const [feedbackType, setFeedbackType] = useState<FeedbackType | null>(null);
  const [message, setMessage] = useState('');
  const [additionalContext, setAdditionalContext] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const visualViewportStyle = useVisualViewportStyle();

  const closeForm = () => {
    if (submitting) return;
    setFeedbackType(null);
    setMessage('');
    setAdditionalContext('');
    setSubmitError('');
  };

  const sendFeedback = async () => {
    if (!feedbackType || !message.trim()) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      await submitFeedback({
        type: feedbackType,
        message,
        additionalContext: feedbackType === 'idea' ? additionalContext : undefined,
        sourceScreen: sourceScreen ?? returnTo ?? 'help',
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: feedbackQueryKey(getTrainerId(), 'new-count'),
          exact: true,
        }),
        queryClient.invalidateQueries({
          queryKey: feedbackQueryKey(getTrainerId(), 'all'),
          exact: true,
        }),
      ]);
      closeForm();
      setFeedbackType(null);
      setMessage('');
      setAdditionalContext('');
      setSuccessMessage('Спасибо! Сообщение отправлено.');
      window.setTimeout(() => setSuccessMessage(''), 3500);
    } catch (error) {
      console.error('Submit feedback error:', error);
      setSubmitError('Не удалось отправить сообщение. Проверьте подключение и попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <header className="sticky top-0 z-30 border-b border-gray-100 bg-white/80 backdrop-blur-xl">
        <div className="flex items-center gap-3 px-4 py-4">
          <button type="button" onClick={() => onNavigate(returnTo ?? 'settings')} className="btn-ghost px-2 py-1.5" aria-label="Назад">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-gray-900">Помощь</h1>
            <p className="text-xs text-gray-600">Чем можем помочь?</p>
          </div>
        </div>
      </header>

      <main className="space-y-5 px-4 pt-5">
        <section>
          <h2 className="mb-2 px-0.5 text-xs font-semibold uppercase tracking-wider text-gray-600">Частые вопросы</h2>
          <div className="card divide-y divide-gray-100 overflow-hidden">
            {FAQ_ITEMS.map(item => {
              const expanded = expandedQuestion === item.question;
              return (
                <div key={item.question}>
                  <button
                    type="button"
                    onClick={() => setExpandedQuestion(expanded ? null : item.question)}
                    aria-expanded={expanded}
                    className="pressable flex w-full items-center gap-3 p-4 text-left"
                  >
                    <span className="flex-1 text-sm font-medium text-gray-800">{item.question}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-gray-300 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  </button>
                  {expanded && <p className="px-4 pb-4 text-sm leading-relaxed text-gray-600">{item.answer}</p>}
                </div>
              );
            })}
          </div>
        </section>

        <section>
          <h2 className="mb-2 px-0.5 text-xs font-semibold uppercase tracking-wider text-gray-600">Связаться с нами</h2>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setFeedbackType('bug')} className="pressable card flex flex-col items-start p-4 text-left">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-500"><Bug className="h-5 w-5" /></div>
              <p className="mt-3 text-sm font-semibold text-gray-900">Сообщить о проблеме</p>
              <p className="mt-1 text-xs text-gray-600">Опишите ошибку или непонятное поведение</p>
            </button>
            <button type="button" onClick={() => setFeedbackType('idea')} className="pressable card flex flex-col items-start p-4 text-left">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-500"><Lightbulb className="h-5 w-5" /></div>
              <p className="mt-3 text-sm font-semibold text-gray-900">Предложить улучшение</p>
              <p className="mt-1 text-xs text-gray-600">Расскажите, чего не хватает CoachMode</p>
            </button>
          </div>
        </section>
      </main>

      {successMessage && (
        <div className="fixed inset-x-4 bottom-24 z-[80] mx-auto max-w-sm rounded-xl bg-emerald-600 px-4 py-3 text-center text-sm font-medium text-white shadow-lg">
          {successMessage}
        </div>
      )}

      {feedbackType && (
        <div className="fixed inset-x-0 z-[70] flex items-end bg-black/40" style={visualViewportStyle}>
          <div className="mx-auto flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white">
            <div className="flex items-center justify-between border-b border-gray-100 p-4">
              <div>
                <h2 className="text-base font-bold text-gray-900">{feedbackType === 'bug' ? 'Сообщить о проблеме' : 'Предложить улучшение'}</h2>
                <p className="mt-0.5 text-xs text-gray-600">Сообщение увидит команда CoachMode</p>
              </div>
              <button type="button" onClick={closeForm} className="btn-ghost p-1.5" aria-label="Закрыть"><X className="h-5 w-5" /></button>
            </div>

            <div className="overflow-y-auto p-4">
              <label className="block text-xs font-medium text-gray-600">
                {feedbackType === 'bug' ? 'Что произошло?' : 'Что вы хотели бы добавить или изменить?'}
                <textarea
                  value={message}
                  onChange={event => setMessage(event.target.value)}
                  rows={5}
                  maxLength={4000}
                  autoFocus
                  className="input-field mt-2 resize-none"
                  placeholder={feedbackType === 'bug' ? 'Опишите шаги и что пошло не так…' : 'Опишите вашу идею…'}
                />
              </label>

              {feedbackType === 'idea' && (
                <label className="mt-4 block text-xs font-medium text-gray-600">
                  Почему это было бы полезно? <span className="font-normal text-gray-300">Необязательно</span>
                  <textarea
                    value={additionalContext}
                    onChange={event => setAdditionalContext(event.target.value)}
                    rows={3}
                    maxLength={2000}
                    className="input-field mt-2 resize-none"
                    placeholder="Как это помогло бы в вашей работе?"
                  />
                </label>
              )}

              <div className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-gray-200 p-3 text-xs text-gray-400">
                <Paperclip className="h-4 w-4 shrink-0" />
                <span>Скриншоты и вложения появятся позже</span>
              </div>

              {submitError && <p className="mt-3 text-sm text-red-500">{submitError}</p>}

              <button
                type="button"
                onClick={sendFeedback}
                disabled={!message.trim() || submitting}
                className="btn-primary mt-5 w-full gap-2 py-3 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Send className="h-4 w-4" />}
                {submitting ? 'Отправляем…' : 'Отправить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
