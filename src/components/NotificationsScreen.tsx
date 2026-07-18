import { ArrowLeft, Bell, Clock, Calendar, MessageSquare, ToggleLeft, ToggleRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Screen } from '../lib/types';

interface Props { returnTo?: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

type NotificationToggleKey = 'workoutReminders' | 'clientUpdates' | 'weeklyReport' | 'marketingEmails' | 'pushEnabled';

export default function NotificationsScreen({ returnTo, onNavigate }: Props) {
  const [settings, setSettings] = useState({
    workoutReminders: true,
    workoutReminderMinutes: 60,
    clientUpdates: true,
    weeklyReport: false,
    marketingEmails: false,
    pushEnabled: true,
  });
  const backScreen = returnTo ?? 'settings';
  const reminderHours = Math.floor(settings.workoutReminderMinutes / 60);
  const reminderMinutes = settings.workoutReminderMinutes % 60;
  const reminderDesc = reminderHours > 0
    ? `За ${reminderHours} ч${reminderMinutes ? ` ${reminderMinutes} мин` : ''} до начала`
    : `За ${reminderMinutes || 5} мин до начала`;

  useEffect(() => {
    const saved = localStorage.getItem('notificationSettings');
    if (saved) setSettings(prev => ({ ...prev, ...JSON.parse(saved) }));
  }, []);

  useEffect(() => {
    localStorage.setItem('notificationSettings', JSON.stringify(settings));
  }, [settings]);

  const toggle = (key: NotificationToggleKey) => {
    setSettings(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const updateReminderTime = (hours: number, minutes: number) => {
    setSettings(prev => ({ ...prev, workoutReminderMinutes: Math.max(5, hours * 60 + minutes) }));
  };

  const reminders = [
    { label: 'Напоминания о тренировках', desc: reminderDesc, key: 'workoutReminders' as const },
    { label: 'Обновления клиентов', desc: 'Изменения в профилях', key: 'clientUpdates' as const },
    { label: 'Недельный отчёт', desc: 'Сводка активности', key: 'weeklyReport' as const },
    { label: 'Новости и акции', desc: 'Рассылка обновлений', key: 'marketingEmails' as const },
  ];

  return (
    <div className="pb-20 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center gap-3">
          <button onClick={() => onNavigate(backScreen)} className="btn-ghost px-2 py-1.5"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="text-lg font-bold text-gray-900">Уведомления</h1>
        </div>
      </div>

      <div className="px-4 pt-6 space-y-6">
        {/* Push Notifications */}
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary-100 flex items-center justify-center">
                <Bell className="w-5 h-5 text-primary-600" />
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900">Push-уведомления</p>
                <p className="text-xs text-gray-400">Основной способ связи</p>
              </div>
            </div>
            <button
              onClick={() => toggle('pushEnabled')}
              className="pressable-icon p-1"
            >
              {settings.pushEnabled ? (
                <ToggleRight className="w-10 h-10 text-primary-600" />
              ) : (
                <ToggleLeft className="w-10 h-10 text-gray-300" />
              )}
            </button>
          </div>
        </div>

        {/* Notification Types */}
        <div>
          <h2 className="text-xs font-semibold text-gray-900 uppercase tracking-widest mb-3 px-1">Типы уведомлений</h2>
          <div className="card divide-y divide-gray-50">
            {reminders.map((r, i) => (
              <div key={i} className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
                    {i === 0 && <Clock className="w-4 h-4 text-gray-500" />}
                    {i === 1 && <MessageSquare className="w-4 h-4 text-gray-500" />}
                    {i === 2 && <Calendar className="w-4 h-4 text-gray-500" />}
                    {i === 3 && <Bell className="w-4 h-4 text-gray-500" />}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-900">{r.label}</p>
                    <p className="text-xs text-gray-400">{r.desc}</p>
                  </div>
                </div>
                <button
                  onClick={() => toggle(r.key)}
                  disabled={!settings.pushEnabled}
                  className="pressable-icon p-1"
                >
                  {settings[r.key] ? (
                    <ToggleRight className={`w-10 h-10 ${settings.pushEnabled ? 'text-primary-600' : 'text-gray-300'}`} />
                  ) : (
                    <ToggleLeft className="w-10 h-10 text-gray-300" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        {settings.workoutReminders && (
          <div className="card p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 text-primary-600" />
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900">Время напоминания</p>
                <p className="text-xs text-gray-400">{reminderDesc}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Часы</label>
                <select
                  value={reminderHours}
                  onChange={e => updateReminderTime(parseInt(e.target.value), reminderMinutes)}
                  disabled={!settings.pushEnabled}
                  className="input-field mt-0.5 text-center"
                >
                  {Array.from({ length: 13 }, (_, value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase tracking-wider">Минуты</label>
                <select
                  value={reminderMinutes}
                  onChange={e => updateReminderTime(reminderHours, parseInt(e.target.value))}
                  disabled={!settings.pushEnabled}
                  className="input-field mt-0.5 text-center"
                >
                  {[0, 5, 10, 15, 20, 30, 45, 50, 55].map(value => (
                    <option key={value} value={value}>{value.toString().padStart(2, '0')}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Info */}
        <div className="text-center px-4">
          <p className="text-xs text-gray-400">
            Уведомления отправляются на ваш email и через push в приложении
          </p>
        </div>
      </div>
    </div>
  );
}
