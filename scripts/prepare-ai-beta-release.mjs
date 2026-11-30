import {cpSync,mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
const target=resolve('output/coachflow-ai-beta/release/source');assert(!existsSync(target),'Do not overwrite a release workspace');mkdirSync(target,{recursive:true});
const files=['package.json','package-lock.json','index.html','vite.config.ts','vercel.json','tsconfig.json','tsconfig.app.json','tsconfig.node.json','tailwind.config.js','postcss.config.js','eslint.config.js'];
for(const name of files)cpSync(name,join(target,name));
for(const name of ['src','public','api','experiments/coachflow-ai/src','experiments/coachflow-ai/ui','experiments/coachflow-ai/knowledge'])cpSync(name,join(target,name),{recursive:true});
for(const name of ['experiments/coachflow-ai/tsconfig.json','experiments/coachflow-ai/data/timeweb-v01/system.txt','supabase/migrations/20260729120000_expand_standard_exercise_library_to_200.sql']){mkdirSync(resolve(target,name,'..'),{recursive:true});cpSync(name,join(target,name));}
mkdirSync(join(target,'.vercel'));const project=JSON.parse(readFileSync('output/m44-production-20261120/web-deploy/.vercel/project.json','utf8'));assert.equal(project.projectId,'prj_BhQKEUaYGOYau3H3GHG4uXuD5lZE');writeFileSync(join(target,'.vercel/project.json'),JSON.stringify(project));
// No .env, local keys, budgets, conversations, output, Android or database write scripts copied.
writeFileSync(resolve(target,'../workspace.json'),JSON.stringify({target,projectId:project.projectId,paidCalls:0,aiEnabled:false,productionDatabaseWrites:0},null,2));console.log(JSON.stringify({prepared:true,target,projectId:project.projectId}));
