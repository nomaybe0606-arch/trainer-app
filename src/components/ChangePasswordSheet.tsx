import { useRef, useState, type FormEvent } from 'react';
import BottomSheet from './BottomSheet';
import { changeAccountPassword } from '../lib/supabase';
import { createPasswordChangeController } from '../lib/passwordChange';

export default function ChangePasswordSheet({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const controller = useRef(createPasswordChangeController(changeAccountPassword));
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (controller.current.pending) return;
    setError('');
    const operation = controller.current.submit(password, confirmation);
    if (controller.current.pending) setLoading(true);
    const result = await operation;
    setLoading(false);
    if (result.ok) onSuccess();
    else if (result.message) setError(result.message);
  };

  return <BottomSheet title="Изменить пароль" onClose={() => { if (!controller.current.pending) onClose(); }}>
    <form onSubmit={submit} className="space-y-4 pb-2">
      <p className="text-xs text-gray-600">Минимум 6 символов. Если для аккаунта действуют более строгие требования, приложение сообщит о них.</p>
      <div>
        <label htmlFor="new-account-password" className="mb-1 block text-sm font-medium text-gray-900">Новый пароль</label>
        <input id="new-account-password" type="password" autoComplete="new-password" className="input-field placeholder:text-gray-500" value={password}
          onChange={event => { setPassword(event.target.value); setError(''); }} disabled={loading} />
      </div>
      <div>
        <label htmlFor="confirm-account-password" className="mb-1 block text-sm font-medium text-gray-900">Повторите пароль</label>
        <input id="confirm-account-password" type="password" autoComplete="new-password" className="input-field placeholder:text-gray-500" value={confirmation}
          onChange={event => { setConfirmation(event.target.value); setError(''); }} disabled={loading} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={loading || !password || !confirmation} className="btn-primary w-full">
        {loading ? 'Сохраняем…' : 'Сохранить пароль'}
      </button>
    </form>
  </BottomSheet>;
}
