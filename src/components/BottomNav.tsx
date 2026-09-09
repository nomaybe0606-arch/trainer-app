import { useEffect, useRef, useState } from 'react';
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
  const [compact, setCompact] = useState(false);
  const lastY = useRef(0);
  const accumulated = useRef(0);
  useEffect(() => {
    lastY.current = window.scrollY;
    const onScroll = () => {
      const current = window.scrollY;
      const delta = current - lastY.current;
      lastY.current = current;
      if (current < 24) { accumulated.current = 0; setCompact(false); return; }
      if (Math.sign(delta) !== Math.sign(accumulated.current)) accumulated.current = 0;
      accumulated.current += delta;
      if (accumulated.current > 72) { setCompact(true); accumulated.current = 0; }
      if (accumulated.current < -36) { setCompact(false); accumulated.current = 0; }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <nav className="cf-nav" data-compact={compact} aria-label="Основная навигация">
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
