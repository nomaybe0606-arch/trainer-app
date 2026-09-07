# Phase 1B — Migration 29 repeat disposable rehearsal plan

Статус: **PLAN ONLY — EXECUTION NOT AUTHORIZED**  
Candidate version: `20260813120000`  
Candidate SHA-256: `c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d`

## Цель

Повторно доказать на новом disposable target, что revised migration 29:

- является единственной применяемой migration после exact baseline 1–28;
- abort-ится до policy replacement при invalid WTE exercise reference;
- атомарно заменяет policies на clean state;
- запрещает foreign private `exercise_id` для WTE INSERT и UPDATE;
- сохраняет легитимные own-custom и canonical-system paths;
- не изменяет application data, ACL, functions, constraints и остальные policies.

Предыдущее hosted ledger-recovery rehearsal не переиспользуется как proof нового
candidate hash. Его evidence сохраняется неизменным как историческое доказательство
recovery 1–28.

## Запреты

- Не использовать production project ref, database URL или password.
- Не запускать production `db push`, `migration repair` или SQL Editor apply.
- Использовать только назначенный `DELETE-ME-CoachFlow-Rehearsal` project и
  начинать SQL bundle path лишь после подтверждения его clean hosted state.
- Не редактировать migration 29 после записи candidate hash. Любое изменение начинает
  rehearsal заново.
- Не принимать частичный TAP PASS или только успешный migration exit code.

## Участники и evidence

- Operator выполняет команды только после отдельного execution approval.
- Reviewer независимо сверяет target identity, hash, output и snapshots.
- Новый evidence directory:
  `supabase/attestation/evidence/phase_1b_migration_29_<date>/`.
- Секреты, clear project ref, database URL, JWT и пользовательские данные не коммитятся.

Минимальные evidence artifacts:

1. `00-target-identity-redacted.txt`;
2. `01-candidate-sha256.txt`;
3. `02-static-checks.txt`;
4. `03-baseline-list.txt`;
5. `04-preflight-clean.txt`;
6. `05-forced-failure-output.txt`;
7. `06-forced-failure-policy-before.csv`;
8. `07-forced-failure-policy-after.csv`;
9. `08-apply-output.txt`;
10. `09-policy-catalog-after.csv`;
11. `10-runtime-pgtap.txt`;
12. `11-snapshot-before.csv`;
13. `12-snapshot-after.csv`;
14. `13-final-list.txt`;
15. `14-rehearsal-verdict.md`.

## Stage R0 — Freeze candidate

Preflight:

- clean reviewed worktree для candidate artifacts;
- canonical migration catalog содержит ровно 29 versions;
- SHA-256 migration 29 совпадает с указанным в этом документе и baseline manifest;
- `npm.cmd run check:db` проходит;
- generated `supabase/manual_apply_all_migrations.sql` соответствует canonical files;
- runtime suite объявляет и содержит ровно 75 assertions.

Failure: stop. Не исправлять файлы внутри активного rehearsal; создать новую revision и
начать с R0.

## Stage R1 — New disposable baseline

1. Подтвердить clean state уже назначенного disposable Supabase project. Если
   opening guard baseline bundle не принимает состояние, остановиться: очистка
   проекта является отдельной операцией и не входит в candidate bundle.
2. Зафиксировать redacted target identity и независимо доказать, что она не совпадает с
   production identity hash.
3. Применить только migrations 1–28 approved способом для disposable rehearsal.
4. Проверить migration list: exact 1–28 Local/Remote, 29 Local-only.
5. Снять полный BEFORE snapshot и exact policy catalog target tables.
6. Выполнить revised read-only preflight. Все три zero-row categories должны быть пусты,
   включая WTE cross-reference query.

Failure: уничтожить/карантинировать disposable target и начать с нового проекта.
Production не трогать.

SQL Editor-only порядок и подготовленные candidate/checkpoint artifacts описаны
в `HOSTED_DISPOSABLE_MIGRATION_29_CANDIDATE_QUALIFICATION.md`.

## Stage R2 — Forced preflight failure and rollback proof

На отдельной disposable копии baseline либо в гарантированно rollback-only transaction:

1. Создать User A/User B, private template A и custom exercise B.
2. Под legacy pre-29 state создать child template A → exercise B.
3. Зафиксировать policy catalog BEFORE.
4. Запустить exact candidate migration 29 через тот же transactional runner, который
   планируется для apply.
5. Ожидать preflight exception с ненулевым invalid-reference count.
6. Подтвердить отсутствие любого нового policy name и byte-equivalent policy catalog
   BEFORE/AFTER.
7. Подтвердить, что migration ledger не содержит version 29.

PASS означает: lock → preflight exception → полный rollback до первого DROP POLICY.
Если policy catalog или ledger изменились, candidate блокируется независимо от причины.

## Stage R3 — Clean atomic apply

На чистом R1 target без forced-failure fixture:

1. Повторить candidate hash непосредственно перед запуском.
2. Повторить read-only preflight; все mandatory zero-row queries пусты.
3. Применить exact migration 29 один раз transactional migration tooling.
4. Не повторять команду при timeout/неопределённом client outcome; сначала установить
   состояние через read-only migration list и policy catalog.
5. Подтвердить exact migration list 1–29 и единственную запись version 29.

## Stage R4 — Catalog and invariance proof

После однозначного commit:

- target tables имеют RLS enabled;
- на каждой из трёх таблиц ровно четыре canonical authenticated policies;
- legacy policy names отсутствуют;
- нет unexpected permissive или restrictive policies;
- WTE INSERT и UPDATE `WITH CHECK` содержат одновременно parent ownership и exercise
  visibility/canonicality predicates;
- migration-ledger snapshot изменился только в ledger section;
- row counts/fingerprints, ACL, functions, triggers, constraints, indexes и extensions
  совпадают с BEFORE.

Любое отличие вне ожидаемого policy catalog и ledger version блокирует PASS.

## Stage R5 — Runtime qualification

Запустить exact
`supabase/tests/database/rls_global_content.test.sql` на disposable target.

Обязательный результат:

- TAP plan `1..75`;
- zero `not ok`;
- foreign exercise INSERT и UPDATE дают ожидаемый deny;
- own custom и canonical system retarget проходят;
- A/B isolation, anonymous writes, admin workflow и DELETE matrix проходят;
- transaction заканчивается `ROLLBACK`, test fixtures отсутствуют после выполнения.

Дополнительно выполнить application smoke tests для library/template CRUD. Runtime output
сохраняется полностью, без ручного сокращения.

## Stage R6 — Verdict

Reviewer подписывает PASS только если одновременно:

- target доказан как disposable;
- hash exact;
- forced failure сохранил прежний policy catalog и ledger;
- clean apply создал exact expected catalog;
- invariance snapshot чист;
- все 75 pgTAP assertions прошли;
- production remained untouched подтверждено operator и reviewer.

После PASS обновляются Phase 1B Candidate Qualification и approval checklist. PASS
rehearsal не является разрешением production apply: для production требуется отдельный
preflight freeze и execution approval.

## Rollback/containment

- До commit: rely только на полный transaction rollback, затем read-only verification.
- Неопределённый outcome: stop, не retry; сначала list/catalog/snapshot.
- После commit на disposable: сохранить evidence и уничтожить disposable project.
- Production rollback в этом rehearsal отсутствует, потому что production вне scope.
