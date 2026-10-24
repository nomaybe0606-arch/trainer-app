# Supabase dependency inventory

This inventory describes the current source tree. Existing Supabase services
remain canonical until the RU backend passes migration qualification.

## Frontend call sites

| File/area | Current dependency and operation | Future RU API domain | Risk |
|---|---|---|---|
| `src/lib/supabase.ts` | Auth session restore/events, login, signup, logout, password reset/change, profile CRUD, account deletion RPC | `/api/auth/*`, `/api/account`, `/api/profile` | Critical: UUID, session storage, reset and deletion semantics |
| `src/lib/hooks.ts` | Clients/workouts/catalog/templates/favorites/hidden exercises and latest performance queries | clients, workouts, exercises, templates | High: PostgREST filters and cache keys |
| `src/lib/workoutService.ts` | Atomic save/reschedule/replacement RPC plus set/note/legacy workout mutations | `/api/workouts/*` | Critical: M32/M33 identity, sets and continuation semantics |
| `src/lib/workoutDetail.ts` | Nested workout/group/slot/exercise/set aggregate | `GET /api/workouts/:id` | High: PostgREST relationship expansion |
| `src/lib/templateService.ts` | Template/group/exercise aggregate CRUD | `/api/templates/*` | High: multi-step write atomicity |
| `src/lib/clientProgressService.ts` | Measurement CRUD and client summary updates | `/api/clients/:id/measurements` | High: session-isolation/cache write guards |
| `src/lib/exerciseHistoryService.ts` | Paginated exact exercise history | `/api/clients/:clientId/exercises/:exerciseId/history` | Medium: completed-only and canonical identity semantics |
| `src/lib/previousWorkoutCopy.ts` | Previous workout aggregate read | workouts | Medium: M33 group/continuation metadata |
| `src/lib/feedbackService.ts` | Role lookup and feedback CRUD/admin inbox | `/api/feedback/*` | High: admin authorization |
| `src/App.tsx` | Realtime `postgres_changes` on `public.feedback` | poll `/api/feedback/new-count` or SSE | Low: one badge only |
| `src/components/Dashboard.tsx` | Scheduled/undated workout lookup and update | workouts | Medium: duplicate/reschedule behavior |
| `src/components/PreviousWorkoutsStrip.tsx` | Previous workouts and exercise presence | workouts | Medium: copy preview cache |
| `src/components/ClientsScreen.tsx` | Client insert/archive | clients | High: tenant ownership |
| `src/components/ClientProfile.tsx` | Client update/delete checks and workout list | clients/workouts/history | High: tenant ownership and historical data |
| `src/components/TemplatesScreen.tsx` | Template lists and related clients | templates/clients | Medium |
| `src/components/WorkoutBuilder.tsx` | Schedule targets, template exercises, hidden/custom exercise mutations | workouts/templates/exercises | Critical: aggregate editing and canonical/custom visibility |
| `src/lib/useTemplateHoldPreview.ts` | Template exercise preview | templates | Low |
| `src/components/ProgressionView.tsx` | Workout/template/catalog/note mutations | workouts/exercises/templates | Critical: active-workout save queues |

## Frontend-invoked RPC

1. `save_workout_plan_atomic`
2. `reschedule_workout_atomic`
3. `replace_remaining_workout_sets_atomic`
4. `delete_trainer_account`

No frontend calls to M32 base functions, M33 helpers, `is_admin`, Storage or
Edge Functions were found.

## Platform dependencies

- Supabase Auth: email/password signup/login, session restore and refresh,
  password recovery and account metadata.
- PostgREST: all `.from()` reads and writes, including nested relationship
  selects.
- Realtime: one feedback badge subscription.
- Storage: no SDK use; `avatar_url` and `attachment_url` are text fields only.
- Edge Functions: no invocation or function source directory found.
- External runtime: Google Fonts `Inter` CSS import. Reference safety links are
  user navigation, not a core application API.

## Database inventory

The current canonical public schema has 16 tables:

`trainer_profiles`, `clients`, `client_measurements`, `exercise_library`,
`trainer_hidden_exercises`, `trainer_favorite_exercises`, `workout_templates`,
`workout_template_exercises`, `workout_template_exercise_groups`, `workouts`,
`workout_exercises`, `workout_exercise_sets`, `workout_exercise_groups`,
`workout_exercise_group_slots`, `user_roles`, `feedback`.

It has no application views or application sequences. `pgcrypto` is the only
explicit application extension. RLS depends on `auth.uid()`, Supabase roles and
`auth.users`; those parts require a separate RU adaptation rather than a plain
schema import.
