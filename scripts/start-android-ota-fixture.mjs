import {randomBytes} from 'node:crypto';import {writeFileSync} from 'node:fs';
import {openTestCdp} from './android-test-cdp.mjs';
import {identityGate,apiKeys,sql,quote,request,must} from './pro-trial-hosted-tools.mjs';
identityGate();const keys=apiKeys(),tag='android-'+randomBytes(6).toString('hex'),email=`cf-trial-${tag}@example.com`,password=randomBytes(24).toString('base64url')+'aA1!';
const c=await openTestCdp();try{
 const values=['OTA Android',tag,email,password,password];
 await c.evaluate(`(()=>{const inputs=[...document.querySelectorAll('input:not([type=checkbox])')];if(inputs.length!==5)throw new Error('Not registration');const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;${JSON.stringify(values)}.forEach((v,i)=>{setter.call(inputs[i],v);inputs[i].dispatchEvent(new Event('input',{bubbles:true}));});document.querySelector('input[type=checkbox]').click();return true;})()`);
 await c.evaluate(`document.querySelector('form').requestSubmit();true`);
 let id;for(let n=0;n<15;n++){await new Promise(r=>setTimeout(r,1000));const state=await c.evaluate(`(()=>{const s=JSON.parse(localStorage.getItem('coachflowTestAuthSession')||'null');return {id:s?.user?.id,text:document.body.innerText.slice(0,200)};})()`);if(state.id){id=state.id;break;}}
 if(!id)throw new Error('Native public signup did not produce test session');
 const row=sql(`SELECT id,raw_user_meta_data AS metadata FROM auth.users WHERE id=${quote(id)}::uuid AND email=${quote(email)} AND raw_user_meta_data->>'first_name'='OTA Android'`)[0];if(!row)throw new Error('New native fixture identity mismatch');
 must(await request(keys,'/auth/v1/admin/users/'+id,{admin:true,method:'PUT',body:{user_metadata:{...row.metadata,coachflow_trial_test_run:tag}}}),'Tag own UI-created fixture');
 writeFileSync('output/android-ota/native-fixture.json',JSON.stringify({id,tag,email,password,created_at:new Date().toISOString()},null,2));
 console.log(JSON.stringify({public_native_registration:'PASS',fixture_tagged:true,text:await c.evaluate('document.body.innerText')}));
}finally{c.close();}
