import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';

const baseline='492d89d';
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const before=file=>{
 let text=execFileSync('git',['show',baseline+':'+file],{encoding:'utf8'}).replace(/\r\n/g,'\n').replace(/\bCoachMate\b/g,'CoachMode');
 if(['src/components/LoginScreen.tsx','src/components/RegisterScreen.tsx'].includes(file)){
  text="import BrandLogo from './BrandLogo';\n"+text.replace('Dumbbell, ','').replace(', Dumbbell','');
  text=text.replace(/<div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-600 flex items-center justify-center mb-6">\s*<Dumbbell className="w-8 h-8 text-white" \/>\s*<\/div>/,'<BrandLogo className="mb-6 h-16 w-16" />');
 }
 if(file==='src/components/PublicSite.tsx')text="import BrandLogo from './BrandLogo';\n"+text.replace(/<span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-600 text-white">\s*<Dumbbell className="h-5 w-5" aria-hidden="true" \/>\s*<\/span>/,'<BrandLogo className="h-9 w-9" />');
 return text;
};
const parse=(file,text)=>ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
const printer=ts.createPrinter({newLine:ts.NewLineKind.LineFeed});
const checks=[];
function check(name,run){run();checks.push(name);}

function withoutClasses(file,text){
 const source=parse(file,text);
 const result=ts.transform(source,[context=>{
  const visit=node=>ts.isJsxAttributes(node)
   ? ts.factory.updateJsxAttributes(node,node.properties.filter(p=>!ts.isJsxAttribute(p)||p.name.getText(source)!=='className'))
   : ts.visitEachChild(node,visit,context);
  return root=>ts.visitNode(root,visit);
 }]);
 try{return printer.printFile(result.transformed[0]);}finally{result.dispose();}
}
function callbacks(file,text){
 const source=parse(file,text),values=[];
 const visit=node=>{
  if(ts.isJsxAttribute(node)&&/^on[A-Z]/.test(node.name.getText(source))&&node.initializer&&ts.isJsxExpression(node.initializer)&&node.initializer.expression&&ts.isArrowFunction(node.initializer.expression))
   values.push(node.name.getText(source)+':'+printer.printNode(ts.EmitHint.Expression,node.initializer.expression,source));
  ts.forEachChild(node,visit);
 };
 visit(source);return values.sort();
}
check('Help, referrals and public pages differ only in classes and the approved public name',()=>{
 for(const file of ['src/components/HelpScreen.tsx','src/components/ReferralScreen.tsx','src/components/PublicSite.tsx'])assert.equal(withoutClasses(file,read(file)),withoutClasses(file,before(file)),file);
});
check('Every existing Settings action/close/save callback remains unchanged',()=>{
 const file='src/components/SettingsScreen.tsx';assert.deepEqual(callbacks(file,read(file)),callbacks(file,before(file)));
 assert.doesNotMatch(read(file),/onNavigate\('notifications'\)/);
});
check('Other application edits are name-only or the explicit approved logo swap; behavior preserved',()=>{
 const changed=execFileSync('git',['diff','--name-only',baseline,'--','src'],{encoding:'utf8'}).split('\n').filter(Boolean);
 for(const file of changed.filter(f=>!['src/components/PublicSite.tsx','src/components/BrandLogo.tsx'].includes(f)))assert.equal(read(file),before(file),file);
});
check('Settings subscription status still uses the identical server-derived expression',()=>{
 const file='src/components/SettingsScreen.tsx';
 function expression(text){const source=parse(file,text);let found;const visit=node=>{if(ts.isConditionalExpression(node)&&node.condition.getText(source)==='entitlementError')found=printer.printNode(ts.EmitHint.Expression,node,source);ts.forEachChild(node,visit);};visit(source);assert.ok(found);return found;}
 assert.equal(expression(read(file)),expression(before(file)));
});
check('Palette, font, navigation and existing shared CSS are unchanged',()=>{
 const file='src/design-system.css',old=before(file),current=read(file);
 assert.equal(current,old);
 for(const file of ['src/index.css','src/components/BottomNav.tsx','src/lib/preferences.tsx','public/manifest.webmanifest','capacitor.config.ts'])assert.equal(read(file),before(file),file);
});
check('Protected code differs only by public name; exact native icons are checked by the release guard',()=>{
 const changed=execFileSync('git',['diff','--name-only',baseline],{encoding:'utf8'}).split('\n').filter(Boolean);
 for(const file of changed.filter(f=>/^(api\/|server\/|supabase\/|experiments\/|android\/|ios\/|src\/lib\/|package(?:-lock)?\.json$)/.test(f)&&!f.endsWith('.png')))assert.equal(read(file),before(file),file);
});
check('Deslop: no new type escapes or suppressed checks in application UI',()=>{
 const diff=execFileSync('git',['diff',baseline,'--','src/components/SettingsScreen.tsx','src/components/HelpScreen.tsx','src/components/ReferralScreen.tsx','src/design-system.css'],{encoding:'utf8'});
 assert.doesNotMatch(diff.split('\n').filter(l=>l.startsWith('+')&&!l.startsWith('+++')).join('\n'),/\bas any\b|@ts-ignore|eslint-disable/);
});
console.log(JSON.stringify({status:'PASS',baseline,checks,paidCalls:0},null,2));
