export function startupStage(stage: string) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('coachmode:startup', { detail: stage }));
}
