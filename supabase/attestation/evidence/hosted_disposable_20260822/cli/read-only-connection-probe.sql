SELECT
  current_database() AS database_name,
  current_user AS database_user,
  to_regclass('supabase_migrations.schema_migrations')::text AS ledger_relation;
