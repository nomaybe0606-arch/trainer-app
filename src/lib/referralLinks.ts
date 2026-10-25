const pendingKey = 'coachflowPendingReferral:v1';
export function normalizeReferralCode(value: string) {
  const code = value.trim().toUpperCase();
  return /^[A-F0-9]{12}$/.test(code) ? code : null;
}
export function codeFromReferralUrl(value: string) {
  try {
    const url = new URL(value);
    const path = url.pathname.match(/^\/r\/([A-Fa-f0-9]{12})\/?$/);
    return normalizeReferralCode(path?.[1] ?? url.searchParams.get('ref') ?? '');
  } catch { return null; }
}
export function rememberReferral(code: string | null, storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage) {
  try { if (code) storage.setItem(pendingKey, code); else storage.removeItem(pendingKey); } catch { /* Manual code remains available without browser storage. */ }
}
export function pendingReferral(storage: Pick<Storage, 'getItem'> = localStorage) {
  try { return normalizeReferralCode(storage.getItem(pendingKey) ?? ''); } catch { return null; }
}
export function captureReferralLocation() {
  const code = codeFromReferralUrl(window.location.href);
  if (code) rememberReferral(code);
  return code;
}
export function referralPublicUrl(code: string, configured: string | undefined, webOrigin: string, native: boolean) {
  if (!normalizeReferralCode(code)) return null;
  try {
    const base = new URL(configured || (native ? '' : webOrigin));
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password
      || /^(localhost|127\.|\[::1\])/.test(base.hostname) || base.hostname.endsWith('.local')
      || (base.protocol !== 'https:' && !import.meta.env?.DEV)) return null;
    return new URL('/r/' + normalizeReferralCode(code), base).href;
  } catch { return null; }
}
