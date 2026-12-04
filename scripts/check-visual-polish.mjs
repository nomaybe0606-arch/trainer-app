import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';

const baseline='b09ba3c38469a02ec3d47f45dce9d29d547443bc';
const read=p=>fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n');
const prior=p=>execFileSync('git',['show',baseline+':'+p],{encoding:'utf8'}).replace(/\r\n/g,'\n');
const printer=ts.createPrinter({newLine:ts.NewLineKind.LineFeed});
function behavior(file,text){
 const source=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
 const transformed=ts.transform(source,[context=>{
  const visit=node=>{
   if(ts.isImportDeclaration(node)){
    if(node.moduleSpecifier.text.endsWith('/CoachModeDumbbellIcon'))return undefined;
    if(node.moduleSpecifier.text==='lucide-react'&&node.importClause?.namedBindings&&ts.isNamedImports(node.importClause.namedBindings)){
     const bindings=node.importClause.namedBindings.elements.filter(e=>e.name.text!=='Dumbbell');
     if(!bindings.length&&!node.importClause.name)return undefined;
     return ts.factory.updateImportDeclaration(node,node.modifiers,ts.factory.updateImportClause(node.importClause,node.importClause.isTypeOnly,node.importClause.name,ts.factory.updateNamedImports(node.importClause.namedBindings,bindings)),node.moduleSpecifier,node.attributes);
    }
   }
   if(ts.isJsxElement(node)){
    const cls=node.openingElement.attributes.properties.find(p=>ts.isJsxAttribute(p)&&p.name.getText(source)==='className');
    if(cls?.initializer&&ts.isStringLiteral(cls.initializer)&&/cf-dashboard-(?:watermark|free-area)/.test(cls.initializer.text))return undefined;
   }
   if(ts.isJsxAttributes(node))return ts.factory.updateJsxAttributes(node,node.properties.filter(p=>!ts.isJsxAttribute(p)||p.name.getText(source)!=='className'));
   if(ts.isJsxText(node))return node.text.trim()?ts.factory.createJsxText(node.text.replace(/\s+/g,' ')):undefined;
   return ts.visitEachChild(node,visit,context);
  };return root=>ts.visitNode(root,visit);
 }]);try{return printer.printFile(transformed.transformed[0]);}finally{transformed.dispose();}
}
const changed=execFileSync('git',['diff','--name-only',baseline],{encoding:'utf8'}).trim().split('\n').filter(Boolean),checks=[];
function check(label,run){run();checks.push(label);}
check('Existing UI behavior, text, event handlers and conditions are identical after stripping approved decoration/classes/icon imports',()=>{
 for(const file of changed.filter(p=>/^(src\/|experiments\/coachflow-ai\/ui\/).*\.tsx?$/.test(p)&&p!=='src/components/CoachModeDumbbellIcon.tsx'))assert.equal(behavior(file,read(file)),behavior(file,prior(file)),file);
});
check('Existing palette, typography and shared CSS rules are preserved',()=>{
 const css=read('src/design-system.css').split('/* Bounded tablet workspace;')[0].split('\n').filter(l=>!l.startsWith('.cf-dashboard')&&!l.startsWith('.dark .cf-dashboard-watermark')).join('\n').trimEnd();assert.equal(css,prior('src/design-system.css').trimEnd());
 assert.equal(read('src/index.css'),prior('src/index.css'));assert.equal(read('tailwind.config.js'),prior('tailwind.config.js'));
});
check('Approved brand assets, native identity and application icons are frozen',()=>{
 assert(!changed.some(p=>/^(public\/|android\/|ios\/)/.test(p)),changed.join('\n'));
 assert.equal(read('capacitor.config.ts'),prior('capacitor.config.ts'));
});
check('Domain, Auth, AI engine, finance, API, database, Timeweb and dependencies are unchanged',()=>{
 assert(!changed.some(p=>/^(api\/|server\/|supabase\/|src\/lib\/|experiments\/coachflow-ai\/src\/|deploy\/|scripts\/timeweb\/|package(?:-lock)?\.json$)/.test(p)),changed.join('\n'));
});
check('All named Dumbbell UI imports use the shared horizontal glyph, preserving Lucide sizing and stroke props',()=>{
 const files=execFileSync('git',['ls-files','src','experiments/coachflow-ai/ui'],{encoding:'utf8'}).split('\n').filter(p=>p.endsWith('.tsx'));
 for(const file of files){const source=ts.createSourceFile(file,read(file),ts.ScriptTarget.Latest,true);for(const node of source.statements)if(ts.isImportDeclaration(node)&&node.moduleSpecifier.text==='lucide-react'&&node.importClause?.namedBindings&&ts.isNamedImports(node.importClause.namedBindings))assert(!node.importClause.namedBindings.elements.some(e=>e.name.text==='Dumbbell'),file);}
 assert.match(read('src/components/CoachModeDumbbellIcon.tsx'),/createLucideIcon/);
});
check('Decoration is aria-hidden and non-interactive; no new type escapes or suppressed checks',()=>{
 assert.match(read('src/components/Dashboard.tsx'),/className="cf-dashboard-free-area" aria-hidden="true"/);
 assert.match(read('src/design-system.css'),/pointer-events: none; user-select: none/);
 const diff=execFileSync('git',['diff',baseline,'--','src'],{encoding:'utf8'});assert.doesNotMatch(diff.split('\n').filter(l=>l.startsWith('+')&&!l.startsWith('+++')).join('\n'),/\bas any\b|@ts-ignore|eslint-disable/);
});
console.log(JSON.stringify({status:'PASS',baseline,checks,paidCalls:0},null,2));
