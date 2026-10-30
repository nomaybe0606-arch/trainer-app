import assert from 'node:assert/strict';
import {auditHarness} from './lib/systemsAuditHosted.mjs';
const h=auditHarness('bonus-notices-hosted');let failure;
try{
 const u=await h.account('bonus-notices');
 h.control(u,"UPDATE public.trainer_entitlements SET trial_ends_at=clock_timestamp()+interval '1 day' WHERE trainer_id="+h.quote(u.id)+"::uuid;INSERT INTO public.trainer_referral_wallets(trainer_id,remaining_seconds,accounted_at) VALUES("+h.quote(u.id)+"::uuid,864000,clock_timestamp())");
 h.check((await h.data(h.rpc('claim_trial_notice',u)))===null,'Queued bonus suppresses misleading Trial-to-Free warning');
 h.control(u,"UPDATE public.trainer_entitlements SET trial_ends_at=clock_timestamp()+interval '2 seconds' WHERE trainer_id="+h.quote(u.id)+'::uuid');
 await new Promise(r=>setTimeout(r,2400));
 h.check((await h.ent(u)).source==='referral'&&(await h.data(h.rpc('claim_trial_notice',u)))===null,'Active referral Pro does not announce a transition to Free');
 h.control(u,"UPDATE public.trainer_entitlements SET pro_source='billing',pro_valid_from=clock_timestamp(),pro_valid_until=clock_timestamp()+interval '1 day' WHERE trainer_id="+h.quote(u.id)+'::uuid');
 h.check((await h.data(h.rpc('claim_trial_notice',u)))===null,'Paid Pro suppresses ended-Free notice');
 h.control(u,"UPDATE public.trainer_entitlements SET pro_valid_until=clock_timestamp()+interval '2 seconds' WHERE trainer_id="+h.quote(u.id)+"::uuid;UPDATE public.trainer_referral_wallets SET remaining_seconds=0,accounted_at=clock_timestamp() WHERE trainer_id="+h.quote(u.id)+'::uuid');
 await new Promise(r=>setTimeout(r,2400));
 assert.equal((await h.ent(u)).plan,'free');h.check((await h.data(h.rpc('claim_trial_notice',u)))==='ended'&&(await h.data(h.rpc('claim_trial_notice',u)))===null,'After all rights expire Free notice is claimed exactly once');
}catch(e){failure={code:e.code??e.name,message:'Synthetic notice assertion failed'};}
finally{try{await h.cleanup()}catch(e){failure??={code:e.code??e.name,message:'Own fixture cleanup failed'}}h.report(failure?'FAIL':'PASS',{failure,trustedWalletFixtureOnly:true});if(failure)process.exitCode=1;}
