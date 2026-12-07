import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';
import {Resvg} from '@resvg/resvg-js';

const checkpoint='69f86c92f33ef323980adc1bbcd5a975760e4cfd';
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const prior=file=>execFileSync('git',['show',checkpoint+':'+file],{encoding:'utf8',maxBuffer:8e6}).replace(/\r\n/g,'\n');
const baselineFiles=new Set(execFileSync('git',['ls-tree','-r','--name-only',checkpoint],{encoding:'utf8'}).trim().split('\n'));
const renamed=text=>text.replace(/\bCoachFlow\b/g,'CoachMode');
const checks=[];
function check(name,run){run();checks.push(name);}
function walk(directory){return fs.readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{const file=path.join(directory,entry.name).replaceAll('\\','/');return entry.isDirectory()?walk(file):[file];});}
function tree(file,text=read(file)){return ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);}
function variable(file,text,name){const source=tree(file,text);let value;function visit(node){if(ts.isVariableDeclaration(node)&&node.name.getText(source)===name)value=node.initializer?.getText(source);ts.forEachChild(node,visit);}visit(source);assert.ok(value,'Missing '+name);return value;}
function technicalLiterals(file,text){const source=tree(file,text),values=[];function visit(node){if((ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node)||ts.isTemplateHead(node)||ts.isTemplateMiddle(node)||ts.isTemplateTail(node))&&/^(?:coachflow|com\.coachflow|\/api\/coachflow|CoachFlowShell$)/.test(node.text))values.push(node.text);ts.forEachChild(node,visit);}visit(source);return values.sort();}

check('Public display strings and translations use CoachMode',()=>{
 const files=walk('src').filter(f=>/\.tsx?$/.test(f)&&!f.endsWith('.d.ts'));
 for(const file of files){const source=tree(file);function visit(node){if(ts.isJsxText(node))assert.doesNotMatch(node.text,/\b(?:CoachFlow|CoachMate|CoachMake)\b/,file);if((ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))&&/[А-Яа-яЁё]/.test(node.text))assert.doesNotMatch(node.text,/\b(?:CoachFlow|CoachMate|CoachMake)\b/,file);ts.forEachChild(node,visit);}visit(source);}
 for(const file of ['index.html','public/manifest.webmanifest','experiments/coachflow-ai/ui/Workspace.tsx','experiments/coachflow-ai/ui/VoiceInput.tsx'])assert.doesNotMatch(read(file),/\b(?:CoachFlow|CoachMate|CoachMake)\b/,file);
 assert.match(read('src/lib/preferences.tsx'),/Join trainers on CoachMode/);
 assert.match(read('scripts/timeweb/configure.mjs'),/SMTP_SENDER_NAME:'CoachMode'/);
});
check('Persisted keys, API routes and native identity literals are unchanged',()=>{
 for(const file of walk('src').filter(f=>/\.tsx?$/.test(f)&&!f.endsWith('.d.ts')))assert.deepEqual(technicalLiterals(file,read(file)),baselineFiles.has(file)?technicalLiterals(file,prior(file)):[],file);
 for(const file of ['src/lib/supabase.ts','src/lib/nativeRuntime.ts','src/lib/nativeOta.ts','src/lib/webAppUpdate.ts','vite.config.ts','android/app/build.gradle','api/coachflow-ai.ts'])assert.equal(read(file),prior(file),file);
 assert.equal(read('capacitor.config.ts'),prior('capacitor.config.ts').replace("appName: testing?'CoachFlow Test':'CoachFlow'","appName: testing?'CoachMode Test':'CoachMode'"));
 for(const file of ['android/app/src/main/res/values/strings.xml','android/app/src/trialTest/res/values/strings.xml'])assert.equal(read(file),prior(file).replace(/(<string name="(?:app_name|title_activity_main)">)CoachFlow/g,'$1CoachMode'));
 assert.equal(read('ios/App/App/Info.plist'),prior('ios/App/App/Info.plist').replace('<string>CoachFlow</string>','<string>CoachMode</string>'));
});
check('PWA identity is preserved; icons use the newly approved horizontal dumbbell without text',()=>{
 const old=JSON.parse(prior('public/manifest.webmanifest')),next=JSON.parse(read('public/manifest.webmanifest'));assert.equal(next.name,'CoachMode');assert.equal(next.short_name,'CoachMode');assert.deepEqual({...next,name:old.name,short_name:old.short_name},old);
 const svg=read('public/favicon.svg');assert.match(svg,/aria-label="CoachMode"/);
 assert.match(svg,/<rect width="64" height="64" rx="13" fill="#2563eb"/);
 assert.doesNotMatch(svg,/<text|gradient|filter|image|CM/);
 assert.equal([...svg.matchAll(/<rect /g)].length,8,'Background plus seven dumbbell shapes');
 assert.match(svg,/<g fill="#fff">/);
 assert.equal(fs.readFileSync('public/brand/coachmode-logo.png').subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 const png=(source,size)=>new Resvg(source,{fitTo:{mode:'width',value:size},background:'#2563eb'}).render().asPng();
 for(const size of [180,192,512])assert.deepEqual(fs.readFileSync('public/icons/icon-'+size+'.png'),png(svg,size));
 assert.deepEqual(fs.readFileSync('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'),png(svg,1024));
 const adaptive=svg.replace('viewBox="0 0 64 64"','viewBox="0 0 108 108"').replace(/(<svg[^>]+>)/,'$1<g transform="translate(22 22)">').replace('</svg>','</g></svg>');
 for(const [density,size] of [['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]]){
  const dir='android/app/src/main/res/mipmap-'+density+'/';
  for(const name of ['ic_launcher.png','ic_launcher_round.png'])assert.deepEqual(fs.readFileSync(dir+name),png(svg,size));
  assert.deepEqual(fs.readFileSync(dir+'ic_launcher_foreground.png'),new Resvg(adaptive,{fitTo:{mode:'width',value:size*108/48}}).render().asPng());
 }
 for(const file of walk('android/app/src/main/res').filter(f=>/ic_launcher.*\.xml$/.test(f)))assert.equal(read(file),prior(file));
});
check('Only the owner-approved December pricing/periods change in the legal draft; access and contact remain unchanged',()=>{
 const file='src/components/PublicSite.tsx';
 assert.equal(variable(file,read(file),'privacySections'),renamed(variable(file,prior(file),'privacySections')));
 const before=renamed(variable(file,prior(file),'offerSections'));
 const after=variable(file,read(file),'offerSections');
 // Compare every other legal paragraph, preserving the existing merchant/terms.
 const mask=text=>text.replace(/'Тариф Free предоставляется без оплаты[^']*'/,"'APPROVED_PRICING'").replace(/'Срок платного доступа и дата его начала[^']*'/,"'APPROVED_PERIODS'");
 assert.equal(mask(after),mask(before));
 assert.ok(after.includes('первая успешная покупка 139 ₽'));
 assert.ok(after.includes('первая успешная покупка 597 ₽'));
 assert.equal(read('src/lib/entitlementState.ts'),prior('src/lib/entitlementState.ts'));
 assert.equal(read('src/components/PaymentStatusScreen.tsx'),renamed(prior('src/components/PaymentStatusScreen.tsx'))
  .replace('ArrowLeft, CheckCircle2, Clock3','ArrowLeft, Clock3')
  .replace('icon: CheckCircle2','icon: Clock3')
  .replace('bg-emerald-50 text-emerald-600','bg-primary-50 text-primary-600')
  .replace('Оплата успешно завершена','Подтверждение платежа недоступно'));
 assert.ok(read(file).includes('199 ₽ за месяц · 955 ₽ за шесть месяцев'));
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
