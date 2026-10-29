import{execFileSync}from'node:child_process';import{quote}from'../pro-trial-hosted-tools.mjs';export * from '../pro-trial-hosted-tools.mjs';
// Explicit Test-only management SQL. Avoid per-query cli_login role renewal.
const PWSH='C:/Users/Владик/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe';
export function sql(query){const out=execFileSync(PWSH,['-NoProfile','-NonInteractive','-File','scripts/lib/hostedM41Test.ps1'],{input:String(query),encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','pipe'],maxBuffer:15e6,timeout:60000});return JSON.parse(out.replace(/^\uFEFF/,''))}
export function assertOwn(u,tag){const r=sql('SELECT id FROM auth.users WHERE id='+quote(u.id)+'::uuid AND raw_user_meta_data->>\'coachflow_trial_test_run\'='+quote(tag));if(r.length!==1)throw Error('Mutation scope is not an owned fixture')}
