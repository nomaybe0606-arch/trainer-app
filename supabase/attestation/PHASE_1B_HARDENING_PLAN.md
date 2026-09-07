# Phase 1B — global-content RLS hardening implementation plan

Статус: **план подготовлен; выполнение не разрешено**.

Этот документ является review и планом реализации. Он не создаёт новую
production migration, не разрешает database writes и не заменяет отдельное
execution approval.

## Review verdict

Текущая migration
20260813120000_harden_global_content_rls.sql логически согласована с целью:

- системные exercises остаются readable, но не writable для authenticated;
- trainer может управлять только собственными canonical custom exercises;
- global templates и их children остаются readable, но не writable;
- private templates и children ограничены владельцем;
- template children могут ссылаться только на own custom либо canonical system
  exercises;
- inconsistent rows и неизвестные permissive policies проверяются до policy
  replacement;
- три затрагиваемые таблицы блокируются до preflight;
- SQL не содержит data repair, ACL, function или constraint changes.

Вердикт: **conditionally ready for a new approval cycle, но ещё не
execution-ready**. До применения должны быть закрыты runtime-test, rollback,
lock-window и exact live-policy gates ниже.

## Почему migration 29 нельзя физически дробить сейчас

После утверждённого минимального cross-reference fix migration 29:

- является единственной pending migration;
- закреплена SHA-256
  c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d;
- проверена static RLS gates;
- требует повторного disposable rehearsal и нового финального dry-run.

Предыдущая revision
`2abd683cb04a52087579c0e9e24e361c96c7b38e4a55a2e66bfae1dbc740a3f4`
сохранена в историческом rehearsal evidence, но больше не является текущим
candidate hash.

Разделение SQL на новые migration files или изменение существующего файла
инвалидирует manifest hash, pending-set proof и часть rehearsal evidence. Если
будет принято решение о физическом разбиении, нужно остановить Phase 1B,
создать новый baseline/review cycle и повторить disposable rehearsal.

Рекомендуемая реализация сохраняет **один атомарный database change package**,
но делит работу на независимые release/evidence packages. Внутри atomic package
выделены две логические policy units для review и тестов; они не применяются
отдельно.

## Порядок пакетов

| Порядок | Пакет | Database effect | Можно продолжать при failure |
|---:|---|---|---|
| 0 | 1B-0 Recovery closure | none | нет |
| 1 | 1B-1 Candidate qualification | только disposable/local | нет |
| 2 | 1B-2 Production preflight freeze | read-only | нет |
| 3 | 1B-3 Atomic policy cutover | policy DDL migration 29 | нет |
| 4 | 1B-4 Post-apply proof | read-only | нет |
| emergency | 1B-R Containment/rollback | только по отдельному approval | не применимо |
| deferred | 1B-F Follow-up hardening | не входит в migration 29 | отдельно |

Пакеты выполняются строго последовательно. 1B-3 запрещён, пока 1B-0…1B-2 не
имеют подписанного PASS.

## Package 1B-0 — Recovery closure

### Назначение

Отделить ledger recovery от security hardening и доказать, что production
готова видеть migration 29 как единственную pending.

### Preflight

- Hosted disposable ledger attestation принята reviewer.
- Production metadata-only recovery первых 28 versions отдельно разрешена и
  завершена.
- Свежий migration list: versions 1–28 Local/Remote, version 29 только Local.
- Snapshot после recovery имеет exact 28 versions и accepted stable sections.
- Target project-ref hash совпадает с production manifest.
- CLI остаётся pinned на 2.114.0; npm run check:db проходит.
- Между recovery snapshot и Phase 1B не появилось schema/data/policy drift.

### Риск

**Критический target/history risk.** Неверный target или неполный ledger может
привести к применению исторических migrations вместе с hardening.

### Rollback

Database change отсутствует. При любом mismatch — stop и новый read-only
review. Не исправлять ledger внутри Phase 1B.

### Порядок

Всегда первый. Ledger recovery и migration 29 не объединяются в одну команду,
maintenance window или approval.

## Package 1B-1 — Candidate qualification

### Назначение

Доказать SQL semantics, atomicity и application compatibility вне production.

### Preflight

- Clean checkout и current migration 29 hash
  `c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d`.
- npm run check:db проходит.
- Local/disposable rebuild применяет exact migrations 1–29.
- pgTAP test выполняется под authenticated JWT-контекстом User A/User B.
- Policy catalog после migration содержит ровно четыре reviewed authenticated
  policies на каждой из трёх target tables.
- Отдельный forced-failure rehearsal доказывает полный rollback всей migration,
  включая отсутствие промежуточного policy state.
- Замерен lock acquisition/runtime на реалистичных table sizes.

### Обязательное расширение runtime matrix до approval

Текущий test покрывает основные read/update/insert paths, но план требует также:

- own custom exercise DELETE — allow;
- system exercise DELETE — deny;
- смена trainer_id на другого user или NULL — deny;
- own private template DELETE — allow;
- global template DELETE — deny;
- own private child UPDATE/DELETE — allow;
- INSERT/UPDATE/DELETE child глобального template — deny;
- private template с own client_id — allow;
- private template с client_id другого trainer — deny;
- anonymous role не получает authenticated visibility;
- policy catalog и roles совпадают exact, включая отсутствие restrictive drift;
- приложение проходит smoke tests для library/template CRUD.

### Cross-reference security decision — resolved

Утверждён минимальный fix внутри ещё не применённой migration 29:

- preflight требует zero invalid existing template-child exercise references;
- INSERT и UPDATE `WITH CHECK` разрешают own custom либо canonical system
  exercise;
- SELECT, DELETE, lock scope и остальные пять выявленных cross-reference risks
  не расширяют scope этой migration.

Изменение выполнено явно, поэтому прежний hash и pending-file rehearsal proof
считаются superseded. До нового approval обязательны полный 75-assertion runtime
PASS и повторный disposable rehearsal.

### Риск

**Высокий authorization/regression risk.** Ошибка может заблокировать
легитимный CRUD или оставить write path к system content. Также есть
операционный риск неверного предположения о transactional migration runner.

### Rollback

Только disposable/local reset или transaction rollback. Production rollback на
этом пакете отсутствует, потому что production не затрагивается.

### Порядок

После 1B-0, до production preflight. Любой test gap оставляет Phase 1B pending.
Повторный порядок и evidence contract определены в
`PHASE_1B_MIGRATION_29_REPEAT_DISPOSABLE_REHEARSAL.md`.

## Package 1B-2 — Production preflight freeze

### Назначение

Снять свежий read-only baseline непосредственно перед policy cutover и
заморозить reviewed inputs.

### Preflight

Выполнить и экспортировать:

1. migration_ledger_recovery_snapshot.sql;
2. remote_database_attestation.sql;
3. corrected remote_database_attestation_phase2.sql;
4. preflight/20260813120000_harden_global_content_rls.sql;
5. exact pg_policies export для трёх target tables, включая permissive,
   restrictive, roles, cmd, qual и with_check;
6. active transaction/lock inventory;
7. provider backup/PITR checkpoint metadata.

Обязательные результаты:

- ledger exact 1–28;
- 12 tables, 128 columns, 36 indexes, 18 pre-hardening policies;
- 39 constraints, 12 triggers, 5 application functions;
- 293 system exercises, 7 global templates, 24 children;
- zero inconsistent exercise/template rows;
- zero unexpected permissive policies;
- zero unreviewed restrictive policies;
- Smith exception exact;
- zero cross-tenant/reference-integrity violations;
- все database-owned system rows и global templates рассмотрены;
- backup restore owner, retention и recovery point подтверждены;
- maintenance mode готов до lock acquisition.

Migration preflight использует allowlist policy names, а не сравнение полного
definition. Поэтому exact external policy export является обязательным
компенсирующим gate: одинаковое имя само по себе недостаточно для approval.

### Риск

**Высокий drift/privacy risk.** Preflight exports содержат IDs, names и policy
definitions; их нужно хранить как private production evidence. Изменения между
export и apply делают review устаревшим.

### Rollback

Database change отсутствует. При drift, неизвестной policy, блокировке или
неподтверждённом backup — отменить окно и повторить пакет позже.

### Порядок

После 1B-1. Между финальным export и 1B-3 запрещены schema/policy deploys и
application writes к target tables.

## Package 1B-3 — Atomic policy cutover

### Назначение

Применить только существующую migration 29 одним transactional migration-tool
operation.

### Logical unit C1 — exercise_library

Изменения:

- удалить legacy SELECT + ALL policy family;
- создать отдельные authenticated SELECT/INSERT/UPDATE/DELETE policies;
- system rows readable только при trainer_id IS NULL и is_custom=false;
- writes разрешены только owner custom rows.

Риск: потеря legitimate custom CRUD либо сохранение system write path при
неверном predicate.

Rollback unit: восстановить exact две pre-Phase-1B exercise policies из
подписанного preflight export. Отдельно C1 не откатывается после общего commit.

### Logical unit C2 — workout_templates + workout_template_exercises

Эти две таблицы являются одной неделимой unit: child visibility/write rules
зависят от parent ownership.

Изменения:

- заменить legacy template SELECT + ALL policies четырьмя command-specific;
- запретить trainer-owned is_global=true и reserved category global;
- сохранить own-client validation;
- заменить child SELECT + ALL policies четырьмя command-specific;
- global parent/children readable, но не writable;
- private children writable только через canonical owned parent.

Риск: orphaned application behavior, блокировка legitimate template CRUD,
временная parent/child inconsistency при неатомарном применении.

Rollback unit: одновременно восстановить exact четыре legacy parent/child
policies. C2 нельзя дробить на разные production transactions.

### Общий preflight

- 1B-0…1B-2 PASS и не просрочены.
- Final dry-run предлагает ровно migration 29.
- Maintenance mode активен.
- Нет conflicting long transactions.
- Operator и reviewer повторно подтверждают target hash.
- Prepared rollback/containment procedure доступна, но не находится в
canonical migrations directory.

### Риск

**Высокий, blast radius ограничен тремя таблицами.** SHARE ROW EXCLUSIVE и
policy DDL блокируют writes; неизвестное ожидание lock может продлить outage.
Broad existing grants остаются, поэтому RLS продолжает быть основной защитой.

### Rollback

- Exception до commit: ожидать полный transaction rollback и проверять
  фактическое состояние read-only.
- Timeout/lost output: не повторять; сначала migration list + pg_policies.
- После commit: предпочтительно оставить maintenance mode и выпустить
  reviewed forward fix.
- Emergency restore legacy policies допускается только отдельной
  транзакционной процедурой и approval; она сознательно возвращает прежнюю
  уязвимость и требует последующей recorded forward migration.
- **Не делать automatic rollback через reverted repair**: repair меняет только
  ledger metadata и не восстанавливает policies.

### Порядок

Один apply, одна migration, одна транзакция: lock → in-migration preflight →
C1 → C2 → commit. Никакого SQL Editor partial selection.

## Package 1B-4 — Post-apply proof

### Назначение

Доказать ledger, catalog, data invariance и runtime behavior до снятия
maintenance mode.

### Preflight

Начинается только после однозначно подтверждённого commit. Если client outcome
неизвестен, сначала установить состояние read-only.

### Проверки

- migration list: exact versions 1–29 Local/Remote;
- migration 29 записана ровно один раз;
- target tables имеют RLS enabled;
- exact 12 canonical authenticated policies: четыре на таблицу;
- legacy policy names отсутствуют;
- no unexpected permissive/restrictive policies;
- schema/data/ACL/functions/triggers/constraints/indexes/extensions неизменны;
- system/template/Smith counts и fingerprints неизменны;
- полный User A/User B/anonymous runtime matrix проходит;
- application smoke tests проходят;
- logs не показывают authorization regression.

### Риск

**Средний verification risk.** Слишком раннее снятие maintenance mode может
выпустить непроверенную policy regression пользователям.

### Rollback

При functional regression maintenance mode остаётся активным; перейти к 1B-R.
При PASS сохранить exports и только затем вернуть writes.

### Порядок

Немедленно после 1B-3, до пользовательского трафика.

## Package 1B-R — Emergency containment/rollback

Этот пакет не применяется заранее и требует отдельного incident approval.

Порядок решения:

1. оставить/вернуть maintenance mode;
2. снять read-only ledger и exact policy catalog;
3. определить: transaction rolled back, committed полностью или outcome
   неизвестен;
4. если data/schema invariants нарушены — эскалировать restore owner;
5. при чистом policy regression предпочесть минимальный forward fix;
6. только при критичном outage использовать заранее reviewed transactional
   restore exact legacy policies;
7. после emergency DDL зафиксировать состояние новой forward migration, не
   переписывая history.

Риски rollback:

- legacy ALL policies снова разрешат владельцу превращать свои rows в
  pseudo-system/global state;
- partial restore parent/child policies создаст несогласованную модель;
- metadata revert создаст ложный ledger и потому запрещён.

## Package 1B-F — Deferred follow-up hardening

Не входит в migration 29 и не блокирует её автоматически без отдельного
security decision:

- остальные cross-reference risks из
  `PHASE_1B_CROSS_REFERENCE_AUDIT.md` (`workout_exercises`,
  `workouts.template_id`, `trainer_hidden_exercises.exercise_id`,
  `exercise_library.similar_exercise_id`);
- CHECK constraints для canonical system/private state;
- broad table/default ACL debt;
- SECURITY DEFINER и function EXECUTE hardening;
- direct authenticated DELETE на trainer_profiles.

Каждый пункт требует отдельной migration, preflight, test matrix и rollback
plan. Не объединять их с Phase 1B global-content policy cutover.

## Final approval checklist

Phase 1B-3 может быть предложен к execution approval только когда:

- [ ] production ledger recovery завершена отдельно;
- [ ] exact 1–28 ledger подтверждён;
- [ ] migration 29 hash неизменен и единственная pending;
- [ ] expanded runtime matrix проходит;
- [ ] transactional failure/lock rehearsal проходит;
- [ ] exact production policy definitions reviewed;
- [ ] inconsistent and unexpected policy queries пусты;
- [ ] backup/PITR и maintenance window подтверждены;
- [x] template-child `exercise_id` blocker включён в migration 29;
- [ ] остальные cross-reference risks явно оставлены в approved follow-up;
- [ ] containment/rollback procedure reviewed;
- [ ] отдельный owner approval на один production apply получен.

До выполнения всех пунктов migration 29 остаётся pending.
