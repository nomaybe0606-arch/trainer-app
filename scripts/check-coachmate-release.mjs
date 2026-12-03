import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';

const checkpoint='69f86c92f33ef323980adc1bbcd5a975760e4cfd';
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const prior=file=>execFileSync('git',['show',checkpoint+':'+file],{encoding:'utf8',maxBuffer:8e6}).replace(/\r\n/g,'\n');
const renamed=text=>text.replace(/\bCoachFlow\b/g,'CoachMode');
const checks=[];
function check(name,run){run();checks.push(name);}
function walk(directory){return fs.readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{const file=path.join(directory,entry.name).replaceAll('\\','/');return entry.isDirectory()?walk(file):[file];});}
function tree(file,text=read(file)){return ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);}
function variable(file,text,name){const source=tree(file,text);let value;function visit(node){if(ts.isVariableDeclaration(node)&&node.name.getText(source)===name)value=node.initializer?.getText(source);ts.forEachChild(node,visit);}visit(source);assert.ok(value,'Missing '+name);return value;}
function technicalLiterals(file,text){const source=tree(file,text),values=[];function visit(node){if((ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node)||ts.isTemplateHead(node)||ts.isTemplateMiddle(node)||ts.isTemplateTail(node))&&/^(?:coachflow|com\.coachflow|\/api\/coachflow|CoachFlowShell$)/.test(node.text))values.push(node.text);ts.forEachChild(node,visit);}visit(source);return values.sort();}

check('Public display strings and translations use CoachMode',()=>{
 const files=walk('src').filter(f=>/\.tsx?$/.test(f)&&!f.endsWith('.d.ts'));
 for(const file of files){const source=tree(file);function visit(node){if(ts.isJsxText(node))assert.doesNotMatch(node.text,/\bCoachFlow\b/,file);if((ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))&&/[А-Яа-яЁё]/.test(node.text))assert.doesNotMatch(node.text,/\bCoachFlow\b/,file);ts.forEachChild(node,visit);}visit(source);}
 for(const file of ['index.html','public/manifest.webmanifest','experiments/coachflow-ai/ui/Workspace.tsx','experiments/coachflow-ai/ui/VoiceInput.tsx'])assert.doesNotMatch(read(file),/\bCoachFlow\b/,file);
 assert.match(read('src/lib/preferences.tsx'),/Join trainers on CoachMode/);
 assert.match(read('scripts/timeweb/configure.mjs'),/SMTP_SENDER_NAME:'CoachMode'/);
});
check('Persisted keys, API routes and native identity literals are unchanged',()=>{
 for(const file of walk('src').filter(f=>/\.tsx?$/.test(f)&&!f.endsWith('.d.ts')))assert.deepEqual(technicalLiterals(file,read(file)),technicalLiterals(file,prior(file)),file);
 for(const file of ['src/lib/supabase.ts','src/lib/nativeRuntime.ts','src/lib/nativeOta.ts','src/lib/webAppUpdate.ts','vite.config.ts','android/app/build.gradle','api/coachflow-ai.ts'])assert.equal(read(file),prior(file),file);
 assert.equal(read('capacitor.config.ts'),prior('capacitor.config.ts').replace("appName: testing?'CoachFlow Test':'CoachFlow'","appName: testing?'CoachMode Test':'CoachMode'"));
 for(const file of ['android/app/src/main/res/values/strings.xml','android/app/src/trialTest/res/values/strings.xml'])assert.equal(read(file),prior(file).replace(/(<string name="(?:app_name|title_activity_main)">)CoachFlow/g,'$1CoachMode'));
 assert.equal(read('ios/App/App/Info.plist'),prior('ios/App/App/Info.plist').replace('<string>CoachFlow</string>','<string>CoachMode</string>'));
});
check('PWA identity and icon graphics remain unchanged',()=>{
 const old=JSON.parse(prior('public/manifest.webmanifest')),next=JSON.parse(read('public/manifest.webmanifest'));assert.equal(next.name,'CoachMode');assert.equal(next.short_name,'CoachMode');assert.deepEqual({...next,name:old.name,short_name:old.short_name},old);
 assert.equal(read('public/favicon.svg'),prior('public/favicon.svg').replace('aria-label="CoachFlow"','aria-label="CoachMode"'));
 for(const file of ['public/icons/icon-180.png','public/icons/icon-192.png','public/icons/icon-512.png',...walk('android/app/src/main/res').filter(f=>/ic_launcher.*\.(?:png|xml)$/.test(f))]){
  if(file.endsWith('.xml'))assert.equal(read(file),prior(file),file);
  else assert.deepEqual(fs.readFileSync(file),execFileSync('git',['show',checkpoint+':'+file],{maxBuffer:8e6}),file);
 }
});
check('Prices, legal conditions and contact information are unchanged',()=>{
 for(const name of ['offerSections','privacySections'])assert.equal(variable('src/components/PublicSite.tsx',read('src/components/PublicSite.tsx'),name),renamed(variable('src/components/PublicSite.tsx',prior('src/components/PublicSite.tsx'),name)));
 for(const file of ['src/lib/subscriptionConfig.ts','src/lib/entitlementState.ts','src/components/PaymentStatusScreen.tsx'])assert.equal(read(file),renamed(prior(file)),file);
 assert.ok(read('src/components/PublicSite.tsx').includes('99 ₽ / месяц · 949 ₽ / год'));
 assert.ok(read('src/components/PublicSite.tsx').includes('coachflow2026@proton.me'));
});
check('AI behavioral changes are limited to display copy',()=>{
 for(const file of ['experiments/coachflow-ai/src/beta/domain.ts','experiments/coachflow-ai/src/beta/tools.ts','experiments/coachflow-ai/src/mvp/luna/command.ts','experiments/coachflow-ai/src/mvp/dev.ts','src/lib/aiTransport.ts'])assert.equal(read(file),renamed(prior(file)),file);
 const file='experiments/coachflow-ai/src/beta/server.ts';assert.equal(read(file),prior(file).replace('Войдите в CoachFlow.','Войдите в CoachMode.').replace('Обновите CoachFlow перед отправкой','Обновите CoachMode перед отправкой'));
 for(const file of ['experiments/coachflow-ai/src/mvp/luna/runtime.ts','experiments/coachflow-ai/src/contracts.ts','experiments/coachflow-ai/src/responseSchema.ts'])assert.equal(read(file),prior(file),file);
 const changed=execFileSync('git',['diff','--name-only',checkpoint],{encoding:'utf8'}).split('\n');assert.ok(!changed.some(f=>f.startsWith('supabase/migrations/')||f.includes('/knowledge/')));
});
check('Unsupported notification controls and unused Upgrade are absent',()=>{
 assert.ok(!fs.existsSync('src/components/UpgradeScreen.tsx'));
 for(const file of walk('src').filter(f=>/\.tsx?$/.test(f))){const source=tree(file);function visit(node){if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier)assert.doesNotMatch(node.moduleSpecifier.getText(source),/UpgradeScreen/);if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword)assert.doesNotMatch(node.getText(source),/UpgradeScreen/);ts.forEachChild(node,visit);}visit(source);}
 assert.doesNotMatch(read('src/components/SettingsScreen.tsx'),/onNavigate\('notifications'\)/);
 assert.doesNotMatch(read('src/components/NotificationsScreen.tsx'),/localStorage|pushEnabled|marketingEmails|email|push/i);
 assert.doesNotMatch(read('src/components/LoginScreen.tsx'),/Вход защищён через Supabase/);
});
check('New exports keep technical draft storage keys',()=>{
 assert.match(read('src/lib/workoutDraftPresentation.ts'),/CoachMode-тренировка\.txt/);
 assert.match(read('src/components/WorkoutBuilder.tsx'),/CoachMode-builder-draft\.json/);
 assert.ok(read('src/components/WorkoutBuilder.tsx').includes('coachflowBuilderDraftArchive:'));
});
console.log(JSON.stringify({status:'PASS',checkpoint,checks,paidCalls:0},null,2));
