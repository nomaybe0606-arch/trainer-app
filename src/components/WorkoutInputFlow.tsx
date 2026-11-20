import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { advanceWorkoutInput, nextWorkoutInput } from '../lib/mobileBehavior';
import { useVisualViewportStyle } from '../lib/useVisualViewportStyle';

/** iOS numeric keypads may omit Return despite enterkeyhint. Keep a touch action. */
export default function WorkoutInputFlow({ children, className }: { children: ReactNode; className: string }) {
  const current = useRef<HTMLInputElement | null>(null);
  const [action, setAction] = useState<'next' | 'done' | null>(null);
  const viewport = useVisualViewportStyle(action !== null);
  const pointerHandled = useRef(false);
  return <div className={className} data-form-scope data-input-flow="sequential" data-no-swipe
    onFocusCapture={event => {
      if (!(event.target instanceof HTMLInputElement) || !event.target.matches('[data-set-input]')) {
        if (!(event.target instanceof Element) || !event.target.closest('.cf-input-navigation')) { current.current = null; setAction(null); }
        return;
      }
      current.current = event.target;
      const next = nextWorkoutInput(event.target);
      event.target.enterKeyHint = next ? 'next' : 'done';
      setAction(next ? 'next' : 'done');
    }}
    onBlurCapture={event => {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
      if (event.relatedTarget instanceof Element && event.relatedTarget.closest('.cf-input-navigation')) return;
      if (event.relatedTarget instanceof Element && event.relatedTarget.closest('.cf-input-navigation')) return;
      current.current = null; setAction(null);
    }}>
    {children}
    {action && createPortal(<div className="cf-input-navigation" style={viewport} data-flow-navigation={className}>
      <button type="button" className="btn-secondary px-3 py-1.5 text-xs"
        onPointerDown={event => {
          if (event.button !== 0) return;
          event.preventDefault();
          pointerHandled.current = true;
          if (current.current?.isConnected) advanceWorkoutInput(current.current);
        }}
        onClick={event => {
          if (!pointerHandled.current || event.detail === 0) {
            if (current.current?.isConnected) advanceWorkoutInput(current.current);
          }
          pointerHandled.current = false;
        }}>
        {action === 'next' ? 'Далее' : 'Готово'}
      </button>
    </div>, document.body)}
  </div>;
}
