// Product version changes only by the owner's explicit release decision.
export const APP_VERSION = '1.0';
// Compiled into the loaded JavaScript; never replace it with the server probe.
export const LOADED_BUILD_ID = typeof __COACHFLOW_BUILD_ID__ === 'string' ? __COACHFLOW_BUILD_ID__ : 'development';
export const shortBuildId = (buildId: string) => buildId.slice(0, 8);

export async function readServiceWorkerState(serviceWorker?: Pick<ServiceWorkerContainer, 'controller' | 'getRegistration'>) {
  if (!serviceWorker) return 'unavailable' as const;
  try {
    if (serviceWorker.controller || await serviceWorker.getRegistration()) return 'present' as const;
    return 'none' as const;
  } catch { return 'unknown' as const; }
}
