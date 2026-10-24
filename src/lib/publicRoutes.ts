export const PUBLIC_ROUTES = ['/', '/pricing', '/offer', '/privacy', '/contacts'] as const;

export type PublicRoute = typeof PUBLIC_ROUTES[number];

export const normalizePublicPath = (pathname: string): string => {
  if (pathname === '/') return pathname;
  return pathname.replace(/\/+$/, '') || '/';
};

export const resolvePublicRoute = (pathname: string): PublicRoute | null => {
  const normalized = normalizePublicPath(pathname);
  return PUBLIC_ROUTES.find(route => route === normalized) ?? null;
};

export const resolveStandalonePublicRoute = (pathname: string): Exclude<PublicRoute, '/'> | null => {
  const route = resolvePublicRoute(pathname);
  return route && route !== '/' ? route : null;
};
