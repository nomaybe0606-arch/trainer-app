import {MvpLunaRuntime} from './luna/runtime.ts';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {LocalMvp} from './service.ts';
import {localMvpMiddleware} from './http.ts';
import {TEST_PRICES} from './credits.ts';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const prices={...TEST_PRICES};for(const k of Object.keys(prices) as Array<keyof typeof prices>){const v=process.env['LOCAL_AI_CREDITS_'+k.toUpperCase()];if(v!==undefined)prices[k]=Number(v);}
const luna=new MvpLunaRuntime(process.env);
const app=await LocalMvp.create({luna,file:process.env.LOCAL_AI_TEST_RUN==='1'?null:resolve(root,'output/coachflow-ai-mvp/local-store.json'),usageFile:resolve(root,'output/coachflow-ai-mvp/mock-usage.jsonl'),prices});
if(process.env.LOCAL_AI_DEFAULT_PROVIDER==='luna')await app.selectProvider({trainerId:'demo-trainer',subject:'local-startup'},'luna');
const server=await createServer({configFile:false,root,envDir:resolve(root,'output/coachflow-ai-mvp/no-env'),
 cacheDir:'node_modules/.vite-ai-local',optimizeDeps:{entries:['experiments/coachflow-ai/ui/main.tsx'],include:['react','react-dom/client','react/jsx-runtime','lucide-react']},
 server:{host:'127.0.0.1',port:5181,strictPort:true,watch:{ignored:['**/output/**','**/android/**']}},plugins:[react(),{name:'coachflow-local-ai-only',configureServer(s){s.middlewares.use(localMvpMiddleware(app));},
 transformIndexHtml:{order:'pre',handler(){return '<!doctype html><html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#171410"><title>CoachMode AI · локальный MVP</title></head><body><div id="root"></div><script type="module" src="/experiments/coachflow-ai/ui/main.tsx"></script></body></html>';}}}]});
await server.listen();console.log('CoachMode AI local MVP: http://127.0.0.1:5181 — synthetic data only; Mock/Luna selector, paid calls locked without explicit server authorization.');

export {server};
