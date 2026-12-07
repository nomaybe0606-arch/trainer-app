import {isIP} from 'node:net';
import {spawn} from 'node:child_process';
const [action,ip,hoursText='8']=process.argv.slice(2),hours=Number(hoursText);
if(!['grant','revoke'].includes(action)||isIP(ip)!==4||!Number.isInteger(hours)||hours<1||hours>24)throw Error('Используйте: node scripts/selfhosted/acceptance-access.mjs grant ПУБЛИЧНЫЙ_IP [1–24 часа] или revoke ПУБЛИЧНЫЙ_IP');
await new Promise((ok,no)=>{
 const p=spawn('C:/Program Files/Git/usr/bin/ssh.exe',['-T','-i','C:/Dev/ssh/timeweb_coachflow','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','HostKeyAlgorithms=ssh-ed25519','root@85.198.103.95','python3 /opt/coachmode/production-ready/access-window.py '+action],{env:{...process.env,SSH_AUTH_SOCK:'/tmp/coachmode-beget-agent.sock'},windowsHide:true,stdio:['pipe','inherit','inherit']});
 p.on('error',no);p.on('close',code=>code===0?ok():no(Error('Не удалось изменить доступ. Проверьте подключение SSH; пароль в чат не нужен.')));p.stdin.end(JSON.stringify({ip,hours}));
});
