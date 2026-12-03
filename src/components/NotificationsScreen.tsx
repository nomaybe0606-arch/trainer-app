import { ArrowLeft } from 'lucide-react';
import type { Screen } from '../lib/types';

interface Props { returnTo?: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function NotificationsScreen({ returnTo, onNavigate }: Props) {
  return <div className="min-h-screen bg-gray-50 pb-20">
    <header className="sticky top-0 z-30 border-b border-gray-100 bg-white/80">
      <div className="flex items-center gap-3 px-4 py-4">
        <button type="button" className="btn-ghost px-2 py-1.5" aria-label="Назад" onClick={() => onNavigate(returnTo ?? 'settings')}><ArrowLeft className="h-5 w-5" /></button>
        <h1 className="text-lg font-bold text-gray-900">Уведомления</h1>
      </div>
    </header>
    <p className="px-4 py-6 text-sm text-gray-600" role="status">Уведомления пока недоступны.</p>
  </div>;
}
