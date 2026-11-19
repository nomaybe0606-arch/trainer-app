import { useRef, useState, type ReactNode } from 'react';
import { advanceWorkoutInput, nextWorkoutInput } from '../lib/mobileBehavior';

/** iOS numeric keypads may omit Return despite enterkeyhint. Keep a touch action. */
export default function WorkoutInputFlow({ children, className }: { children: ReactNode; className: string }) {
  const current = useRef<HTMLInputElement | null>(null);
  const [action, setAction] = useState<'next' | 'done' | null>(null);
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
      current.current = null; setAction(null);
    }}>
    {children}
    {action && <div className="cf-input-navigation">
      <button type="button" className="btn-secondary px-3 py-1.5 text-xs"
        onPointerDown={event => event.preventDefault()}
        onClick={() => { if (current.current?.isConnected) advanceWorkoutInput(current.current); }}>
        {action === 'next' ? 'Далее' : 'Готово'}
      </button>
    </div>}
  </div>;
}
