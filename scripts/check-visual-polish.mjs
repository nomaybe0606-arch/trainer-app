import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';

const baseline='dc807064e4a6be0b3e58c132c1a8a600ea90986d';
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const before=file=>execFileSync('git',['show',baseline+':'+file],{encoding:'utf8'}).replace(/\r\n/g,'\n');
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
check('Help and referral changes are className-only; copy, conditions and operations are identical',()=>{
 for(const file of ['src/components/HelpScreen.tsx','src/components/ReferralScreen.tsx'])assert.equal(withoutClasses(file,read(file)),withoutClasses(file,before(file)),file);
});
check('Every existing Settings action/close/save callback remains unchanged',()=>{
 const file='src/components/SettingsScreen.tsx';assert.deepEqual(callbacks(file,read(file)),callbacks(file,before(file)));
 assert.doesNotMatch(read(file),/onNavigate\('notifications'\)/);
});
check('Settings subscription status still uses the identical server-derived expression',()=>{
 const file='src/components/SettingsScreen.tsx';
 function expression(text){const source=parse(file,text);let found;const visit=node=>{if(ts.isConditionalExpression(node)&&node.condition.getText(source)==='entitlementError')found=printer.printNode(ts.EmitHint.Expression,node,source);ts.forEachChild(node,visit);};visit(source);assert.ok(found);return found;}
 assert.equal(expression(read(file)),expression(before(file)));
});
check('Palette, font, navigation and existing shared CSS are unchanged',()=>{
 const file='src/design-system.css',old=before(file),current=read(file);
 assert.equal(current.split('\n').filter(line=>!line.startsWith('.cf-settings-option')).join('\n'),old);
 for(const file of ['src/index.css','src/components/BottomNav.tsx','src/lib/preferences.tsx','public/favicon.svg','public/manifest.webmanifest','capacitor.config.ts'])assert.equal(read(file),before(file),file);
});
check('No protected backend, database, AI, Auth, tariff or package changes',()=>{
 const changed=execFileSync('git',['diff','--name-only',baseline],{encoding:'utf8'}).split('\n').filter(Boolean);
 assert.ok(!changed.some(f=>/^(api\/|server\/|supabase\/|experiments\/|android\/|ios\/|src\/lib\/|package(?:-lock)?\.json$)/.test(f)),changed.join('\n'));
});
check('Deslop: no new type escapes or suppressed checks in application UI',()=>{
 const diff=execFileSync('git',['diff',baseline,'--','src/components/SettingsScreen.tsx','src/components/HelpScreen.tsx','src/components/ReferralScreen.tsx','src/design-system.css'],{encoding:'utf8'});
 assert.doesNotMatch(diff.split('\n').filter(l=>l.startsWith('+')&&!l.startsWith('+++')).join('\n'),/\bas any\b|@ts-ignore|eslint-disable/);
});
console.log(JSON.stringify({status:'PASS',baseline,checks,paidCalls:0},null,2));
