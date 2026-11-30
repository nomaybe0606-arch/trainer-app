export interface VerifiedBetaUser {id:string;email?:string;email_confirmed_at?:string|null}
export function betaEnabled(env:Readonly<Record<string,string|undefined>>){return env.AI_BETA_ENABLED==='true';}
export function assertBetaOwner(user:VerifiedBetaUser|null,env:Readonly<Record<string,string|undefined>>){
 if(!betaEnabled(env)||!user||!user.email_confirmed_at||!env.AI_BETA_OWNER_ID||!env.AI_BETA_OWNER_EMAIL||user.id!==env.AI_BETA_OWNER_ID||user.email?.trim().toLowerCase()!==env.AI_BETA_OWNER_EMAIL.trim().toLowerCase())throw Error('Beta access denied');
 return{userId:user.id};
}
export function assertSyntheticScreen(value:unknown){if(value===undefined)return;const c=value as Record<string,unknown>;if(!c||typeof c!=='object'||Object.keys(c).some(k=>!['screen','date','time','clientId','workoutId'].includes(k)))throw Error('Invalid beta screen');
 // No actual production client/workout identifiers may enter the experimental context.
 if(c.clientId!==undefined&&!/^demo-client-[a-z]+$/.test(String(c.clientId))||c.workoutId!==undefined)throw Error('Real screen data is not authorized for AI');
}
