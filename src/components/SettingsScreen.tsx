import AppBuildInfo from './AppBuildInfo';
import { User, Users, Languages, Shield, HelpCircle, LogOut, Zap, ChevronRight, AlertCircle, KeyRound, Palette, Check, type LucideIcon } from 'lucide-react';
import { useState, useEffect, type ReactNode } from 'react';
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

function SettingsOption({ icon: Icon, title, description, badge, tone = 'default', onClick }: {
  icon: LucideIcon; title: string; description?: ReactNode; badge?: ReactNode;
  tone?: 'default' | 'subscription' | 'danger'; onClick: () => void;
}) {
  const iconTone = tone === 'subscription' ? 'bg-amber-100 text-amber-600' : tone === 'danger' ? 'bg-red-50 text-red-500' : 'bg-gray-100 text-gray-500';
  const arrowTone = tone === 'subscription' ? 'text-amber-400' : tone === 'danger' ? 'text-red-300' : 'text-gray-300';
  return <button type="button" className="cf-settings-option" onClick={onClick}>
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${iconTone}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
    <span className="cf-settings-option-copy">
      <span className={`flex items-center gap-2 text-sm font-medium ${tone === 'danger' ? 'text-red-600' : 'text-gray-900'}`}>{title}{badge}</span>
      {description && <span className="mt-0.5 block text-xs text-gray-600">{description}</span>}
    </span>
    <ChevronRight className={`h-4 w-4 shrink-0 ${arrowTone}`} aria-hidden="true" />
  </button>;
}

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
    <div className="cf-settings-screen pb-20 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4">
          <h1 className="text-lg font-bold text-gray-900">Настройки</h1>
        </div>
      </div>

      <div className="px-4 pt-4 space-y-4">
        {themeError && <p role="alert" className="text-xs text-red-600">Не удалось сохранить тему. Проверьте подключение и повторите.</p>}
        {passwordNotice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{passwordNotice}</p>}
        <div className="card">
          <SettingsOption icon={User} title="Профиль тренера" description="Имя, фото, контакты" onClick={() => onNavigate('trainer-profile')} />
        </div>
        <div className="card">
          <SettingsOption icon={Users} title="Пригласить тренера" onClick={() => onNavigate('referrals', { returnTo: 'settings' })} />
        </div>
        <div className="card cf-subscription-row">
          <SettingsOption icon={Zap} title="Подписка" tone="subscription" onClick={() => onNavigate('subscription')}
            badge={<span className="text-xs text-amber-700 font-medium px-1.5 py-0.5 bg-amber-100 rounded">{currentPlan === 'pro' ? 'Pro' : 'Free'}</span>}
            description={entitlementError ? 'Не удалось проверить серверный статус' : entitlement?.source === 'trial' ? `Pro Trial · осталось ${remainingDays} дн. · без карты` : entitlement?.source === 'referral' ? `Бонусный Pro · осталось ${entitlement.referral_remaining_days} дн.` : currentPlan === 'pro' ? 'Текущий тариф Pro' : 'До 3 клиентов бесплатно · Pro для персонализации'} />
        </div>

        {entitlement?.trial_ends_at && <p className="px-1 text-xs text-gray-600">Trial до {new Date(entitlement.trial_ends_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} МСК. Бонусные дни расходуются после Trial. Оплата пока не подключена.</p>}
        {currentPlan === 'free' && entitlement?.preferred_accent_theme && entitlement.preferred_accent_theme !== 'standard' && <p className="px-1 text-xs text-gray-600">Ваша Pro-тема сохранена и вернётся при восстановлении Pro.</p>}
        <div className="card divide-y divide-gray-50">
          <SettingsOption icon={Palette} title="Оформление" description={<>{ACCENT_THEMES.find(item => item.id === accentTheme)?.label} · {theme === 'dark' ? 'Тёмная' : 'Светлая'}</>} onClick={() => setPreference('appearance')} />
          <SettingsOption icon={Languages} title="Язык" description={language === 'ru' ? 'Русский' : 'English'} onClick={() => setPreference('language')} />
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
                    <span className="min-w-0 flex-1 text-xs font-medium text-gray-800">{item.label}{item.pro && <span className="block text-xs font-normal text-gray-600">Pro</span>}</span>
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

        <div className="card">
          <SettingsOption icon={KeyRound} title="Изменить пароль" onClick={() => { setPasswordNotice(''); setShowPassword(true); }} />
        </div>
        {showPassword && <ChangePasswordSheet onClose={() => setShowPassword(false)} onSuccess={() => { setShowPassword(false); setPasswordNotice('Пароль изменён'); }} />}

        <div className="card">
          <SettingsOption icon={Shield} title="Конфиденциальность" description="Данные и доступ" onClick={() => onNavigate('privacy', { returnTo: 'settings' })} />
        </div>

        <div className="card divide-y divide-gray-50">
          <SettingsOption icon={HelpCircle} title="Помощь" onClick={() => onNavigate('help', { returnTo: 'settings', sourceScreen: 'settings' })} />
          <SettingsOption icon={LogOut} title="Выйти" tone="danger" onClick={() => setShowLogoutConfirm(true)} />
        </div>

        <AppBuildInfo />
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
            <p className="text-sm text-gray-600 mb-5">Вы сможете войти позже с помощью email и пароля.</p>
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
