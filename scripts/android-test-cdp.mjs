import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
export async function openTestCdp(){
 const adb='C:/Android/Sdk/platform-tools/adb.exe',serial='RZCW9056RRJ';
 const pid=execFileSync(adb,['-s',serial,'shell','pidof','com.coachflow.app.test'],{encoding:'utf8',windowsHide:true}).trim();
 if(!/^\d+$/.test(pid))throw new Error('Isolated Test app not running');
 execFileSync(adb,['-s',serial,'forward','tcp:48762','localabstract:webview_devtools_remote_'+pid],{stdio:'ignore',windowsHide:true});
 const pages=await (await fetch('http://127.0.0.1:48762/json/list',{signal:AbortSignal.timeout(8000)})).json();
 if(pages.length!==1||!pages[0].url.startsWith('https://localhost/'))throw new Error('Unexpected Test WebView target');
 const ws=new WebSocket(pages[0].webSocketDebuggerUrl);await new Promise((r,j)=>{const timer=setTimeout(()=>{ws.close();j(new Error('Test WebView is asleep or unavailable'));},8000);ws.onopen=()=>{clearTimeout(timer);r();};ws.onerror=()=>{clearTimeout(timer);j(new Error('Test WebView connection failed'));};});
 let id=0;const pending=new Map(),listeners=new Set();ws.onmessage=event=>{const m=JSON.parse(event.data);if(!m.id){for(const fn of listeners)fn(m);return;}const task=pending.get(m.id);if(!task)return;pending.delete(m.id);clearTimeout(task.timer);m.error?task.reject(new Error(JSON.stringify(m.error))):task.resolve(m.result);};
 const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>{pending.delete(n);reject(new Error('CDP timeout '+method));},30000);pending.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});
 return {call,onEvent:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},close:()=>ws.close(),evaluate:async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.text+': '+r.exceptionDetails.exception?.description);return r.result.value;}};
}
if(process.argv[1]?.endsWith('android-test-cdp.mjs')){
 const c=await openTestCdp();try{const expression=process.argv[2]?readFileSync(process.argv[2],'utf8'):'JSON.stringify({text:document.body.innerText,inputs:[...document.querySelectorAll("input")].map(x=>({type:x.type,placeholder:x.placeholder,name:x.name})),buttons:[...document.querySelectorAll("button")].map(x=>x.innerText)})';console.log(await c.evaluate(expression));}finally{c.close();}
}
