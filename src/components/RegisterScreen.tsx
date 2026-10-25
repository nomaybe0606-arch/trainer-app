import { Mail, Lock, User, ArrowLeft, ArrowRight, Dumbbell, CheckCircle2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Screen } from '../lib/types';
import { registerTrainer } from '../lib/supabase';
import { pendingReferral, rememberReferral, normalizeReferralCode } from '../lib/referralLinks';

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function RegisterScreen({ onNavigate }: Props) {
  const [step, setStep] = useState<'info' | 'complete'>('info');
  const [referralCode, setReferralCode] = useState(() => pendingReferral() ?? '');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [needsEmailConfirmation, setNeedsEmailConfirmation] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const authErrorMessage = (err: unknown) => {
    const message = err instanceof Error ? err.message.toLowerCase() : '';
    if (message.includes('referral service')) return 'Не удалось проверить приглашение. Код сохранён — проверьте подключение и попробуйте позже';
    if (message.includes('referral')) return 'Проверьте код приглашения или удалите его для регистрации без приглашения';
    if (message.includes('already') || message.includes('registered') || message.includes('exists')) {
      return 'Аккаунт с таким email уже существует';
    }
    if (message.includes('password')) {
      return 'Пароль не соответствует требованиям безопасности';
    }
    return 'Не удалось создать аккаунт. Проверьте данные и подключение.';
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!firstName.trim() || !lastName.trim() || !email.trim() || !password || !confirmPassword) {
      setError('Заполните все поля');
      return;
    }

    if (password !== confirmPassword) {
      setError('Пароли не совпадают');
      return;
    }

    if (password.length < 6) {
      setError('Пароль должен содержать минимум 6 символов');
      return;
    }

    if (!privacyAccepted) {
      setError('Подтвердите согласие с Политикой конфиденциальности');
      return;
    }

    setLoading(true);
    try {
      const result = await registerTrainer(email, password, firstName, lastName, referralCode);
      setNeedsEmailConfirmation(result.needsEmailConfirmation);
      setStep('complete');
    } catch (err) {
      console.error('Register error:', err);
      setError(authErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (step === 'complete') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary-50 to-primary-100 flex flex-col items-center justify-center px-4 py-8">
        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center mb-6">
          <CheckCircle2 className="w-10 h-10 text-white" />
        </div>

        <h1 className="text-2xl font-bold text-gray-900 mb-2">Аккаунт создан!</h1>
        {needsEmailConfirmation ? (
          <div className="mb-8 mt-3 w-full max-w-sm rounded-2xl border border-primary-200 bg-white p-5 text-center shadow-sm">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-primary-100">
              <Mail className="h-5 w-5 text-primary-600" />
            </div>
            <h2 className="text-lg font-extrabold text-gray-900">Проверьте почту и подтвердите email</h2>
            <p className="mt-1 text-sm text-gray-500">Мы отправили письмо со ссылкой на</p>
            <p className="mt-1 break-all text-sm font-semibold text-primary-700">{email.trim()}</p>
            <div className="mt-4 rounded-xl bg-primary-50 px-3 py-2.5 text-left text-xs font-semibold leading-relaxed text-primary-900">
              Перейдите по ссылке в письме, а затем вернитесь и войдите в приложение. Если письма нет, проверьте папку «Спам».
            </div>
          </div>
        ) : (
          <p className="text-gray-500 text-center mb-8 max-w-sm">
            Добро пожаловать, {firstName}! Ваш аккаунт готов к использованию.
          </p>
        )}

        <button
          onClick={() => onNavigate(needsEmailConfirmation ? 'login' : 'dashboard')}
          className="px-8 py-3 bg-gradient-to-r from-primary-500 to-primary-600 text-white rounded-lg font-medium hover:from-primary-600 hover:to-primary-700 transition-all flex items-center gap-2"
        >
          {needsEmailConfirmation ? 'Перейти ко входу' : 'Начать'}
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-primary-100 flex flex-col">
      <div className="flex-1 flex flex-col items-center justify-center px-4 py-8">
        <button
          onClick={() => onNavigate('login')}
          className="absolute top-4 left-4 btn-ghost p-2"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-600 flex items-center justify-center mb-6">
          <Dumbbell className="w-8 h-8 text-white" />
        </div>

        <h1 className="text-3xl font-bold text-gray-900 mb-2">Создание аккаунта</h1>
        <p className="text-gray-500 text-center mb-12">Присоединяйтесь к тренерам CoachFlow</p>

        <form onSubmit={handleRegister} className="w-full max-w-sm space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200">
              <p className="text-sm text-red-600">{error}</p>
            </div>
          )}

          <label className="block text-sm text-gray-600">Код приглашения (необязательно)
            <input aria-label="Код приглашения" autoCapitalize="characters" autoComplete="off" maxLength={12} value={referralCode} onChange={event => { const value = event.target.value.toUpperCase(); setReferralCode(value); rememberReferral(normalizeReferralCode(value)); }} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-gray-900 block mb-1">Имя</label>
              <div className="relative">
                <User className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={firstName}
                  onChange={e => setFirstName(e.target.value)}
                  placeholder="Иван"
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </div>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-900 block mb-1">Фамилия</label>
              <div className="relative">
                <User className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={lastName}
                  onChange={e => setLastName(e.target.value)}
                  placeholder="Фамилия"
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-900 block mb-1">Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="your@email.com"
                className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-900 block mb-1">Пароль</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-900 block mb-1">Подтвердите пароль</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-gray-200 bg-white/60 p-3 text-xs leading-relaxed text-gray-600">
            <input
              type="checkbox"
              checked={privacyAccepted}
              onChange={event => setPrivacyAccepted(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
            />
            <span>
              Я ознакомился и принимаю{' '}
              <a
                href="/privacy"
                onClick={event => { event.preventDefault(); onNavigate('privacy'); }}
                rel="noopener noreferrer"
                className="font-medium text-primary-600 hover:text-primary-700"
              >
                Политику конфиденциальности
              </a>
            </span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-gradient-to-r from-primary-500 to-primary-600 text-white py-2.5 rounded-lg font-medium hover:from-primary-600 hover:to-primary-700 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading ? (
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                Создать аккаунт
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <p className="mt-6 text-sm text-gray-500 text-center">
          Уже есть аккаунт?{' '}
          <button onClick={() => onNavigate('login')} className="text-primary-600 font-medium hover:text-primary-700">
            Войти
          </button>
        </p>
      </div>

      <div className="px-4 py-6 text-center text-xs text-gray-500">
        <p>CoachFlow · закрытая тестовая версия</p>
      </div>
    </div>
  );
}
