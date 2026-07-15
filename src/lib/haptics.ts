/**
 * Single entry point for light tactile feedback.
 * A future Capacitor adapter can replace this implementation without changing callers.
 */
export function triggerLightHaptic() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(15);
    }
  } catch {
    // Haptics are optional and must never block the interaction.
  }
}
