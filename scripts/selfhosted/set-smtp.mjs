import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {Writable} from 'node:stream';
if(!process.stdin.isTTY)throw Error('Run this command in your own interactive terminal; do not paste the password into chat.');
const ssh='C:/Program Files/Git/usr/bin/ssh.exe';
const args=['-T','-i','C:/Dev/ssh/timeweb_coachflow','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','HostKeyAlgorithms=ssh-ed25519','root@85.198.103.95'];
const env={...process.env,SSH_AUTH_SOCK:'/tmp/coachmode-beget-agent.sock'};
async function call(command,input){return new Promise((ok,no)=>{const p=spawn(ssh,[...args,command],{env,stdio:['pipe','inherit','inherit'],windowsHide:true});p.on('error',no);p.on('close',code=>code===0?ok():no(Error('Server command failed; the password was not logged.')));p.stdin.on('error',()=>{});p.stdin.end(input);});}
await call('test -r /opt/coachmode/source/scripts/selfhosted/configure-smtp.py');
process.stdout.write('Пароль noreply@coachmode.ru (ввод скрыт): ');
const silent=new Writable({write(_chunk,_encoding,done){done();}});
const rl=createInterface({input:process.stdin,output:silent,terminal:true});
let secret,payload;
try{
 secret=await new Promise((ok,no)=>{rl.once('SIGINT',()=>no(Error('Cancelled')));rl.question('',ok);});rl.close();process.stdout.write('\n');
 if(!secret)throw Error('Password is empty');payload=Buffer.from(JSON.stringify({password:secret})+'\n','utf8');secret='';
 await call('python3 /opt/coachmode/source/scripts/selfhosted/configure-smtp.py',payload);
}finally{rl.close();secret='';payload?.fill(0);}
