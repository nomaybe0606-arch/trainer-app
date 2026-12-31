import BrandLogo from './BrandLogo';
import { Mail, Lock, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useState, useRef, type FormEvent } from 'react';
import type { Screen } from '../lib/types';
import { signInTrainer } from '../lib/supabase';

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function LoginScreen({ onNavigate }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const submitLock=useRef(false);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if(submitLock.current)return;
    setError('');

    if (!email.trim() || !password) {
      setError('Заполните email и пароль');
      return;
    }

    submitLock.current=true;setLoading(true);

    try {
      await signInTrainer(email, password, rememberMe);
      onNavigate('dashboard');
    } catch (err) {
      const message = err instanceof Error && err.message.toLowerCase().includes('invalid login')
        ? 'Неверный email или пароль'
        : 'Не удалось войти. Проверьте данные и подключение.';
      setError(message);
    } finally {
      submitLock.current=false;setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-primary-100 flex flex-col">
      <div className="flex-1 flex flex-col items-center justify-center px-4 py-8">
        <BrandLogo className="mb-6 h-16 w-16" />

        <h1 className="text-3xl font-bold text-gray-900 mb-2">CoachMode</h1>
        <p className="text-gray-600 text-center mb-12">Управление тренировками и клиентами</p>

        <form onSubmit={handleLogin} className="w-full max-w-sm space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200">
              <p className="text-sm text-red-600">{error}</p>
            </div>
          )}

          <div>
            <label className="text-sm font-medium text-gray-900 block mb-1">Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email" aria-label="Email" autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="your@email.com"
                className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent placeholder:text-gray-500"
              />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-900 block mb-1">Пароль</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPassword ? 'text' : 'password'} aria-label="Пароль" autoComplete="current-password"
                enterKeyHint="go"
                value={password}
                onChange={e => setPassword(e.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="••••••••"
                className="w-full pl-10 pr-11 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent placeholder:text-gray-500"
              />
              <button type="button" onClick={() => setShowPassword(value => !value)} className="pressable-icon absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-gray-600 hover:text-gray-700" aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}>
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          <button type="button" onClick={() => onNavigate('forgot-password')} className="ml-auto block min-h-11 px-1 text-sm font-medium text-primary-700 dark:text-primary-300 hover:text-primary-700">
            Забыли пароль?
          </button>

          <label className="flex min-h-11 items-center gap-2 text-sm text-gray-600">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={e => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 placeholder:text-gray-500"
            />
            Запомнить меня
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
                Войти
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 w-full max-w-sm">
          <div className="flex items-center gap-2 my-6">
            <div className="flex-1 h-px bg-gray-300"></div>
            <span className="text-xs text-gray-600">или</span>
            <div className="flex-1 h-px bg-gray-300"></div>
          </div>

          <button
            onClick={() => onNavigate('register')}
            className="w-full border-2 border-gray-300 text-gray-900 py-2.5 rounded-lg font-medium hover:border-gray-400 transition-colors"
          >
            Создать аккаунт
          </button>
        </div>
      </div>

      <div className="px-4 py-6 text-center text-xs text-gray-500">
        <a
          href="/privacy"
                onClick={event => { event.preventDefault(); onNavigate('privacy'); }}
          className="inline-flex min-h-11 items-center font-medium text-primary-700 dark:text-primary-300 hover:text-primary-700"
        >
          Политика конфиденциальности
        </a>
      </div>
    </div>
  );
}
