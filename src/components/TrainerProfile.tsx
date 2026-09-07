import { AlertCircle, ArrowLeft, Camera, Mail, Phone, MapPin, Save, Trash2, User } from 'lucide-react';
import { useState, useEffect } from 'react';
import { deleteTrainerAccount, getTrainerProfile, updateTrainerProfile } from '../lib/supabase';
import type { Screen } from '../lib/types';

interface Props { returnTo?: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function TrainerProfile({ returnTo, onNavigate }: Props) {
  const [name, setName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [error, setError] = useState('');
  const backScreen = returnTo ?? 'settings';

  useEffect(() => {
    let isMounted = true;

    async function loadProfile() {
      setLoading(true);
      setError('');
      setName('');
      setLastName('');
      setEmail('');
      setPhone('');
      setCity('');
      setBio('');

      try {
        const profile = await getTrainerProfile();
        if (!profile || !isMounted) return;

        setName(profile.first_name);
        setLastName(profile.last_name);
        setEmail(profile.email);
        setPhone(profile.phone);
        setCity(profile.city);
        setBio(profile.bio);
      } catch (err) {
        console.error('Load trainer profile error:', err);
        if (isMounted) setError('Не удалось загрузить профиль');
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadProfile();
    return () => { isMounted = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    setError('');

    try {
      const profile = await updateTrainerProfile({
        firstName: name,
        lastName,
        email,
        phone,
        city,
        bio,
      });

      setName(profile.first_name);
      setLastName(profile.last_name);
      setEmail(profile.email);
      setPhone(profile.phone);
      setCity(profile.city);
      setBio(profile.bio);
      onNavigate(backScreen);
    } catch (err) {
      console.error('Save trainer profile error:', err);
      setError('Не удалось сохранить профиль');
    } finally {
      setSaving(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setError('');

    try {
      await deleteTrainerAccount();
      onNavigate('login');
    } catch (err) {
      console.error('Delete trainer account error:', err);
      setError('Не удалось удалить аккаунт. Проверьте подключение и миграции Supabase.');
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  return (
    <div className="pb-20 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center gap-3">
          <button onClick={() => onNavigate(backScreen)} className="btn-ghost px-2 py-1.5"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="text-lg font-bold text-gray-900 flex-1">Профиль тренера</h1>
          <button onClick={save} disabled={saving || loading} className="btn-primary gap-1.5 text-sm px-3.5 py-2">
            {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
            Сохранить
          </button>
        </div>
      </div>

      <div className="px-4 pt-6">
        <div className="flex flex-col items-center mb-6">
          <div className="w-24 h-24 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center">
            <User className="w-12 h-12 text-white" />
          </div>
          <button className="pressable-none mt-3 flex items-center gap-2 text-sm text-primary-600 font-medium">
            <Camera className="w-4 h-4" />Изменить фото
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200">
            <p className="text-sm text-red-600">{error}</p>
          </div>
        )}

        <div className="card divide-y divide-gray-50">
          <div className="p-4">
            <label className="text-[10px] text-gray-400 uppercase tracking-wider">Имя</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              disabled={loading}
              className="input-field mt-0.5 w-full"
              placeholder="Имя"
            />
          </div>
          <div className="p-4">
            <label className="text-[10px] text-gray-400 uppercase tracking-wider">Фамилия</label>
            <input
              type="text"
              value={lastName}
              onChange={e => setLastName(e.target.value)}
              disabled={loading}
              className="input-field mt-0.5 w-full"
              placeholder="Фамилия"
            />
          </div>
          <div className="p-4">
            <label className="text-[10px] text-gray-400 uppercase tracking-wider flex items-center gap-1"><Mail className="w-3 h-3" />Email</label>
            <input
              type="email"
              value={email}
              readOnly
              aria-readonly="true"
              className="input-field mt-0.5 w-full bg-gray-50 text-gray-500 cursor-not-allowed"
              placeholder="email@example.com"
            />
            <p className="mt-1 text-xs text-gray-400">Email для входа берётся из Supabase Auth. Его изменение будет добавлено позже.</p>
          </div>
          <div className="p-4">
            <label className="text-[10px] text-gray-400 uppercase tracking-wider flex items-center gap-1"><Phone className="w-3 h-3" />Телефон</label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              disabled={loading}
              className="input-field mt-0.5 w-full"
              placeholder=""
            />
          </div>
          <div className="p-4">
            <label className="text-[10px] text-gray-400 uppercase tracking-wider flex items-center gap-1"><MapPin className="w-3 h-3" />Город</label>
            <input
              type="text"
              value={city}
              onChange={e => setCity(e.target.value)}
              disabled={loading}
              className="input-field mt-0.5 w-full"
              placeholder=""
            />
          </div>
          <div className="p-4">
            <label className="text-[10px] text-gray-400 uppercase tracking-wider">О себе</label>
            <textarea
              value={bio}
              onChange={e => setBio(e.target.value)}
              disabled={loading}
              className="input-field mt-0.5 w-full resize-none"
              rows={3}
              placeholder=""
            />
          </div>
        </div>

        <div className="mt-6 rounded-xl border border-red-100 bg-white p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
              <AlertCircle className="w-4 h-4 text-red-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900">Удаление аккаунта</p>
              <p className="text-xs text-gray-500 mt-1">Профиль тренера, клиенты, тренировки и шаблоны будут удалены без возможности восстановления.</p>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={loading || deleting}
                className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-100 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                Удалить аккаунт
              </button>
            </div>
          </div>
        </div>
      </div>

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-lg bg-red-50 flex items-center justify-center">
                <Trash2 className="w-5 h-5 text-red-500" />
              </div>
              <h3 className="text-base font-bold text-gray-900">Удалить аккаунт?</h3>
            </div>
            <p className="text-sm text-gray-500 mb-5">Это действие удалит аккаунт тренера и все связанные данные приложения.</p>
            <div className="flex gap-2">
              <button onClick={() => setShowDeleteConfirm(false)} disabled={deleting} className="btn-secondary flex-1">Отмена</button>
              <button onClick={deleteAccount} disabled={deleting} className="bg-red-500 text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-red-600 disabled:opacity-50 flex-1">
                {deleting ? 'Удаляем...' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
