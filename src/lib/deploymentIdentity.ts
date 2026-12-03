/** Cloud IDs remain compatible; a self-hosted Android build must pin an explicit identity. */
export function supabaseEnvironmentId(url:string,configured?:string){
 if(configured){if(!/^[a-z0-9][a-z0-9-]{2,62}$/.test(configured))throw Error('Invalid Supabase environment identity');return configured;}
 const host=new URL(url).hostname;
 if(!host.endsWith('.supabase.co'))throw Error('Self-hosted Android requires VITE_SUPABASE_PROJECT_ID');
 return host.split('.')[0];
}
