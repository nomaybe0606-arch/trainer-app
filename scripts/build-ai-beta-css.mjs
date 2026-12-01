import fs from 'node:fs';
import postcss from 'postcss';
const root=postcss.parse(fs.readFileSync('experiments/coachflow-ai/ui/chat.css','utf8'));
root.walkRules(rule=>{if(rule.parent.type==='atrule'&&/keyframes$/.test(rule.parent.name))return;
 const selectors=rule.selectors.filter(s=>!['html','body','#root'].includes(s));
 if(!selectors.length){rule.remove();return;}
 rule.selectors=selectors.map(s=>'.cf-ai-beta '+s);
});
root.walkDecls(decl=>{const token=decl.prop==='color'?'var(--ai-beta-text)':/border|shadow/.test(decl.prop)?'var(--cf-divider)':'var(--cf-surface)';decl.value=decl.value.replace(/#[a-f0-9]{3,8}\b/gi,token).replace(/rgba?\(\s*[\d.][^)]*\)/gi,token);});
const overrides=`
.cf-ai-beta{--ai-beta-text:rgb(var(--cf-primary-900));--ai-nav-clearance:calc(var(--cf-nav-height,64px) + var(--cf-nav-offset,8px));color:var(--ai-beta-text);font-family:inherit}
.dark .cf-ai-beta{--ai-beta-text:rgb(var(--cf-primary-100))}
.cf-ai-beta .ai-mode-full{position:fixed;inset:calc(var(--cf-safe-top,0px) + var(--ai-viewport-offset-top,0px)) 0 auto;z-index:45;max-width:100%;height:calc(var(--ai-viewport-height,100dvh) - var(--cf-safe-top,0px) - var(--cf-nav-height,64px) - var(--cf-nav-offset,8px));grid-column:auto}
.cf-ai-beta .ai-mode-mini{position:fixed;z-index:65;bottom:calc(var(--cf-nav-height,64px) + var(--cf-nav-offset,8px) + 12px);max-height:calc(var(--ai-viewport-height,100dvh) - var(--cf-nav-height,64px) - 44px);right:max(12px,calc((100vw - 1100px)/2));width:min(430px,calc(100vw - 24px))}
.cf-ai-beta .ai-pet{bottom:calc(var(--cf-nav-height,64px) + var(--cf-nav-offset,8px) + 14px);right:max(14px,calc((100vw - 1100px)/2));z-index:44}
.cf-ai-beta .ai-beta-banner{padding:8px 14px;font-size:11px;color:var(--ai-beta-text);background:var(--cf-selected);border-bottom:1px solid var(--cf-divider);flex-shrink:0}
.cf-ai-beta .ai-assistant[hidden]{display:none}
.cf-ai-beta .ai-warning,.cf-ai-beta .ai-attention{color:var(--cf-accent-strong)!important;background:var(--cf-selected)}
.dark .cf-ai-beta .ai-warning,.dark .cf-ai-beta .ai-attention{color:rgb(var(--cf-primary-200))!important}
.cf-ai-beta .ai-beta-preview{position:fixed;inset:10%;z-index:100;overflow:auto;background:var(--cf-surface);border:1px solid var(--cf-divider);border-radius:20px;padding:20px;box-shadow:0 0 0 100vmax #0008}
.cf-ai-beta .ai-beta-preview .ai-program-footer{display:none}
@media(max-width:760px){.cf-ai-beta .ai-header{padding:12px;gap:7px}.cf-ai-beta .ai-heading h1{font-size:15px}.cf-ai-beta .ai-beta-preview{inset:5% 12px}}
.cf-ai-beta .ai-heading p{display:none}
.cf-ai-beta .ai-pet{color:var(--cf-accent);border-color:var(--cf-border-accent);background:var(--cf-surface)}
.cf-ai-beta .ai-heading svg,.cf-ai-beta .ai-program-compact>header>svg,.cf-ai-beta .ai-credit-pill{color:var(--cf-accent)}
.cf-ai-beta .ai-send,.cf-ai-beta .ai-primary{background:rgb(var(--cf-primary-600));color:var(--cf-surface)}
.dark .cf-ai-beta .ai-send,.dark .cf-ai-beta .ai-primary{background:rgb(var(--cf-primary-200));color:var(--cf-canvas)}
.cf-ai-beta .ai-composer-box:focus-within{border-color:var(--cf-accent)}
.cf-ai-beta :is(input,textarea,select,button):focus-visible{outline:2px solid var(--cf-accent);outline-offset:2px}
.cf-ai-beta .ai-context :is(input,select){color-scheme:light}
.dark .cf-ai-beta .ai-context :is(input,select){color-scheme:dark}
.cf-ai-beta .ai-header{padding:10px 12px;flex-shrink:0;gap:4px}
.cf-ai-beta .ai-beta-banner{margin:0;padding:4px 12px;font-size:10px;line-height:1.4}
.cf-ai-beta .ai-context{margin:0;padding:5px 12px;font-size:11px;flex-shrink:0;max-height:150px;overflow:auto}
.cf-ai-beta .ai-context summary{cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cf-ai-beta .ai-context-selectors{margin-top:5px}
.cf-ai-beta .ai-log{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.cf-ai-beta .ai-welcome{margin:22px auto}.cf-ai-beta .ai-welcome h2{font-size:25px}
.cf-ai-beta .ai-composer{flex-shrink:0;padding:8px 12px calc(8px + var(--cf-safe-bottom,0px));background:var(--cf-canvas)}
.cf-ai-beta .ai-composer textarea{font-size:16px;min-height:36px;max-height:110px;overflow:auto}
.cf-ai-beta .ai-composer-help{margin:4px 0 0;font-size:10px}.cf-ai-beta .ai-composer-help p{margin:5px 0}
.cf-ai-beta .ai-send,.cf-ai-beta .ai-primary{background:rgb(var(--cf-primary-600));color:var(--cf-surface)}
.dark .cf-ai-beta .ai-send,.dark .cf-ai-beta .ai-primary{background:rgb(var(--cf-primary-300));color:var(--cf-canvas)}
.cf-ai-beta .ai-heading svg,.cf-ai-beta .ai-credit-pill,.cf-ai-beta .ai-pet,.cf-ai-beta .ai-link,.cf-ai-beta .ai-welcome-icon,.cf-ai-beta .ai-program-compact>header>svg{color:var(--cf-accent)}
.cf-ai-beta .ai-pet{border-color:var(--cf-border-accent)}
.cf-ai-beta .ai-composer-box:focus-within{border-color:var(--cf-border-accent);box-shadow:0 0 0 2px var(--cf-selected)}
.cf-ai-beta .ai-mode-full{left:50%;right:auto;transform:translateX(-50%);width:min(100%,640px);top:calc(var(--ai-viewport-offset-top,0px) + var(--cf-safe-top,0px));height:calc(var(--ai-viewport-height,100dvh) - var(--cf-safe-top,0px) - var(--ai-nav-clearance));overflow:hidden}
.cf-ai-beta .ai-mode-mini{--ai-panel-height:min(620px,calc(var(--ai-viewport-height,100dvh) - var(--cf-safe-top,0px) - var(--ai-nav-clearance) - 24px));bottom:auto;top:calc(var(--ai-viewport-offset-top,0px) + var(--ai-viewport-height,100dvh) - var(--ai-panel-height) - var(--ai-nav-clearance) - 12px);height:var(--ai-panel-height);max-height:none}
html[data-cf-ai-keyboard=true] .cf-nav{visibility:hidden;pointer-events:none}
html[data-cf-ai-keyboard=true] .cf-ai-beta{--ai-nav-clearance:0px}
html[data-cf-ai-keyboard=true] .cf-ai-beta .ai-composer{padding-bottom:8px}
.cf-ai-beta .ai-beta-notice{margin:0;padding:4px 12px;font-size:10px;background:var(--cf-selected);flex-shrink:0}
.cf-ai-beta .ai-beta-notice p{font-size:11px}
.cf-ai-beta .ai-pet{color:var(--cf-accent);border-color:var(--cf-border-accent)}
.cf-ai-beta .ai-heading svg,.cf-ai-beta .ai-welcome-icon,.cf-ai-beta .ai-link{color:var(--cf-accent)}
.cf-ai-beta .ai-send,.cf-ai-beta .ai-primary{background:rgb(var(--cf-primary-600));color:var(--cf-surface)}
.dark .cf-ai-beta .ai-send,.dark .cf-ai-beta .ai-primary{background:rgb(var(--cf-primary-300));color:var(--cf-canvas)}
.cf-ai-beta .ai-composer-box:focus-within{border-color:var(--cf-accent)}
.cf-ai-beta :is(button,input,textarea,select):focus-visible{outline:2px solid var(--cf-accent);outline-offset:2px}
.cf-ai-beta .ai-composer-help{margin:4px 0 0;font-size:10px;line-height:1.4;flex-shrink:0}
.cf-ai-beta .ai-composer{padding:8px 12px calc(8px + var(--cf-safe-bottom,0px));flex-shrink:0}
.cf-ai-beta .ai-log{overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;min-height:0;flex:1}
.cf-ai-beta .ai-composer textarea{font-size:16px;min-height:36px;max-height:120px}
.cf-ai-beta .ai-welcome{max-width:380px;margin:32px auto;padding:16px;text-align:center}
.cf-ai-beta .ai-welcome-icon{width:42px;height:42px;margin:0 auto 14px;border-radius:13px;background:var(--cf-selected);color:var(--cf-accent)}
.cf-ai-beta .ai-welcome p{font-size:14px;line-height:1.6;color:var(--ai-beta-text)}
.cf-ai-beta .ai-composer-help{font-size:12px;max-height:min(220px,calc(var(--ai-viewport-height,100dvh) * .32));overflow:auto}
.cf-ai-beta .ai-composer-help summary{cursor:pointer;color:var(--ai-beta-text)}
.cf-ai-beta .ai-composer-help :is(p,li){font-size:12px;line-height:1.5}
.cf-ai-beta .ai-composer-box{align-items:flex-end}
.cf-ai-beta .ai-credit-pill{font-size:12px;color:var(--cf-accent-strong)}
.dark .cf-ai-beta .ai-credit-pill{color:rgb(var(--cf-primary-200))}
`;
const css=('/* Generated scoped styles. npm run ai:beta:css; never import global prototype CSS in production. */\n'+root.toString()+overrides).replace(/\r\n/g,'\n');
const path='src/ai/assistant.css';if(process.argv.includes('--check')){if(fs.readFileSync(path,'utf8').replace(/\r\n/g,'\n')!==css)throw Error('Regenerate scoped AI beta CSS');}else{fs.mkdirSync('src/ai',{recursive:true});fs.writeFileSync(path,css);}
