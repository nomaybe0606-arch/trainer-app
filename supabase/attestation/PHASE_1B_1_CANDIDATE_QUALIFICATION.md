# Phase 1B-1 — Candidate Qualification

Дата подготовки: 2026-08-22  
Статус: **TEST PACKAGE PREPARED — RUNTIME NOT EXECUTED — CANDIDATE NOT YET QUALIFIED**

## Ограничения этой работы

- Production Supabase не подключалась и не изменялась.
- `db push`, `migration repair`, migration apply и любые remote-команды не выполнялись.
- Migration `20260813120000_harden_global_content_rls.sql` содержит утверждённый
  минимальный WTE `exercise_id` fix и ожидает повторного rehearsal.
- Новая production migration не создавалась.
- Подготовлены только локальный транзакционный pgTAP suite, статические guards и этот отчёт.

## Артефакты

- Runtime suite: `supabase/tests/database/rls_global_content.test.sql`
- Static suite guard: `scripts/check-db-rls.mjs`
- Reviewed candidate: `supabase/migrations/20260813120000_harden_global_content_rls.sql`

Runtime suite содержит 75 assertions, выполняется внутри `BEGIN`/`ROLLBACK` и создаёт
только фиксированные test fixtures. Он предназначен исключительно для чистой local или
disposable базы, где test harness применил migration 29. Запуск против production запрещён.

## Матрица квалификации

### 1. `exercise_library`

Проверяются:

- User A создаёт и читает собственное custom exercise;
- `is_custom=false` запрещён как с owner, так и с `trainer_id IS NULL`;
- превращение собственного custom exercise в system запрещено;
- system exercise доступно для чтения, но недоступно для UPDATE/DELETE;
- User B не читает, не изменяет и не удаляет private exercise User A;
- owner DELETE собственного custom exercise разрешён.

### 2. `workout_templates`

Проверяются:

- User A создаёт и изменяет private template;
- создание `is_global=true` и reserved `category=global` запрещено;
- превращение private template в global запрещено;
- User B не читает, не изменяет и не удаляет private template User A;
- global template читается, но недоступен для UPDATE/DELETE;
- owner DELETE private template разрешён.

### 3. `workout_template_exercises`

Проверяются:

- owner создаёт, читает, изменяет и удаляет child собственного private parent;
- User B не читает, не изменяет, не удаляет и не добавляет child в parent User A;
- global parent и его children читаются, но не изменяются;
- INSERT child в global parent и перенос private child в global parent запрещены;
- недоступное custom exercise User B нельзя привязать к template User A ни через
  INSERT, ни через UPDATE существующего child.

### 4. Anonymous

Для каждой из трёх target-таблиц проверены все write-команды:

- INSERT запрещён с SQLSTATE `42501`;
- UPDATE не изменяет строк;
- DELETE не удаляет строк.

### 5. Admin regression

Admin определяется через существующие `public.user_roles` и `public.is_admin()`.
Проверяются оба независимых свойства:

- административная работа сохраняется: admin читает обращения двух пользователей,
  обновляет status/archive и читает связанные `trainer_profiles` для dashboard;
- admin не получает неявный bypass migration 29: system exercise, global template и
  global template children остаются read-only;
- admin сохраняет обычный owner CRUD для собственных custom/private rows.

### 6. DELETE

Проверены allow/deny paths для exercise, template и template child:

- owner private/custom DELETE — allow;
- cross-user DELETE — zero rows;
- system/global DELETE — zero rows;
- anonymous DELETE — zero rows;
- admin удаляет собственные rows, но не system/global rows.

## Cross-reference qualification gate

Утверждённый минимальный fix добавлен в migration 29. Её новый SHA-256:

`c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d`

Preflight теперь отклоняет существующие template-child references, не соответствующие
owner/canonical-system правилам. INSERT и UPDATE `WITH CHECK` проверяют доступность
`exercise_id`. Runtime suite содержит обязательные deny assertions:

- `User A cannot attach User B inaccessible custom exercise`;
- `User A cannot retarget a private child to User B inaccessible custom exercise`

и positive assertions для retarget к own custom и canonical system exercise.

Static policy-shape gate проходит. Это ещё не runtime evidence: Candidate Qualification
нельзя считать пройденной, пока все 75 assertions и forced-preflight rollback rehearsal
не дадут PASS на clean disposable/local database.

Полная инвентаризация этого класса проблем и варианты sequencing зафиксированы в
`supabase/attestation/PHASE_1B_CROSS_REFERENCE_AUDIT.md`.

## Будущий безопасный запуск

Запуск разрешён только после отдельного подтверждения local/disposable target:

1. Проверить, что Docker/Supabase target является локальным или одноразовым проектом.
2. Выполнить статический gate: `npm.cmd run check:db`.
3. На чистой локальной базе выполнить `npm.cmd run check:db-rebuild`.
4. Сохранить полный TAP output и подтвердить `1..75` без `not ok`.
5. При любом failure остановить Phase 1B; production apply не предлагать.

Команды пункта 3 в рамках подготовки этого отчёта не выполнялись.

## Exit criteria 1B-1

- [x] Полная runtime matrix подготовлена.
- [x] A/B, anonymous, admin и DELETE сценарии представлены.
- [x] Suite полностью транзакционный и заканчивается `ROLLBACK`.
- [x] Static guard сверяет plan с 75 executable assertions и обязательные сценарии.
- [x] Cross-reference blocker закрыт в текущем тексте migration 29.
- [ ] Runtime suite выполнен на clean local/disposable database.
- [ ] Все 75 assertions прошли.
- [ ] Forced invalid-reference preflight доказал полный transaction rollback.
- [ ] Новый candidate hash прошёл повторный disposable rehearsal.

Итог: migration 29 сохраняет статус **conditionally ready**, но пакет 1B-1 остаётся
**pending / not qualified** до runtime и repeat-rehearsal evidence.
