# CoachFlow RU/CIS pre-migration plan

## Boundary introduced now

- `VITE_DATA_PROVIDER` defaults to `supabase` when absent.
- Existing frontend modules still call the existing Supabase implementation.
- `timeweb-api` is only a typed, fail-closed boundary and is rejected for a
  production Vite build until the RU backend is implemented and qualified.
- The server directory contains contracts and a route manifest, not a deployed
  or network-listening service.
- RU SQL assets live outside canonical Supabase migrations.

## API mapping

The authoritative endpoint inventory is `server/src/routes/manifest.ts`.
Important aggregate mappings are:

- `save_workout_plan_atomic` -> `POST /api/workouts/save`
- `reschedule_workout_atomic` -> `POST /api/workouts/:id/reschedule`
- `replace_remaining_workout_sets_atomic` ->
  `POST /api/workouts/exercises/:id/replace-remaining`
- `delete_trainer_account` -> `DELETE /api/account`
- feedback Realtime badge -> controlled polling of
  `GET /api/feedback/new-count` (SSE remains an optional future optimization).

## Authentication target

- Preserve each Supabase `auth.users.id` UUID.
- Copy bcrypt hashes, never plaintext passwords.
- Do not copy Supabase refresh/access sessions; require one login after cutover.
- Store only hashes of RU refresh and password-reset tokens.
- Create profile and default user role in the same registration transaction.

## Request identity and RLS

The backend verifies the session, begins a database transaction and executes:

```sql
select set_config('app.user_id', '<verified UUID>', true);
```

Adapted RU policies/functions then use `app.current_user_id()`. The API role
must not have `BYPASSRLS`. The trainer UUID must never be accepted as identity
from a request body. The setting must always be transaction-local to avoid
identity leakage through the connection pool.

## Remaining work after Timeweb is provisioned

1. Obtain private/TLS PostgreSQL connection values and App Platform origins.
2. Implement and qualify the HTTP server, password hashing, signed access
   tokens, rotating refresh sessions and SMTP reset flow.
3. Produce reviewed RU schema/RLS/grant migrations derived from the final live
   production attestation; do not edit M29-M35.
4. Migrate frontend services incrementally behind domain APIs.
5. Rehearse a consistent copy using disposable snapshots.
6. Run A/B/anon isolation, RPC IDOR, M32/M33 and application regressions.
7. Perform cutover only after row-count/FK/UUID parity and rollback rehearsal.

## Credentials required at the next stage

- Timeweb PostgreSQL TLS connection URI for a migration role.
- Separate runtime API database role credentials without `BYPASSRLS`.
- RU frontend and API origins/domains.
- access-token, refresh-token and password-reset signing secrets.
- SMTP host, port, username, password and sender address.
- Timeweb project/application identifiers for deployment automation, if later
  authorized. They are not needed in frontend source and must not use `VITE_`.

