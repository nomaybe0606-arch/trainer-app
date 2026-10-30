import{auditHarness}from'./lib/systemsAuditHosted.mjs';
const h=auditHarness('referral-client-lifecycle-hosted');let failure;
try{
 const owner=await h.account('client-owner'),child=await h.account('client-child',(await h.dash(owner)).code),c=await h.client(child);
 const progress=async()=>(await h.dash(owner)).items[0].progress;
 h.check((await progress()).clients===1,'First distinct client contributes one referral event');
 await h.data(h.rest('clients?id=eq.'+c,child,{method:'PATCH',body:{first_name:'Renamed synthetic'}}));
 h.check((await progress()).clients===1,'Renaming the same client cannot manufacture a second client event');
 h.check((await h.rest('clients?id=eq.'+c,child,{method:'DELETE'})).status===403,'Raw API cannot physically delete/recreate a client to reset its event');
 await h.data(h.rpc('archive_my_client',child,{p_client_id:c}));
 h.check((await progress()).clients===1,'Archiving retains the server fact that this client was created');
 await h.client(child);h.check((await progress()).clients===2,'Second distinct created client meets client condition without an early reward');
 h.control(child,'DELETE FROM public.clients WHERE id='+h.quote(c)+'::uuid AND trainer_id='+h.quote(child.id)+'::uuid');
 h.check((await progress()).clients===2,'Administrative deletion of owned fixture preserves immutable client-event tombstone');
 h.check(h.sql('SELECT count(*)::int n FROM public.referral_reward_ledger WHERE trainer_id='+h.quote(owner.id)+'::uuid')[0].n===0,'Client events alone never mint a ten-day reward');
}catch(e){failure={code:e.code??e.name,message:'Synthetic client lifecycle check failed'};}
finally{try{await h.cleanup()}catch(e){failure??={code:e.code??e.name,message:'Own fixture cleanup failed'}}h.report(failure?'FAIL':'PASS',{failure,administrativeDeleteOnlyOwnFixture:true});if(failure)process.exitCode=1;}
