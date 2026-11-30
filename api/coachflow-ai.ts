import type {IncomingMessage,ServerResponse} from 'node:http';
export const config={maxDuration:300};
export default async function handler(req:IncomingMessage,res:ServerResponse){
 if(process.env.AI_BETA_ENABLED!=='true'){res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.statusCode=200;res.end(JSON.stringify({enabled:false}));return;}
 const {betaHandler,productionBetaDependencies}=await import('../experiments/coachflow-ai/src/beta/server.ts');
 return betaHandler(productionBetaDependencies(process.env))(req,res);
}
