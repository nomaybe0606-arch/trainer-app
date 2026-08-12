import { cancelPressFeedback } from './pressFeedback';

/**
 * Single entry point for light tactile feedback.
 * A future Capacitor adapter can replace this implementation without changing callers.
 */
export function triggerLightHaptic() {
  cancelPressFeedback();
  console.debug('[haptics] triggerLightHaptic() called');
  try {
    const isSupported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    console.debug('[haptics] navigator.vibrate support:', isSupported);
    if (isSupported) {
      console.debug('[haptics] calling navigator.vibrate', { durationMs: 15, isRequested10msCall: false });
      const result = navigator.vibrate(15);
      console.debug('[haptics] navigator.vibrate result:', result);
    }
  } catch (error) {
    console.error('[haptics] navigator.vibrate error:', error);
    // Haptics are optional and must never block the interaction.
  }
}
