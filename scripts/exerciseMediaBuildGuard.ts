import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, relative, sep } from 'node:path';
import type { Plugin } from 'vite';
import { mediaEntryProblems, findReleaseApproval, isReleaseApproval, type ExerciseMediaEntry } from '../src/lib/exerciseMediaPolicy';
function filesIn(root:string):string[] {
  return existsSync(root)?readdirSync(root,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?filesIn(join(root,entry.name)):[join(root,entry.name)]):[];
}
export function assertExerciseMediaAssets(manifest:unknown,base:string,approvals:unknown=[]) {
  if(!Array.isArray(manifest))throw Error('Exercise media manifest must be an array');
  if(!Array.isArray(approvals)||approvals.some(a=>!isReleaseApproval(a)))throw Error('Invalid preliminary release allowlist');
  if(new Set(approvals.map(a=>a.exerciseId)).size!==approvals.length)throw Error('Duplicate preliminary release UUID');
  const expected=new Set<string>(),ids=new Set<string>(),used=new Set<string>();
  for(const entry of manifest){
    const release=entry&&findReleaseApproval(approvals,entry);
    const errors=mediaEntryProblems(entry,true,release||undefined);
    if(errors.length)throw Error('Unapproved exercise media: '+errors.join(', '));
    const m=entry as ExerciseMediaEntry;
    if(ids.has(m.exerciseId))throw Error('Duplicate exercise media UUID '+m.exerciseId);
    ids.add(m.exerciseId);
    if(m.status==='review'&&release)used.add(m.exerciseId);
    const phases = [['thumb',m.thumbnail!],['start',m.startImage!]] as const;
    const assets = m.displayMode==='static'?phases:[...phases,['end',m.endImage!] as const];
    for(const [part,url] of assets){
      const target=resolve(base,url.slice(1));expected.add(target);
      if(!existsSync(target))throw Error('Missing media '+url);
      const data=readFileSync(target);
      if(data.length<16||data.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WEBP')throw Error('Invalid WebP '+url);
      if(m.status==='review'&&release&&createHash('sha256').update(data).digest('hex')!==release.sha256[part])throw Error('Media integrity mismatch '+url);
    }
  }
  if(used.size!==approvals.length)throw Error('Unused preliminary release approval');
  for(const file of filesIn(join(base,'exercise-media'))){
    if(!expected.has(resolve(file)))throw Error('Unmanifested media '+relative(base,file).split(sep).join('/'));
  }
}
export function exerciseMediaBuildGuard():Plugin {
  let manifest:unknown, approvals:unknown, root:string, output:string, publicDir:string;
  return {name:'coachmode-exercise-media-guard',apply:'build',
    configResolved(config){root=config.root;output=resolve(root,config.build.outDir);publicDir=config.publicDir||join(root,'public');},
    buildStart(){manifest=JSON.parse(readFileSync(join(root,'src/lib/exerciseMediaManifest.json'),'utf8'));approvals=JSON.parse(readFileSync(join(root,'src/lib/exerciseMediaReleaseApproval.json'),'utf8')).entries;assertExerciseMediaAssets(manifest,publicDir,approvals);},
    closeBundle(){assertExerciseMediaAssets(manifest,output,approvals);for(const file of filesIn(output)){if(/\.(?:js|html|json)$/.test(file)&&['coachmode-media-qa-only','auditMediaResearchEntries','research-manifest.json'].some(marker=>readFileSync(file,'utf8').includes(marker)))throw Error('Test fixture in production output');}}
  };
}
