#!/bin/bash
# Correct unreadable upstream mounts only on this proven-empty synthetic QA.
# Preserve the first PG directory; never delete it or touch a populated target.
set -euo pipefail
stack=/opt/coachmode/qa
source_dir=/opt/coachmode/source
docker exec -i supabase-db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<'SQL'
DO $guard$ DECLARE n bigint; BEGIN
 IF EXISTS(SELECT 1 FROM pg_tables WHERE schemaname='public') OR to_regclass('coachflow_migration_control.identity') IS NOT NULL THEN
  RAISE EXCEPTION 'Refusing to reinitialize an application database';
 END IF;
 IF to_regclass('auth.users') IS NOT NULL THEN
  EXECUTE 'SELECT count(*) FROM auth.users' INTO n;
  IF n<>0 THEN RAISE EXCEPTION 'Refusing to reinitialize populated Auth'; END IF;
 END IF;
END $guard$;
SQL
compose=(docker compose --project-directory "$stack" --env-file "$stack/.env" -f "$stack/docker-compose.yml" -f "$stack/coachflow.compose.yml" -f "$stack/migration.compose.yml" -f "$stack/qa.compose.yml")
"${compose[@]}" stop
test ! -e "$stack/failed-empty-init-20261206"
mv "$stack/volumes/db/data" "$stack/failed-empty-init-20261206"
install -d -m 0755 "$stack/volumes/db/data"
cp "$source_dir/deploy/timeweb/coachflow.compose.yml" "$stack/coachflow.compose.yml"
node_image=$(sed -n 's/^ARG NODE_IMAGE=//p' "$source_dir/deploy/timeweb/Dockerfile")
docker run --rm --network host -v "$source_dir:/app" -v "$stack:/stack" -w /app "$node_image" node scripts/timeweb/bootstrap.mjs /stack
"${compose[@]}" up -d --wait --wait-timeout 240
echo 'Fresh synthetic initialization recovered; previous empty directory retained.'
