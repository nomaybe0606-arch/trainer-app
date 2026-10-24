import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

// Never guess a destructive modal action; an unlabeled modal stays open.
function consumeOverlayBack() {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active.matches('input, textarea, select, [contenteditable="true"]')) {
    active.blur();
    return true;
  }
  const overlays = [...document.querySelectorAll<HTMLElement>('[role="dialog"], .cf-sheet, .fixed.inset-0, [data-variation-menu]')]
    .filter(element => element.getClientRects().length > 0);
  const overlay = overlays[overlays.length - 1];
  if (!overlay) return false;
  if (overlay.matches('[data-variation-menu]')) {
    [...document.querySelectorAll<HTMLButtonElement>('[data-variation-trigger]')].find(button => button.getAttribute('aria-controls') === overlay.id)?.click();
    return true;
  }
  const close = [...overlay.querySelectorAll<HTMLButtonElement>('button')].find(button =>
    /закрыть|отмена|close|cancel/i.test(button.getAttribute('aria-label') ?? button.textContent ?? '')
    || button.querySelector('.lucide-x') !== null);
  close?.click();
  return true;
}

export function useAndroidBack(handler: () => void | Promise<void>, enabled = true) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!enabled || Capacitor.getPlatform() !== 'android') return;
    let disposed = false;
    let busy = false;
    const handle = App.addListener('backButton', () => {
      if (disposed || busy || consumeOverlayBack()) return;
      busy = true;
      void Promise.resolve().then(() => latest.current()).catch(() => {
        window.alert('Не удалось завершить действие. Экран остаётся открыт.');
      }).finally(() => { busy = false; });
    });
    return () => { disposed = true; void handle.then(listener => listener.remove()); };
  }, [enabled]);
}
