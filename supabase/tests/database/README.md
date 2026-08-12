# Database integration test matrix

Runtime RLS tests require a local Supabase stack. The current environment has no
Supabase CLI, Docker, or `supabase/config.toml`, so the matrix below is not marked
as executed by the static checks.

`npm.cmd run check:db-rebuild` is the opt-in runner. When local Supabase is
available, execute the prepared pgTAP cases for these transactions:

## Exercise library

1. User A inserts and edits an owned `is_custom = true` exercise.
2. User B cannot select, update, or delete User A's custom exercise.
3. User A cannot insert `is_custom = false`.
4. User A cannot update custom `true` to system-like `false`.
5. User A and User B can read a seeded system exercise.
6. Neither user can update or delete a seeded system exercise.

## Templates

1. User A inserts and edits an owned private template.
2. User B cannot select, update, or delete User A's private template.
3. User A cannot insert or update `is_global = true`.
4. User A cannot insert or update `category = 'global'` in any letter case or
   with surrounding whitespace.
5. Both users can read seeded system templates and their exercises.
6. Neither user can mutate a system template or its exercises.
7. Update/delete denial must assert both affected-row count and unchanged state,
   because PostgREST may report zero affected rows instead of an SQL exception.

All fixtures must run inside a rollback transaction and must not use a linked or
remote project.
