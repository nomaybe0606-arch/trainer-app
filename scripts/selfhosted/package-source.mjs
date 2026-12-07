import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile,copyFile,readdir,stat} from 'node:fs/promises';
import {resolve,dirname,join,relative,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';

// Explicit source allowlist: never upload output/, local envs, git or user archives.
const root=resolve(import.meta.dirname,'../..');
const target=resolve(process.argv[2]??'output/beget-20261206/source');
const rel=relative(join(root,'output'),target);
if(rel.startsWith('..')||isAbsolute(rel)||resolve(target)===root||!rel)throw Error('Use a new directory within output/');
try{await stat(target);throw Error('Refusing to overwrite an existing source package');}catch(e){if(e.code!=='ENOENT')throw e;}
const roots=['src/','public/','api/','server/timeweb/','server/billing/','deploy/timeweb/','scripts/timeweb/','supabase/migrations/','supabase/timeweb/','supabase/billing/','experiments/coachflow-ai/src/','experiments/coachflow-ai/ui/','experiments/coachflow-ai/knowledge/'];
const exact=new Set(['package.json','package-lock.json','index.html','vite.config.ts','vercel.json','tsconfig.json','tsconfig.app.json','tsconfig.node.json','tailwind.config.js','postcss.config.js','eslint.config.js','.dockerignore','scripts/lib/migrations.mjs','experiments/coachflow-ai/node-loader.mjs','experiments/coachflow-ai/tsconfig.json','experiments/coachflow-ai/data/timeweb-v01/system.txt']);
const tracked=execFileSync('git',['ls-files','-z'],{cwd:root}).toString().split('\0').filter(Boolean);
const files=tracked.filter(p=>(exact.has(p)||roots.some(r=>p.startsWith(r)))&&!p.endsWith('.test.ts')&&!p.split('/').some(s=>s==='runtime'||s==='backups'||s.startsWith('.env')&&!s.endsWith('.example')));
async function local(directory){for(const e of await readdir(join(root,directory),{withFileTypes:true})){const p=directory+'/'+e.name;if(e.isDirectory())await local(p);else files.push(p);}}
await local('deploy/selfhosted');await local('scripts/selfhosted');
const manifest=[];
for(const p of [...new Set(files)].sort()){
 const bytes=await readFile(join(root,p));
 if(/\.(ts|tsx|js|mjs|json|ya?ml|sh|txt|md|sql|py|html)$/.test(p)&&(/-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----/.test(bytes.toString())||/\bsk-[A-Za-z0-9]{24,}\b/.test(bytes.toString())))throw Error('Possible secret in source: '+p);
 await mkdir(dirname(join(target,p)),{recursive:true});await copyFile(join(root,p),join(target,p));
 manifest.push({path:p,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
await writeFile(target+'-manifest.json',JSON.stringify({baselineCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:root}).toString().trim(),dirtyWorkingTree:Boolean(execFileSync('git',['status','--porcelain'],{cwd:root}).toString().trim()),files:manifest},null,2));
console.log(JSON.stringify({directory:target,files:manifest.length,bytes:manifest.reduce((n,f)=>n+f.bytes,0),secretsIncluded:false}));
