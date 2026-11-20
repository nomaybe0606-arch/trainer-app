import type { ReactNode } from 'react';
import { nextWorkoutInput } from '../lib/mobileBehavior';

/** Keep native Enter navigation without an additional on-screen keypad action. */
export default function WorkoutInputFlow({ children, className }: { children: ReactNode; className: string }) {
  return <div className={className} data-form-scope data-input-flow="sequential" data-no-swipe
    onFocusCapture={event => {
      if (event.target instanceof HTMLInputElement && event.target.matches('[data-set-input]')) {
        event.target.enterKeyHint = nextWorkoutInput(event.target) ? 'next' : 'done';
      }
    }}>
    {children}
  </div>;
}
