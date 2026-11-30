import {prepareManualProposal,activateManualBudget} from './runtime.ts';
const [action,...args]=process.argv.slice(2);
if(action==='prepare'){const p=await prepareManualProposal();console.log(JSON.stringify({paidCalls:0,approved:false,planHash:p.planHash,policy:p.policy,proposal:'output/coachflow-ai-luna-mvp/manual-proposal.json'},null,2));}
else if(action==='activate'){const prefix='--approved-plan-hash=',hash=args.find(a=>a.startsWith(prefix))?.slice(prefix.length);if(!hash)throw Error('Explicit approved plan hash required');console.log(JSON.stringify(await activateManualBudget(hash,process.env),null,2));}
else throw Error('Use prepare or activate; activation requires separate owner budget approval. No model call is performed by this CLI.');
