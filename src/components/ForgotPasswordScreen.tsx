import Dumbbell from './CoachModeDumbbellIcon';
import { ArrowLeft, Mail } from 'lucide-react';
import { useState, useRef, type FormEvent } from 'react';
import type { Screen } from '../lib/types';
import { sendPasswordResetEmail } from '../lib/supabase';

interface Props { onNavigate: (screen: Screen) => void; }

export default function ForgotPasswordScreen({ onNavigate }: Props) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const submitLock=useRef(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();if(submitLock.current)return;
    if (!email.trim()) return setError('Введите email');
    setError(''); submitLock.current=true;setLoading(true);
    try { await sendPasswordResetEmail(email); setSent(true); }
    catch { setError('Не удалось отправить письмо. Проверьте email и подключение.'); }
    finally { submitLock.current=false;setLoading(false); }
  };

  return <div className="min-h-screen bg-gradient-to-br from-primary-50 to-primary-100 px-4 py-8 flex items-center justify-center">
    <div className="w-full max-w-sm">
      <button type="button" onClick={() => onNavigate('login')} className="mb-8 flex min-h-11 items-center gap-2 text-sm text-gray-600"><ArrowLeft className="w-4 h-4" />Назад ко входу</button>
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-600 flex items-center justify-center mb-6"><Dumbbell className="w-7 h-7 text-white" /></div>
      <h1 className="text-2xl font-bold text-gray-900 mb-2">Восстановление пароля</h1>
      <p className="text-gray-600 mb-8">Укажите email аккаунта — мы отправим ссылку для создания нового пароля.</p>
      {sent ? <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700">Если аккаунт существует, письмо придёт. Проверьте входящие и папку «Спам».</div> :
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">{error}</div>}
        <div><label className="text-sm font-medium text-gray-900 block mb-1">Email</label><div className="relative"><Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input autoFocus type="email" aria-label="Email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="your@email.com" className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 placeholder:text-gray-500" /></div></div>
        <button disabled={loading} className="w-full bg-gradient-to-r from-primary-500 to-primary-600 text-white py-2.5 rounded-lg font-medium disabled:opacity-50">{loading ? 'Отправляем…' : 'Отправить ссылку'}</button>
      </form>}
    </div>
  </div>;
}
