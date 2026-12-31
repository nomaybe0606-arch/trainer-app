import { createContext, useContext, useMemo, type ReactNode } from 'react';
import productionManifest from './exerciseMediaManifest.json';
import releaseApproval from './exerciseMediaReleaseApproval.json';
import { createExerciseMediaIndex, type DisplayExerciseMedia } from './exerciseMediaPolicy';
import type { Exercise } from './types';
const productionExerciseMedia = createExerciseMediaIndex(productionManifest,releaseApproval.entries);
// The separate research fixture may inject a read-only map; the app never imports that fixture.
export const ExerciseMediaContext = createContext<ReadonlyMap<string,DisplayExerciseMedia>>(productionExerciseMedia);
/** An injected index is useful for a separate, local test harness; the production app uses only its checked manifest. */
export function ExerciseMediaProvider({entries,children}:{entries:unknown;children:ReactNode}) {
  const index=useMemo(()=>createExerciseMediaIndex(entries),[entries]);
  return <ExerciseMediaContext.Provider value={index}>{children}</ExerciseMediaContext.Provider>;
}
export type ExerciseMediaSubject = Pick<Exercise,'id'|'name'|'muscle_group'|'is_custom'>;
// eslint-disable-next-line react-refresh/only-export-components
export function useExerciseMedia(exercise:ExerciseMediaSubject|null|undefined){
  const index=useContext(ExerciseMediaContext);return exercise&&!exercise.is_custom?index.get(exercise.id):undefined;
}
