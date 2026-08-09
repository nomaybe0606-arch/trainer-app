import { ShieldCheck, UserRound } from 'lucide-react';

interface Props {
  mode: 'user' | 'admin';
  newFeedbackCount: number;
  onChange: (mode: 'user' | 'admin') => void;
}

export default function AdminModeSwitch({ mode, newFeedbackCount, onChange }: Props) {
  return (
    <div className="fixed inset-x-0 top-0 z-[100] mx-auto flex h-10 max-w-lg items-center justify-center border-b border-gray-100 bg-white/95 px-3 backdrop-blur-xl">
      <div className="inline-flex rounded-lg bg-gray-100 p-0.5" aria-label="Режим приложения">
        <button
          type="button"
          onClick={() => onChange('user')}
          aria-pressed={mode === 'user'}
          className={`pressable flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium ${mode === 'user' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400'}`}
        >
          <UserRound className="h-3.5 w-3.5" />
          <span>Пользователь</span>
        </button>
        <button
          type="button"
          onClick={() => onChange('admin')}
          aria-pressed={mode === 'admin'}
          className={`pressable relative flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium ${mode === 'admin' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400'}`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Админ</span>
          {newFeedbackCount > 0 && (
            <span className="ml-0.5 min-w-4 rounded-full bg-red-500 px-1 py-0.5 text-center text-[9px] font-bold leading-none text-white">
              {newFeedbackCount > 99 ? '99+' : newFeedbackCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
