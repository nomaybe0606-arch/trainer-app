import { User, Bell, Shield, HelpCircle, LogOut, Zap, ChevronRight, AlertCircle, Sun, Moon, Languages } from 'lucide-react';
import { useState } from 'react';
import type { Screen } from '../lib/types';
import { clearTrainerSession } from '../lib/supabase';
import { usePreferences } from '../lib/preferencesContext';

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function SettingsScreen({ onNavigate }: Props) {
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const { theme, language, setTheme, setLanguage } = usePreferences();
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
          className="w-full rounded-xl p-4 text-left transition-colors flex items-center gap-3 bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-amber-200 hover:border-amber-300"
        >
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shrink-0">
            <Zap className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-gray-900">Подписка</p>
              <span className="text-[10px] text-gray-400 font-medium px-1.5 py-0.5 bg-gray-100 rounded">Free</span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">Upgrade до Pro для безлимита клиентов</p>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>

        <div className="card p-4 space-y-4">
          <div>
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
                {theme === 'dark' ? <Moon className="w-4 h-4 text-gray-500" /> : <Sun className="w-4 h-4 text-gray-500" />}
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900">Внешний вид</p>
                <p className="text-xs text-gray-400">Тема</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1">
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
                className={`pressable flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  theme === 'light' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <Sun className="w-4 h-4" />
                Светлая
              </button>
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
                className={`pressable flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  theme === 'dark' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <Moon className="w-4 h-4" />
                Темная
              </button>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
                <Languages className="w-4 h-4 text-gray-500" />
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900">Язык</p>
                <p className="text-xs text-gray-400">Интерфейс приложения</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1">
              <button
                type="button"
                aria-pressed={language === 'ru'}
                onClick={() => setLanguage('ru')}
                className={`pressable rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  language === 'ru' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                Русский
              </button>
              <button
                type="button"
                aria-pressed={language === 'en'}
                onClick={() => setLanguage('en')}
                className={`pressable rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  language === 'en' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>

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
            className="pressable-none w-full text-left p-4 hover:bg-gray-50 transition-colors flex items-center gap-3"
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
