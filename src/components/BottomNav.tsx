import Dumbbell from './CoachModeDumbbellIcon';
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LayoutDashboard, Users, Menu, Sparkles } from 'lucide-react';
import type { Screen } from '../lib/types';
import { getTrainerId } from '../lib/supabase';
import { navigationChangedEvent, readNavigation, type NavigationTab } from '../lib/bottomNavigation';
import { loadAccountNavigation } from '../lib/navigationProfile';

interface Props { active: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; aiAvailable?:boolean }

const items: { screen: NavigationTab; icon: typeof LayoutDashboard; label: string; isHome?: boolean }[] = [
  { screen: 'dashboard', icon: LayoutDashboard, label: 'Сегодня', isHome: true },
  { screen: 'clients', icon: Users, label: 'Клиенты' },
  { screen: 'ai', icon: Sparkles, label: 'AI' },
  { screen: 'workout-builder', icon: Dumbbell, label: 'Создать' },
  { screen: 'settings', icon: Menu, label: 'Настройки' },
];

export default function BottomNav({ active, onNavigate,aiAvailable=false }: Props) {
  const trainerId = getTrainerId();
  const [configured, setConfigured] = useState(() => readNavigation(trainerId));
  useEffect(() => {
    setConfigured(readNavigation(trainerId));
    void loadAccountNavigation(trainerId).catch(() => { /* Keep the saved device layout when offline. */ });
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail === trainerId) setConfigured(readNavigation(trainerId));
    };
    window.addEventListener(navigationChangedEvent, changed);
    return () => window.removeEventListener(navigationChangedEvent, changed);
  }, [trainerId]);
  const visibleItems = configured.filter(tab => tab !== 'ai' || aiAvailable).map(tab => items.find(item => item.screen === tab)!);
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
      <div className="cf-nav-items" style={{"--cf-nav-count":Math.max(1,visibleItems.length),"--cf-nav-active":Math.max(0,visibleItems.findIndex(x=>x.screen===active)),"--cf-nav-visible":visibleItems.some(x=>x.screen===active)?1:0} as CSSProperties}>
        <span className="cf-nav-indicator" aria-hidden="true"/>
        {visibleItems.map((item, idx) => {
          const isActive = item.isHome ? active === 'dashboard' : active === item.screen;
          return (
            <button key={`${item.screen}-${idx}`} onClick={() => onNavigate(item.screen)}
              aria-current={isActive ? 'page' : undefined}
              className={`cf-nav-button pressable-icon transition-colors ${isActive ? 'text-primary-600' : 'text-gray-500 hover:text-gray-600'}`}>
              <item.icon className="w-5 h-5" strokeWidth={isActive ? 2.5 : 2} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
