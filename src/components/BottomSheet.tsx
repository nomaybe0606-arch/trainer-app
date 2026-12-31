import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useVisualViewportStyle } from '../lib/useVisualViewportStyle';

const sheets: HTMLDivElement[] = [];
let originalOverflow = '';

/** Header is outside the only scrolling region; height follows the keyboard viewport. */
export default function BottomSheet({ title, children, onClose, headerContent, eyebrow, tall = false, wrapTitle = false }: {
  title: string; children: ReactNode; onClose: () => void;
  headerContent?: ReactNode; eyebrow?: string; tall?: boolean; wrapTitle?: boolean;
}) {
  const viewport = useVisualViewportStyle();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [closing,setClosing]=useState(false);
  const closingRef=useRef(false),closeTimer=useRef<number|undefined>(undefined);
  const requestClose=()=>{
    if(closingRef.current)return;
    closingRef.current=true;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){close.current();closingRef.current=false;return;}
    setClosing(true);closeTimer.current=window.setTimeout(()=>{closingRef.current=false;setClosing(false);close.current();},110);
  };
  const requestRef=useRef(requestClose);requestRef.current=requestClose;
  useEffect(()=>()=>{window.clearTimeout(closeTimer.current);},[]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = panel.current;
    if (!element) return;
    if (sheets.length === 0) originalOverflow = document.body.style.overflow;
    sheets.push(element);
    element.parentElement!.style.zIndex = String(90 + sheets.length);
    document.body.style.overflow = 'hidden';
    panel.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (sheets[sheets.length - 1] !== element) return;
      if (event.key === 'Escape') { event.preventDefault(); requestRef.current(); }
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
      const wasTop = sheets[sheets.length - 1] === element;
      sheets.splice(sheets.indexOf(element), 1);
      if (sheets.length === 0) document.body.style.overflow = originalOverflow;
      document.removeEventListener('keydown', onKey);
      if (wasTop && previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div className="cf-sheet-overlay" data-motion-closing={closing} style={viewport} onClick={event => { if (event.target === event.currentTarget) requestClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="cf-sheet" style={tall ? { height: 'min(90%, 760px)' } : undefined}>
        <header className="cf-sheet-header">
          <div className="min-w-0">
            {eyebrow && <p className="text-[10px] uppercase tracking-wider text-gray-500">{eyebrow}</p>}
            <h2 id={titleId} className={`text-base font-semibold text-gray-900 ${wrapTitle ? 'break-words' : 'truncate'}`}>{title}</h2>
          </div>
          <button type="button" className="btn-ghost" onClick={requestClose} aria-label="Закрыть"><X className="h-5 w-5" /></button>
        </header>
        {headerContent && <div className="shrink-0 px-4 pb-3">{headerContent}</div>}
        <div className="cf-sheet-body">{children}</div>
      </div>
    </div>, document.body
  );
}
