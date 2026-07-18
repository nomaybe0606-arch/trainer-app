import { LayoutDashboard, Users, Dumbbell, Menu } from 'lucide-react';
import type { Screen } from '../lib/types';

interface Props { active: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

const items: { screen: Screen; icon: typeof LayoutDashboard; isHome?: boolean }[] = [
  { screen: 'dashboard', icon: LayoutDashboard, isHome: true },
  { screen: 'clients', icon: Users },
  { screen: 'workout-builder', icon: Dumbbell },
  { screen: 'settings', icon: Menu },
];

export default function BottomNav({ active, onNavigate }: Props) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/90 backdrop-blur-lg border-t border-gray-100">
      <div className="flex items-center justify-around px-4 py-2.5 max-w-lg mx-auto">
        {items.map((item, idx) => {
          const isActive = item.isHome ? active === 'dashboard' : active === item.screen;
          return (
            <button key={`${item.screen}-${idx}`} onClick={() => onNavigate(item.screen)}
              className={`pressable-icon flex items-center justify-center w-10 h-10 rounded-xl transition-colors ${isActive ? 'text-primary-600 bg-primary-50' : 'text-gray-400 hover:text-gray-600'}`}>
              <item.icon className="w-5 h-5" strokeWidth={isActive ? 2.5 : 2} />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
