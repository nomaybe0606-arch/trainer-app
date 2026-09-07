-- AUTO-GENERATED FILE. DO NOT EDIT.
-- Source: supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql
-- Candidate SHA-256: ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e
-- Production SQL Editor cutover bundle. Run only after approved production preflight.
-- Production project: coachFlow (ref hcmkxgdavtxeeekvucis).
-- This bundle contains no migration-ledger DML and no earlier migration.

BEGIN;

/*
  # Harden similar-exercise integrity

  Enforces the narrow Phase 1C invariant for
  public.exercise_library.similar_exercise_id:

  - NULL remains valid for every source row;
  - a non-NULL source must be a trainer-owned custom exercise;
  - a non-NULL target must be a canonical system exercise;
  - archived canonical targets remain valid;
  - referenced canonical targets cannot be reclassified into invalid targets.

  This migration performs no data rewrite and does not change RLS policies,
  FK semantics, nullability, indexes, similarity_profile, or the migration
  ledger. Every rejected relationship uses the same SQLSTATE/message so the
  validator does not disclose target existence or ownership.
*/

/* Close the preflight-to-trigger-install race for this one DDL transaction. */
LOCK TABLE public.exercise_library IN SHARE ROW EXCLUSIVE MODE;

DO $similar_exercise_preflight$
DECLARE
  invalid_reference_count bigint;
  exercise_policy_count bigint;
  exercise_policy_fingerprint text;
  migration_owner_can_bypass_rls boolean;
BEGIN
  IF to_regclass('public.exercise_library') IS NULL THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: required table is absent';
  END IF;

  SELECT
    role_row.rolsuper
      OR role_row.rolbypassrls
      OR relation.relowner = role_row.oid
  INTO migration_owner_can_bypass_rls
  FROM pg_catalog.pg_roles AS role_row
  CROSS JOIN pg_catalog.pg_class AS relation
  WHERE role_row.rolname = current_user
    AND relation.oid = 'public.exercise_library'::regclass;

  IF migration_owner_can_bypass_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: migration owner cannot bypass table RLS';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.exercise_library'::regclass
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND (attribute.attname, attribute.atttypid, attribute.attnotnull) IN (
        ('id', 'uuid'::regtype::oid, true),
        ('trainer_id', 'uuid'::regtype::oid, false),
        ('is_custom', 'boolean'::regtype::oid, true),
        ('similar_exercise_id', 'uuid'::regtype::oid, false)
      )
  ) <> 4 OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.exercise_library'::regclass
      AND attribute.attname = 'similar_exercise_id'
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND attribute.atthasdef
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: required column shape drifted';
  END IF;

  IF NOT coalesce((
    SELECT relation.relrowsecurity AND NOT relation.relforcerowsecurity
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid = 'public.exercise_library'::regclass
  ), false) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: exercise_library RLS state drifted';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid = constraint_row.conrelid
     AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
    JOIN pg_catalog.pg_attribute AS target_attribute
      ON target_attribute.attrelid = constraint_row.confrelid
     AND constraint_row.confkey = ARRAY[target_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid = 'public.exercise_library'::regclass
      AND source_attribute.attname = 'similar_exercise_id'
      AND constraint_row.confrelid = 'public.exercise_library'::regclass
      AND target_attribute.attname = 'id'
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND NOT constraint_row.condeferrable
      AND NOT constraint_row.condeferred
      AND constraint_row.confdeltype = 'n'
      AND constraint_row.confupdtype = 'a'
  ) <> 1 THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: self-FK shape or actions drifted';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_indexes AS index_row
    WHERE index_row.schemaname = 'public'
      AND index_row.tablename = 'exercise_library'
      AND index_row.indexdef ILIKE '%similar_exercise_id%'
  ) <> 1 OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_indexes AS index_row
    WHERE index_row.schemaname = 'public'
      AND index_row.tablename = 'exercise_library'
      AND index_row.indexname = 'exercise_library_similar_exercise_idx'
      AND index_row.indexdef ILIKE '%(trainer_id, similar_exercise_id)%'
      AND index_row.indexdef ILIKE
        '%WHERE%is_custom%true%similar_exercise_id IS NOT NULL%'
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: similarity index drifted';
  END IF;

  SELECT
    count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.policyname, policy.permissive, to_jsonb(policy.roles),
        policy.cmd, policy.qual, policy.with_check
      )::text),
      '' ORDER BY policy.policyname, policy.cmd
    ), ''))
  INTO exercise_policy_count, exercise_policy_fingerprint
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename = 'exercise_library';

  IF exercise_policy_count <> 4
     OR exercise_policy_fingerprint <> 'ba1c89f91824395a74e270bc98c324b5'
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.pg_policies AS policy
       WHERE policy.schemaname = 'public'
         AND policy.tablename = 'exercise_library'
         AND (
           policy.permissive <> 'PERMISSIVE'
           OR policy.roles <> ARRAY['authenticated']::name[]
         )
     ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: migration-29 policy state drifted';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
      AND NOT trigger_row.tgisinternal
  ) <> 1 OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
      AND NOT trigger_row.tgisinternal
      AND trigger_row.tgname = 'set_exercise_library_updated_at'
      AND trigger_row.tgenabled IN ('O', 'A')
      AND trigger_row.tgfoid = to_regprocedure('public.set_updated_at()')
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: existing trigger state drifted';
  END IF;

  IF to_regprocedure('public.validate_exercise_similarity_target()') IS NOT NULL
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.pg_trigger AS trigger_row
       WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
         AND NOT trigger_row.tgisinternal
         AND trigger_row.tgname = 'validate_exercise_similarity_target'
     ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: validator object already exists';
  END IF;

  SELECT count(*)::bigint
  INTO invalid_reference_count
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
  WHERE source.similar_exercise_id IS NOT NULL
    AND NOT (
      source.trainer_id IS NOT NULL
      AND source.is_custom = true
      AND source.similar_exercise_id IS DISTINCT FROM source.id
      AND target.id IS NOT NULL
      AND target.trainer_id IS NULL
      AND target.is_custom = false
    );

  IF invalid_reference_count <> 0 THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: % existing relationships violate the candidate invariant',
      invalid_reference_count;
  END IF;
END
$similar_exercise_preflight$;

CREATE FUNCTION public.validate_exercise_similarity_target()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $validator$
DECLARE
  canonical_target_found boolean;
BEGIN
  /*
    A target UPDATE already holds its row lock before this BEFORE trigger runs.
    Rejecting a canonical-to-noncanonical transition while references exist
    closes the reverse direction even for RLS-bypassing writers.
  */
  IF TG_OP = 'UPDATE'
     AND OLD.trainer_id IS NULL
     AND OLD.is_custom = false
     AND NOT (NEW.trainer_id IS NULL AND NEW.is_custom = false)
     AND EXISTS (
       SELECT 1
       FROM public.exercise_library AS referencing_source
       WHERE referencing_source.similar_exercise_id = OLD.id
     ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Similar exercise relationship violates canonical target integrity';
  END IF;

  IF NEW.similar_exercise_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.trainer_id IS NULL
     OR NEW.is_custom IS DISTINCT FROM true
     OR NEW.similar_exercise_id = NEW.id THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Similar exercise relationship violates canonical target integrity';
  END IF;

  /*
    Hold a row-level SHARE lock through transaction end. Target reclassification,
    key changes, and deletion must wait; after waiting, this predicate is
    rechecked against the current tuple before a relationship can commit.
  */
  SELECT true
  INTO canonical_target_found
  FROM public.exercise_library AS target
  WHERE target.id = NEW.similar_exercise_id
    AND target.trainer_id IS NULL
    AND target.is_custom = false
  FOR SHARE;

  IF canonical_target_found IS DISTINCT FROM true THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Similar exercise relationship violates canonical target integrity';
  END IF;

  RETURN NEW;
END
$validator$;

CREATE TRIGGER validate_exercise_similarity_target
  BEFORE INSERT OR UPDATE OF id, trainer_id, is_custom, similar_exercise_id
  ON public.exercise_library
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_exercise_similarity_target();

REVOKE EXECUTE ON FUNCTION public.validate_exercise_similarity_target() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.validate_exercise_similarity_target() FROM anon;
REVOKE EXECUTE ON FUNCTION public.validate_exercise_similarity_target() FROM authenticated;

DO $similar_exercise_postcondition$
DECLARE
  validator_oid oid := to_regprocedure(
    'public.validate_exercise_similarity_target()'
  );
  validator_owner oid;
BEGIN
  SELECT procedure_row.proowner
  INTO validator_owner
  FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid = validator_oid;

  IF validator_oid IS NULL OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS procedure_row
    JOIN pg_catalog.pg_namespace AS namespace_row
      ON namespace_row.oid = procedure_row.pronamespace
    WHERE procedure_row.oid = validator_oid
      AND namespace_row.nspname = 'public'
      AND procedure_row.proname = 'validate_exercise_similarity_target'
      AND procedure_row.prorettype = 'trigger'::regtype
      AND procedure_row.prosecdef
      AND procedure_row.proconfig = ARRAY['search_path=pg_catalog']::text[]
      AND (
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_roles AS owner_role
          WHERE owner_role.oid = procedure_row.proowner
            AND (owner_role.rolsuper OR owner_role.rolbypassrls)
        )
        OR procedure_row.proowner = (
          SELECT relation.relowner
          FROM pg_catalog.pg_class AS relation
          WHERE relation.oid = 'public.exercise_library'::regclass
        )
      )
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: validator function shape is unsafe';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.aclexplode(coalesce(
      (SELECT procedure_row.proacl
       FROM pg_catalog.pg_proc AS procedure_row
       WHERE procedure_row.oid = validator_oid),
      pg_catalog.acldefault('f', validator_owner)
    )) AS privilege_row
    WHERE privilege_row.privilege_type = 'EXECUTE'
      AND privilege_row.grantee IN (
        0,
        coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'anon'), 0),
        coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'authenticated'), 0)
      )
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: validator EXECUTE ACL is too broad';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
      AND NOT trigger_row.tgisinternal
      AND trigger_row.tgname = 'validate_exercise_similarity_target'
      AND trigger_row.tgenabled IN ('O', 'A')
      AND trigger_row.tgfoid = validator_oid
      AND (trigger_row.tgtype & 1) = 1
      AND (trigger_row.tgtype & 2) = 2
      AND (trigger_row.tgtype & 4) = 4
      AND (trigger_row.tgtype & 16) = 16
      AND pg_catalog.pg_get_triggerdef(trigger_row.oid, true) ILIKE
        '%BEFORE INSERT OR UPDATE OF id, trainer_id, is_custom, similar_exercise_id%'
  ) <> 1 THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: validator trigger shape is invalid';
  END IF;
END
$similar_exercise_postcondition$;

COMMIT;

SELECT
  'migration_31_candidate_applied_factually'::text AS checkpoint,
  'ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e'::text AS candidate_sha256,
  to_regprocedure('public.validate_exercise_similarity_target()') IS NOT NULL
    AS validator_function_present,
  EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
      AND trigger_row.tgname = 'validate_exercise_similarity_target'
      AND NOT trigger_row.tgisinternal
  ) AS validator_trigger_present,
  (SELECT count(*) FROM supabase_migrations.schema_migrations
    WHERE version::text = '20260904130000')::bigint
    AS migration_31_ledger_count,
  (
    to_regprocedure('public.validate_exercise_similarity_target()') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger AS trigger_row
      WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
        AND trigger_row.tgname = 'validate_exercise_similarity_target'
        AND NOT trigger_row.tgisinternal
    )
    AND (SELECT count(*) FROM supabase_migrations.schema_migrations
      WHERE version::text = '20260904130000') = 0
  ) AS passed;

