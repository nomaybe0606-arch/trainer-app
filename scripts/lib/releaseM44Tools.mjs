import { execFileSync } from 'node:child_process';
export const TEST_REF='njoazsdgeehxvaieyodw',PRODUCTION_REF='hcmkxgdavtxeeekvucis';
const pwsh='C:/Users/Владик/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe';
export function management(operation){
 try{return JSON.parse(execFileSync(pwsh,['-NoProfile','-NonInteractive','-File','scripts/lib/releaseM44Gateway.ps1'],{input:JSON.stringify(operation),encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','pipe'],maxBuffer:50e6,timeout:60000}).replace(/^\uFEFF/,''));}
 catch(error){throw Error('M44 management operation failed: '+String(error.stderr??'').slice(0,180));}
}
export const readSchema=(ref,query)=>management({mode:'read',ref,query});
export const writeTest=query=>management({mode:'test-write',ref:TEST_REF,testApproved:true,query});
