export function passwordRecoveryRedirect(currentUrl: string, native: boolean, webAppUrl?: string) {
  // A recovery email cannot return to the APK's https://localhost origin.
  // Recovery completes in the already-existing hosted web flow; no deep-link setup.
  const url = new URL(native ? (webAppUrl || 'https://trainer-app-umber.vercel.app/') : currentUrl);
  if (native && url.protocol !== 'https:') throw new Error('Native recovery requires an HTTPS web URL');
  url.search = '';
  url.hash = '';
  url.searchParams.set('password-recovery', '1');
  return url.toString();
}
