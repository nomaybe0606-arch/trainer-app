import {cp,mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {transform} from 'esbuild';
// Preserve paths/import.meta and data assets; compile TS syntax rather than bundle the AI.
const target=resolve(process.argv[2]??'output/timeweb-m46/runtime');
await mkdir(target,{recursive:true});
for(const name of ['api','server/timeweb','src/lib','experiments/coachflow-ai/src','experiments/coachflow-ai/knowledge','experiments/coachflow-ai/data','supabase/migrations','vercel.json','package.json'])await cp(name,join(target,name),{recursive:true,filter:path=>!path.endsWith('.test.ts')});
async function compile(directory){for(const entry of await readdir(directory,{withFileTypes:true})){const path=join(directory,entry.name);if(entry.isDirectory())await compile(path);else if(entry.name.endsWith('.ts')){const result=await transform(await readFile(path,'utf8'),{loader:'ts',format:'esm',target:'node24',sourcemap:false});await writeFile(path,result.code);}}}
await compile(target);
console.log('Runtime compiled without bundling or changing asset paths.');
