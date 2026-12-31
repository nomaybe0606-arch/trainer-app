import { Eye, EyeOff, Lock } from 'lucide-react';
import { useState, useRef, type FormEvent } from 'react';
import type { Screen } from '../lib/types';
import { updateTrainerPassword } from '../lib/supabase';

interface Props { onNavigate: (screen: Screen) => void; }

export default function ResetPasswordScreen({ onNavigate }: Props) {
  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState('');
  const submitLock=useRef(false);
  const [visible, setVisible] = useState(false); const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  const submit = async (event: FormEvent) => { event.preventDefault(); if(submitLock.current)return; setError('');
    if (password.length < 6) return setError('Пароль должен содержать не менее 6 символов');
    if (password !== confirm) return setError('Пароли не совпадают');
    submitLock.current=true;setLoading(true); try { await updateTrainerPassword(password); window.history.replaceState({}, '', window.location.pathname); onNavigate('dashboard'); }
    catch (error) { const e=error as {code?:string;message?:string}|null;setError(/expired|missing|invalid session/i.test(e?.message??'')||['otp_expired','session_not_found'].includes(e?.code??'')?'Ссылка недействительна или устарела. Запросите новую.':'Не удалось сохранить пароль. Проверьте соединение и попробуйте ещё раз.'); } finally { submitLock.current=false;setLoading(false); }
  };
  const field = (value: string, setValue: (value: string) => void, label: string) => <div><label className="text-sm font-medium text-gray-900 block mb-1">{label}</label><div className="relative"><Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2"/><input type={visible ? 'text' : 'password'} aria-label={label} autoComplete="new-password" value={value} onChange={e => setValue(e.target.value)} className="w-full pl-10 pr-11 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 placeholder:text-gray-500"/><button type="button" onClick={() => setVisible(v => !v)} className="pressable-icon absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-gray-600" aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}>{visible ? <EyeOff className="w-5 h-5"/> : <Eye className="w-5 h-5"/>}</button></div></div>;
  return <div className="min-h-screen bg-gradient-to-br from-primary-50 to-primary-100 px-4 py-8 flex items-center justify-center"><form onSubmit={submit} className="w-full max-w-sm space-y-4"><h1 className="text-2xl font-bold text-gray-900">Новый пароль</h1><p className="text-gray-600 pb-3">Придумайте новый пароль для входа в CoachMode.</p>{error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">{error}<button type="button" onClick={()=>{window.history.replaceState({},'',window.location.pathname);onNavigate('forgot-password');}} className="block min-h-11 font-medium underline">Запросить новую ссылку</button></div>}{field(password, setPassword, 'Новый пароль')}{field(confirm, setConfirm, 'Повторите пароль')}<button disabled={loading} className="w-full bg-gradient-to-r from-primary-500 to-primary-600 text-white py-2.5 rounded-lg font-medium disabled:opacity-50">{loading ? 'Сохраняем…' : 'Сохранить пароль'}</button></form></div>;
}
