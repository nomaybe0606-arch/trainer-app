/** Only verified media or an exact owner-authorized preliminary release is eligible. */
export type ExerciseMediaStatus = 'missing' | 'draft' | 'review' | 'verified' | 'rejected';
export interface ExerciseMediaReview { status: 'pending' | 'approved' | 'rejected'; reviewer?: string; reviewedAt?: string }
export interface ExerciseMediaEntry {
  exerciseId:string; revision:string; status:ExerciseMediaStatus;
  thumbnail?:string; startImage?:string; endImage?:string; displayMode?:'two-phase'|'static';
  source:string; sourceUrl?:string|null; author:string; license:string; licenseUrl?:string|null;
  attribution?:string; anatomicalReview:ExerciseMediaReview; technicalReview:ExerciseMediaReview;
  rightsReview:ExerciseMediaReview; updatedAt:string;
}
type DisplayMediaImages = { thumbnail:string; startImage:string } & ({displayMode?:'two-phase'; endImage:string}|{displayMode:'static';endImage?:never});
export type VerifiedExerciseMedia = ExerciseMediaEntry & DisplayMediaImages & { status:'verified' };
/** Preliminary media retain their honest review status even when a specific revision is released. */
export type ResearchExerciseMedia = ExerciseMediaEntry & DisplayMediaImages & { status:'review' };
export type DisplayExerciseMedia = VerifiedExerciseMedia | ResearchExerciseMedia;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const revision = /^[a-z0-9][a-z0-9-]{0,47}$/;
export interface ExerciseMediaReleaseApproval { exerciseId:string; revision:string; sourceUrl:string; displayMode?:'two-phase'|'static'; sha256:{thumb:string;start:string;end?:string}; originalSha256:string }
const sha256 = /^[0-9a-f]{64}$/;
export function isReleaseApproval(value:unknown):value is ExerciseMediaReleaseApproval {
  const x = value as ExerciseMediaReleaseApproval|undefined;
  return !!x && typeof x==='object' && typeof x.exerciseId==='string' && uuid.test(x.exerciseId) &&
    typeof x.revision==='string' && revision.test(x.revision) &&
    typeof x.sourceUrl==='string' && /^https:\/\/murillowelsi\.github\.io\/openreps\/media\/male\/full\/[a-z0-9-]+\.webp$/.test(x.sourceUrl) &&
    typeof x.originalSha256==='string' && sha256.test(x.originalSha256) &&
    (x.displayMode===undefined||x.displayMode==='two-phase'||x.displayMode==='static') && !!x.sha256 && (['thumb','start'] as const).every(k=>typeof x.sha256[k]==='string'&&sha256.test(x.sha256[k])) && (x.displayMode==='static'?x.sha256.end===undefined:typeof x.sha256.end==='string'&&sha256.test(x.sha256.end)&&x.sha256.start!==x.sha256.end);
}
export function findReleaseApproval(approvals:unknown,entry:Partial<ExerciseMediaEntry>):ExerciseMediaReleaseApproval|undefined {
  if(!Array.isArray(approvals))return undefined;
  const matches=approvals.filter(a=>a?.exerciseId===entry.exerciseId);
  return matches.length===1 && isReleaseApproval(matches[0]) && matches[0].revision===entry.revision && matches[0].sourceUrl===entry.sourceUrl && (matches[0].displayMode??'two-phase')===(entry.displayMode??'two-phase') ? matches[0] : undefined;
}
const statuses = new Set(['missing','draft','review','verified','rejected']);
const nonempty = (x:unknown):x is string => typeof x === 'string' && x.trim().length>0;
const date = (x:unknown) => typeof x==='string' && /^\d{4}-\d{2}-\d{2}T/.test(x) && Number.isFinite(Date.parse(x));
const https = (x:unknown) => typeof x==='string' && /^https:\/\/[^\s]+$/.test(x);
const approved = (x:unknown) => {const r=x as ExerciseMediaReview|undefined;return r?.status==='approved' && nonempty(r.reviewer) && date(r.reviewedAt);};
export function mediaEntryProblems(value:unknown, requireVerified=false, release?:ExerciseMediaReleaseApproval):string[] {
  const errors:string[]=[];const m=value as Partial<ExerciseMediaEntry>|null;
  if(!m || typeof m!=='object' || Array.isArray(m)) return ['record'];
  if(typeof m.exerciseId!=='string'||!uuid.test(m.exerciseId))errors.push('exerciseId');
  if(typeof m.revision!=='string'||!revision.test(m.revision))errors.push('revision');
  if(!statuses.has(m.status??''))errors.push('status');
  const releasedReview=m.status==='review'&&isReleaseApproval(release)&&release.exerciseId===m.exerciseId&&release.revision===m.revision&&release.sourceUrl===m.sourceUrl&&(release.displayMode??'two-phase')===(m.displayMode??'two-phase');
  if(requireVerified&&m.status!=='verified'&&!releasedReview)errors.push('not verified or explicitly released');
  if(m.status!=='verified'&&!releasedReview) return errors;
  if(releasedReview&&(m.source!=='OpenReps'||m.license!=='CC BY 4.0'||m.licenseUrl!=='https://creativecommons.org/licenses/by/4.0/'||m.anatomicalReview?.status!=='pending'||!nonempty(m.attribution)))errors.push('preliminary release conditions');
  const prefix=`/exercise-media/${m.exerciseId}/${m.revision}/`;
  if(m.thumbnail!==prefix+'thumb.webp')errors.push('thumbnail');
  if(m.startImage!==prefix+'start.webp')errors.push('startImage');
  if(m.displayMode!==undefined&&m.displayMode!=='two-phase'&&m.displayMode!=='static')errors.push('displayMode');
  if(m.displayMode==='static'){if(m.endImage!==undefined)errors.push('static endImage');}
  else if(m.endImage!==prefix+'end.webp')errors.push('endImage');
  if(!nonempty(m.source)||!nonempty(m.author)||!nonempty(m.license)) errors.push('provenance');
  if(m.source!=='original'&&(!https(m.sourceUrl)||!https(m.licenseUrl)))errors.push('source/license URL');
  if(/CC[- ]?BY|attribution/i.test(m.license??'')&&!nonempty(m.attribution))errors.push('attribution');
  if(m.status==='verified'&&!approved(m.anatomicalReview))errors.push('anatomicalReview');
  if(!approved(m.technicalReview))errors.push('technicalReview');
  if(!approved(m.rightsReview))errors.push('rightsReview');
  if(!date(m.updatedAt))errors.push('updatedAt');
  return errors;
}
export function createExerciseMediaIndex(entries:unknown,approvals:unknown=[]):ReadonlyMap<string,DisplayExerciseMedia> {
  const result=new Map<string,DisplayExerciseMedia>();if(!Array.isArray(entries))return result;
  const counts=new Map<string,number>();
  for(const entry of entries){if(entry&&typeof entry.exerciseId==='string')counts.set(entry.exerciseId,(counts.get(entry.exerciseId)??0)+1);}
  for(const entry of entries){if(entry&&counts.get(entry.exerciseId)===1&&mediaEntryProblems(entry,true,findReleaseApproval(approvals,entry)).length===0)result.set(entry.exerciseId,entry as DisplayExerciseMedia);}
  return result;
}
