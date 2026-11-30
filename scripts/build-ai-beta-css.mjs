import fs from 'node:fs';
import postcss from 'postcss';
const root=postcss.parse(fs.readFileSync('experiments/coachflow-ai/ui/chat.css','utf8'));
root.walkRules(rule=>{if(rule.parent.type==='atrule'&&/keyframes$/.test(rule.parent.name))return;
 const selectors=rule.selectors.filter(s=>!['html','body','#root'].includes(s));
 if(!selectors.length){rule.remove();return;}
 rule.selectors=selectors.map(s=>'.cf-ai-beta '+s);
});
root.walkDecls('color',decl=>{if(/^#[a-f0-9]{6}$/i.test(decl.value)){const n=parseInt(decl.value.slice(1),16),l=((n>>16)*.2126+((n>>8)&255)*.7152+(n&255)*.0722)/255;if(l>.5&&!decl.parent.selector?.includes('.ai-error')&&!decl.parent.selector?.includes('.ai-success'))decl.value='var(--ai-beta-text)';}});
const overrides=`
.cf-ai-beta{--ai-beta-text:#30323a;color:var(--ai-beta-text);font-family:inherit}
.dark .cf-ai-beta{--ai-beta-text:#e6ddd3}
.cf-ai-beta .ai-mode-full{position:fixed;inset:calc(var(--cf-safe-top,0px) + var(--ai-viewport-offset-top,0px)) 0 auto;z-index:45;max-width:100%;height:calc(var(--ai-viewport-height,100dvh) - var(--cf-safe-top,0px) - var(--cf-nav-height,64px) - var(--cf-nav-offset,8px));grid-column:auto}
.cf-ai-beta .ai-mode-mini{position:fixed;z-index:65;bottom:calc(var(--cf-nav-height,64px) + var(--cf-nav-offset,8px) + 12px);max-height:calc(var(--ai-viewport-height,100dvh) - var(--cf-nav-height,64px) - 44px);right:max(12px,calc((100vw - 1100px)/2));width:min(430px,calc(100vw - 24px))}
.cf-ai-beta .ai-pet{bottom:calc(var(--cf-nav-height,64px) + var(--cf-nav-offset,8px) + 14px);right:max(14px,calc((100vw - 1100px)/2));z-index:44}
.cf-ai-beta .ai-beta-banner{padding:8px 14px;font-size:11px;color:var(--ai-beta-text);background:var(--cf-selected);border-bottom:1px solid var(--cf-divider);flex-shrink:0}
.cf-ai-beta .ai-assistant[hidden]{display:none}
.cf-ai-beta .ai-warning,.cf-ai-beta .ai-attention{color:#9a6700!important}
.dark .cf-ai-beta .ai-warning,.dark .cf-ai-beta .ai-attention{color:#e0ba80!important}
.cf-ai-beta .ai-beta-preview{position:fixed;inset:10%;z-index:100;overflow:auto;background:var(--cf-surface);border:1px solid var(--cf-divider);border-radius:20px;padding:20px;box-shadow:0 0 0 100vmax #0008}
.cf-ai-beta .ai-beta-preview .ai-program-footer{display:none}
@media(max-width:760px){.cf-ai-beta .ai-header{padding:12px;gap:7px}.cf-ai-beta .ai-heading h1{font-size:15px}.cf-ai-beta .ai-beta-preview{inset:5% 12px}}
`;
const css='/* Generated scoped styles. npm run ai:beta:css; never import global prototype CSS in production. */\n'+root.toString()+overrides;
const path='src/ai/assistant.css';if(process.argv.includes('--check')){if(fs.readFileSync(path,'utf8')!==css)throw Error('Regenerate scoped AI beta CSS');}else{fs.mkdirSync('src/ai',{recursive:true});fs.writeFileSync(path,css);}
