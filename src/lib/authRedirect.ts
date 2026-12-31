const CANONICAL_AUTH_APP = 'https://coachmode.ru/app';
function authAppUrl(currentUrl: string, native: boolean, webAppUrl?: string) {
  // Native / old deployment addresses must never receive production email links.
  if(native && webAppUrl && new URL(webAppUrl).protocol!=='https:')throw Error('Native recovery requires an HTTPS web URL');
  const current=new URL(currentUrl);
  const local=!native && ['127.0.0.1','localhost','[::1]'].includes(current.hostname);
  return new URL(local?'/app':CANONICAL_AUTH_APP, local?current.origin:undefined);
}
export function emailConfirmationRedirect(currentUrl:string,native:boolean,webAppUrl?:string){return authAppUrl(currentUrl,native,webAppUrl).toString();}
export function passwordRecoveryRedirect(currentUrl:string,native:boolean,webAppUrl?:string){
  const url=authAppUrl(currentUrl,native,webAppUrl);url.searchParams.set('password-recovery','1');return url.toString();
}
