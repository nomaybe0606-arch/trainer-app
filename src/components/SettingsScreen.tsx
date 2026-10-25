import { User, Bell, Shield, HelpCircle, LogOut, Zap, ChevronRight, AlertCircle, KeyRound, Palette, Check } from 'lucide-react';
import { useState, useEffect } from 'react';
import BottomSheet from './BottomSheet';
import type { Screen } from '../lib/types';
import { clearTrainerSession, getTrainerId } from '../lib/supabase';
import { usePreferences } from '../lib/preferencesContext';
import { getCurrentSubscriptionPlan, hasProPersonalization } from '../lib/subscriptionConfig';
import { ACCENT_THEMES } from '../lib/themes';
import { useEntitlement } from '../lib/entitlements';
import { useTrialActivity } from '../lib/trialActivity';
import ChangePasswordSheet from './ChangePasswordSheet';
import ProFeatureNotice from './ProFeatureNotice';

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function SettingsScreen({ onNavigate }: Props) {
  const [themeError, setThemeError] = useState(false);
  useEffect(() => {
    const failed = () => setThemeError(true);
    window.addEventListener('coachflow:preference-error', failed);
    return () => window.removeEventListener('coachflow:preference-error', failed);
  }, []);
  const [preference, setPreference] = useState<'appearance' | 'language' | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState('');
  const [showProNotice, setShowProNotice] = useState(false);
  const { theme, accentTheme, language, setTheme, setAccentTheme, setLanguage } = usePreferences();
  const currentPlan = getCurrentSubscriptionPlan(getTrainerId());
  const { entitlement, remainingDays, error: entitlementError } = useEntitlement();
  useTrialActivity(showPassword);
  return (
    <div className="pb-20 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4">
          <h1 className="text-lg font-bold text-gray-900">Настройки</h1>
        </div>
      </div>

      <div className="px-4 pt-4 space-y-4">
        {themeError && <p role="alert" className="text-xs text-red-600">Не удалось сохранить тему. Проверьте подключение и повторите.</p>}
        {passwordNotice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{passwordNotice}</p>}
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

        <button className="card p-4 w-full text-left flex items-center justify-between gap-3" onClick={() => onNavigate('referrals', { returnTo: 'settings' })}><span className="text-sm font-medium text-gray-900">Пригласить тренера</span><ChevronRight className="w-4 h-4 text-gray-300" /></button>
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
            <p className="text-xs text-gray-500 mt-0.5">{entitlementError ? 'Не удалось проверить серверный статус' : entitlement?.source === 'trial' ? `Pro Trial · осталось ${remainingDays} дн. · без карты` : entitlement?.source === 'referral' ? `Бонусный Pro · осталось ${entitlement.referral_remaining_days} дн.` : currentPlan === 'pro' ? 'Текущий тариф Pro' : 'До 3 клиентов бесплатно · Pro для персонализации'}</p>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>

        {entitlement?.trial_ends_at && <p className="px-1 text-[11px] text-gray-400">Trial до {new Date(entitlement.trial_ends_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} МСК. Бонусные дни расходуются после Trial. Оплата пока не подключена.</p>}
        {currentPlan === 'free' && entitlement?.preferred_accent_theme && entitlement.preferred_accent_theme !== 'standard' && <p className="px-1 text-[11px] text-gray-400">Ваша Pro-тема сохранена и вернётся при восстановлении Pro.</p>}
        <div className="card divide-y divide-gray-50 px-4">
          <button type="button" className="cf-settings-row" onClick={() => setPreference('appearance')}>
            <span className="flex items-center gap-2 text-sm text-gray-900"><Palette className="h-4 w-4 text-gray-400" />Оформление</span>
            <span className="flex items-center gap-2 text-sm text-gray-500">{ACCENT_THEMES.find(item => item.id === accentTheme)?.label} · {theme === 'dark' ? 'Тёмная' : 'Светлая'}<ChevronRight className="h-4 w-4" /></span>
          </button>
          <button type="button" className="cf-settings-row" onClick={() => setPreference('language')}>
            <span className="text-sm text-gray-900">Язык</span>
            <span className="flex items-center gap-2 text-sm text-gray-500">{language === 'ru' ? 'Русский' : 'English'}<ChevronRight className="h-4 w-4" /></span>
          </button>
        </div>
        {preference && <BottomSheet title={preference === 'appearance' ? 'Оформление' : 'Язык'} onClose={() => setPreference(null)}>
          <div role="group" aria-label={preference === 'appearance' ? 'Оформление' : 'Язык'}>
            {preference === 'appearance'
              ? <>
                <div className="mb-3 flex rounded-xl bg-gray-100 p-1">
                  {([['light', 'Светлая'], ['dark', 'Тёмная']] as const).map(([value, label]) =>
                    <button key={value} type="button" aria-pressed={theme === value}
                      className={`flex-1 rounded-lg px-3 py-2 text-sm ${theme === value ? 'bg-white font-medium text-gray-900 shadow-sm' : 'text-gray-500'}`}
                      onClick={() => setTheme(value)}>{label}</button>) }
                </div>
                <div className="grid grid-cols-2 gap-2 pb-4">
                  {ACCENT_THEMES.map(item => <button key={item.id} type="button" data-preview={item.id}
                    className="cf-theme-option flex items-center gap-2.5 rounded-xl border border-gray-100 bg-white p-2.5 text-left"
                    aria-pressed={accentTheme === item.id}
                    onClick={() => { if (item.pro && !hasProPersonalization(getTrainerId())) setShowProNotice(true); else setAccentTheme(item.id); }}>
                    <span className="cf-theme-swatch shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 text-xs font-medium text-gray-800">{item.label}{item.pro && <span className="block text-[10px] font-normal text-gray-400">Pro</span>}</span>
                    {accentTheme === item.id && <Check className="h-4 w-4 shrink-0 text-primary-600" />}
                  </button>)}
                </div>
              </>
              : ([['ru', 'Русский'], ['en', 'English']] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={language === value} className="cf-settings-row text-sm text-gray-900" onClick={() => { setLanguage(value); setPreference(null); }}>
                  {label}<span className="text-primary-600">{language === value ? '✓' : ''}</span>
                </button>
              ))}
          </div>
        </BottomSheet>}
        {showProNotice && <ProFeatureNotice onClose={() => setShowProNotice(false)} onReferral={() => { setShowProNotice(false); onNavigate('referrals', { returnTo: 'settings' }); }} />}

        <div className="card px-4">
          <button type="button" className="cf-settings-row" onClick={() => { setPasswordNotice(''); setShowPassword(true); }}>
            <span className="flex items-center gap-2 text-sm text-gray-900"><KeyRound className="h-4 w-4 text-gray-400" />Изменить пароль</span>
            <ChevronRight className="h-4 w-4 text-gray-300" />
          </button>
        </div>
        {showPassword && <ChangePasswordSheet onClose={() => setShowPassword(false)} onSuccess={() => { setShowPassword(false); setPasswordNotice('Пароль изменён'); }} />}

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
