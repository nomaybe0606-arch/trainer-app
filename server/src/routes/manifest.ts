import type { ApiResource } from '../contracts/api.js';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface RouteContract {
  method: HttpMethod;
  path: string;
  resource: ApiResource;
  authenticated: boolean;
  purpose: string;
}

export const RU_API_ROUTES: readonly RouteContract[] = [
  { method: 'POST', path: '/api/auth/register', resource: 'auth', authenticated: false, purpose: 'Register trainer and create profile/default role atomically' },
  { method: 'POST', path: '/api/auth/login', resource: 'auth', authenticated: false, purpose: 'Email/password login' },
  { method: 'POST', path: '/api/auth/refresh', resource: 'auth', authenticated: false, purpose: 'Rotate a refresh session' },
  { method: 'POST', path: '/api/auth/logout', resource: 'auth', authenticated: true, purpose: 'Revoke current refresh session' },
  { method: 'GET', path: '/api/auth/me', resource: 'auth', authenticated: true, purpose: 'Restore current trainer identity/profile' },
  { method: 'POST', path: '/api/auth/password-reset/request', resource: 'auth', authenticated: false, purpose: 'Send a one-time password reset link' },
  { method: 'POST', path: '/api/auth/password-reset/confirm', resource: 'auth', authenticated: false, purpose: 'Consume reset token and replace password hash' },
  { method: 'GET', path: '/api/clients', resource: 'clients', authenticated: true, purpose: 'List trainer-owned clients' },
  { method: 'POST', path: '/api/clients', resource: 'clients', authenticated: true, purpose: 'Create a trainer-owned client' },
  { method: 'GET', path: '/api/clients/:clientId/measurements', resource: 'measurements', authenticated: true, purpose: 'Load measurement history' },
  { method: 'POST', path: '/api/clients/:clientId/measurements', resource: 'measurements', authenticated: true, purpose: 'Create or update a measurement' },
  { method: 'GET', path: '/api/exercises', resource: 'exercises', authenticated: true, purpose: 'List permitted canonical and custom exercises' },
  { method: 'PATCH', path: '/api/exercises/:exerciseId/favorite', resource: 'favorites', authenticated: true, purpose: 'Set trainer favorite state' },
  { method: 'GET', path: '/api/templates', resource: 'templates', authenticated: true, purpose: 'List visible workout templates' },
  { method: 'POST', path: '/api/templates/save', resource: 'templates', authenticated: true, purpose: 'Save a private template aggregate' },
  { method: 'GET', path: '/api/workouts/:workoutId', resource: 'workouts', authenticated: true, purpose: 'Load complete workout aggregate' },
  { method: 'POST', path: '/api/workouts/save', resource: 'workouts', authenticated: true, purpose: 'Invoke save_workout_plan_atomic' },
  { method: 'POST', path: '/api/workouts/:workoutId/reschedule', resource: 'workouts', authenticated: true, purpose: 'Invoke reschedule_workout_atomic' },
  { method: 'POST', path: '/api/workouts/exercises/:workoutExerciseId/replace-remaining', resource: 'workouts', authenticated: true, purpose: 'Invoke replace_remaining_workout_sets_atomic' },
  { method: 'GET', path: '/api/clients/:clientId/exercises/:exerciseId/history', resource: 'history', authenticated: true, purpose: 'Load paginated completed exercise history' },
  { method: 'GET', path: '/api/feedback', resource: 'feedback', authenticated: true, purpose: 'Load own/admin feedback' },
  { method: 'GET', path: '/api/feedback/new-count', resource: 'feedback', authenticated: true, purpose: 'Polling replacement for the admin Realtime badge' },
  { method: 'POST', path: '/api/feedback', resource: 'feedback', authenticated: true, purpose: 'Submit feedback' },
  { method: 'DELETE', path: '/api/account', resource: 'account', authenticated: true, purpose: 'Delete current trainer account and tenant data' },
] as const;
