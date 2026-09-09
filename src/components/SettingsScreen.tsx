import { User, Bell, Shield, HelpCircle, LogOut, Zap, ChevronRight, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import BottomSheet from './BottomSheet';
import type { Screen } from '../lib/types';
import { clearTrainerSession } from '../lib/supabase';
import { usePreferences } from '../lib/preferencesContext';
import { getCurrentSubscriptionPlan } from '../lib/subscriptionConfig';

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function SettingsScreen({ onNavigate }: Props) {
  const [preference, setPreference] = useState<'theme' | 'language' | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const { theme, language, setTheme, setLanguage } = usePreferences();
  const currentPlan = getCurrentSubscriptionPlan();
  return (
    <div className="pb-20 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4">
          <h1 className="text-lg font-bold text-gray-900">Настройки</h1>
        </div>
      </div>

      <div className="px-4 pt-4 space-y-4">
        {/* Trainer Profile */}
        <button
          onClick={() => onNavigate('trainer-profile')}
          className="card p-4 w-full text-left hover:border-gray-200 transition-colors flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
            <User className="w-5 h-5 text-gray-500" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-900">Профиль тренера</p>
            <p className="text-xs text-gray-400">Имя, фото, контакты</p>
          </div>
          <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
        </button>

        {/* Upgrade Card - Highlighted */}
        <button
          onClick={() => onNavigate('subscription')}
          className="card cf-subscription-row w-full p-4 text-left transition-colors flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center shrink-0">
            <Zap className="w-5 h-5 text-amber-600" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-gray-900">Подписка</p>
              <span className="text-[10px] text-amber-700 font-medium px-1.5 py-0.5 bg-amber-100 rounded">{currentPlan === 'pro' ? 'Pro' : 'Free'}</span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">{currentPlan === 'pro' ? 'Текущий тариф Pro' : 'Upgrade до Pro для безлимита клиентов'}</p>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>

        <div className="card divide-y divide-gray-50 px-4">
          <button type="button" className="cf-settings-row" onClick={() => setPreference('theme')}>
            <span className="text-sm text-gray-900">Тема</span>
            <span className="flex items-center gap-2 text-sm text-gray-500">{theme === 'dark' ? 'Тёмная' : 'Светлая'}<ChevronRight className="h-4 w-4" /></span>
          </button>
          <button type="button" className="cf-settings-row" onClick={() => setPreference('language')}>
            <span className="text-sm text-gray-900">Язык</span>
            <span className="flex items-center gap-2 text-sm text-gray-500">{language === 'ru' ? 'Русский' : 'English'}<ChevronRight className="h-4 w-4" /></span>
          </button>
        </div>
        {preference && <BottomSheet title={preference === 'theme' ? 'Тема' : 'Язык'} onClose={() => setPreference(null)}>
          <div role="group" aria-label={preference === 'theme' ? 'Тема' : 'Язык'}>
            {preference === 'theme'
              ? ([['light', 'Светлая'], ['dark', 'Тёмная']] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={theme === value} className="cf-settings-row text-sm text-gray-900" onClick={() => { setTheme(value); setPreference(null); }}>
                  {label}<span className="text-primary-600">{theme === value ? '✓' : ''}</span>
                </button>
              ))
              : ([['ru', 'Русский'], ['en', 'English']] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={language === value} className="cf-settings-row text-sm text-gray-900" onClick={() => { setLanguage(value); setPreference(null); }}>
                  {label}<span className="text-primary-600">{language === value ? '✓' : ''}</span>
                </button>
              ))}
          </div>
        </BottomSheet>}

        {/* Other Settings */}
        <div className="card divide-y divide-gray-50">
          <button
            onClick={() => onNavigate('notifications')}
            className="pressable w-full text-left p-4 hover:bg-gray-50 transition-colors flex items-center gap-3"
          >
            <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4 text-gray-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900">Уведомления</p>
              <p className="text-xs text-gray-400">Напоминания и рассылка</p>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
          </button>

          <button
            onClick={() => onNavigate('privacy', { returnTo: 'settings' })}
            className="pressable w-full text-left p-4 hover:bg-gray-50 transition-colors flex items-center gap-3"
          >
            <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4 text-gray-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900">Конфиденциальность</p>
              <p className="text-xs text-gray-400">Данные и доступ</p>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
          </button>
        </div>

        <div className="card divide-y divide-gray-50">
          <button
            onClick={() => onNavigate('help', { returnTo: 'settings', sourceScreen: 'settings' })}
            className="pressable w-full text-left p-4 hover:bg-gray-50 transition-colors flex items-center gap-3"
          >
            <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
              <HelpCircle className="w-4 h-4 text-gray-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900">Помощь</p>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
          </button>

          <button
            onClick={() => setShowLogoutConfirm(true)}
            className="w-full text-left p-4 hover:bg-gray-50 transition-colors flex items-center gap-3 text-red-600"
          >
            <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
              <LogOut className="w-4 h-4 text-red-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">Выйти</p>
            </div>
            <ChevronRight className="w-4 h-4 text-red-300 shrink-0" />
          </button>
        </div>

        <div className="pt-4 pb-2 text-center">
          <p className="text-[10px] text-gray-300">CoachFlow v1.0</p>
        </div>
      </div>

      {/* Logout Confirmation */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-lg bg-red-50 flex items-center justify-center">
                <AlertCircle className="w-5 h-5 text-red-500" />
              </div>
              <h3 className="text-base font-bold text-gray-900">Выйти из аккаунта?</h3>
            </div>
            <p className="text-sm text-gray-500 mb-5">Вы сможете войти позже с помощью email и пароля.</p>
            <div className="flex gap-2">
              <button onClick={() => setShowLogoutConfirm(false)} className="btn-secondary flex-1">Отмена</button>
              <button onClick={async () => { await clearTrainerSession(); onNavigate('login'); }} className="bg-red-500 text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-red-600 flex-1">
                Выйти
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
