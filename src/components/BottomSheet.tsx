import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useVisualViewportStyle } from '../lib/useVisualViewportStyle';

/** Header is outside the only scrolling region; height follows the keyboard viewport. */
export default function BottomSheet({ title, children, onClose, headerContent, eyebrow, tall = false }: {
  title: string; children: ReactNode; onClose: () => void;
  headerContent?: ReactNode; eyebrow?: string; tall?: boolean;
}) {
  const viewport = useVisualViewportStyle();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab') return;
      const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]') ?? [])
        .filter(item => item.getClientRects().length > 0);
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="cf-sheet-overlay" style={viewport} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="cf-sheet" style={tall ? { height: 'min(90%, 760px)' } : undefined}>
        <header className="cf-sheet-header">
          <div className="min-w-0">
            {eyebrow && <p className="text-[10px] uppercase tracking-wider text-gray-500">{eyebrow}</p>}
            <h2 id={titleId} className="text-base font-semibold text-gray-900 truncate">{title}</h2>
          </div>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="Закрыть"><X className="h-5 w-5" /></button>
        </header>
        {headerContent && <div className="shrink-0 px-4 pb-3">{headerContent}</div>}
        <div className="cf-sheet-body">{children}</div>
      </div>
    </div>
  );
}
