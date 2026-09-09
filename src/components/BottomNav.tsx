import { LayoutDashboard, Users, Dumbbell, Menu } from 'lucide-react';
import type { Screen } from '../lib/types';

interface Props { active: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

const items: { screen: Screen; icon: typeof LayoutDashboard; label: string; isHome?: boolean }[] = [
  { screen: 'dashboard', icon: LayoutDashboard, label: 'Сегодня', isHome: true },
  { screen: 'clients', icon: Users, label: 'Клиенты' },
  { screen: 'workout-builder', icon: Dumbbell, label: 'Создать' },
  { screen: 'settings', icon: Menu, label: 'Настройки' },
];

export default function BottomNav({ active, onNavigate }: Props) {
  return (
    <nav className="cf-nav" aria-label="Основная навигация">
      <div className="cf-nav-items">
        {items.map((item, idx) => {
          const isActive = item.isHome ? active === 'dashboard' : active === item.screen;
          return (
            <button key={`${item.screen}-${idx}`} onClick={() => onNavigate(item.screen)}
              aria-current={isActive ? 'page' : undefined}
              className={`cf-nav-button pressable-icon transition-colors ${isActive ? 'text-primary-600 bg-primary-50' : 'text-gray-500 hover:text-gray-600'}`}>
              <item.icon className="w-5 h-5" strokeWidth={isActive ? 2.5 : 2} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
