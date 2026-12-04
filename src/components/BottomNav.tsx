import Dumbbell from './CoachModeDumbbellIcon';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LayoutDashboard, Users, Menu, Sparkles } from 'lucide-react';
import type { Screen } from '../lib/types';

interface Props { active: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; aiAvailable?:boolean }

const items: { screen: Screen; icon: typeof LayoutDashboard; label: string; isHome?: boolean }[] = [
  { screen: 'dashboard', icon: LayoutDashboard, label: 'Сегодня', isHome: true },
  { screen: 'clients', icon: Users, label: 'Клиенты' },
  { screen: 'workout-builder', icon: Dumbbell, label: 'Создать' },
  { screen: 'settings', icon: Menu, label: 'Настройки' },
];

export default function BottomNav({ active, onNavigate,aiAvailable=false }: Props) {
  const visibleItems=aiAvailable?[...items.slice(0,2),{screen:'ai' as Screen,icon:Sparkles,label:'AI'},...items.slice(2)]:items;
  const navRef = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);
  const lastY = useRef(0);
  const accumulated = useRef(0);
  useLayoutEffect(() => {
    const nav = navRef.current;
    const app = nav?.closest<HTMLElement>('.cf-app');
    if (!nav || !app) return;
    const previous = app.style.getPropertyValue('--cf-nav-height');
    const measure = () => {
      const height = nav.getBoundingClientRect().height;
      if (Number.isFinite(height) && height > 0) app.style.setProperty('--cf-nav-height', `${height}px`);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(nav, { box: 'border-box' });
    window.addEventListener('resize', measure);
    window.addEventListener('pageshow', measure);
    document.addEventListener('visibilitychange', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('pageshow', measure);
      document.removeEventListener('visibilitychange', measure);
      if (previous) app.style.setProperty('--cf-nav-height', previous);
      else app.style.removeProperty('--cf-nav-height');
    };
  }, []);
  useEffect(() => {
    const resetScrollBaseline = () => { lastY.current = Math.max(0, window.scrollY); accumulated.current = 0; };
    const isEditing = () => document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');
    const onViewportScroll = () => { if (isEditing()) resetScrollBaseline(); };
    resetScrollBaseline();
    const onScroll = () => {
      // Keyboard panning and iOS rubber-band scroll are not navigation gestures.
      if (window.scrollY < 0 || isEditing()) {
        resetScrollBaseline();
        return;
      }
      const current = Math.max(0, window.scrollY);
      const delta = current - lastY.current;
      lastY.current = current;
      if (current < 24) { accumulated.current = 0; setCompact(false); return; }
      if (Math.sign(delta) !== Math.sign(accumulated.current)) accumulated.current = 0;
      accumulated.current += delta;
      if (accumulated.current > 72) { setCompact(true); accumulated.current = 0; }
      if (accumulated.current < -36) { setCompact(false); accumulated.current = 0; }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', resetScrollBaseline);
    window.addEventListener('pageshow', resetScrollBaseline);
    document.addEventListener('visibilitychange', resetScrollBaseline);
    window.visualViewport?.addEventListener('resize', resetScrollBaseline);
    window.visualViewport?.addEventListener('scroll', onViewportScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', resetScrollBaseline);
      window.removeEventListener('pageshow', resetScrollBaseline);
      document.removeEventListener('visibilitychange', resetScrollBaseline);
      window.visualViewport?.removeEventListener('resize', resetScrollBaseline);
      window.visualViewport?.removeEventListener('scroll', onViewportScroll);
    };
  }, []);
  return (
    <nav ref={navRef} className="cf-nav" data-compact={compact} aria-label="Основная навигация">
      <div className="cf-nav-items" style={aiAvailable?{gridTemplateColumns:'repeat(5,minmax(0,1fr))'}:undefined}>
        {visibleItems.map((item, idx) => {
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
