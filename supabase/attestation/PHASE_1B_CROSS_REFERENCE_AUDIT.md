# Phase 1B — Cross-reference authorization audit

Дата: 2026-08-22  
Статус: **DESIGN REVIEW ONLY — NO DATABASE APPLY — DECISION REQUIRED**

## Scope и ограничения

Проверены все foreign-key связи public application tables, финальные RLS policies и
browser write paths. Этот аудит ничего не применяет и не является migration.

- `20260813120000_harden_global_content_rls.sql` изменена только после явного
  approval минимального WTE fix.
- Текущий SHA-256 migration 29:
  `c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d`;
  он supersedes прежний
  `2abd683cb04a52087579c0e9e24e361c96c7b38e4a55a2e66bfae1dbc740a3f4`.
- Новая production migration не создавалась.
- Supabase CLI и remote database не использовались.

## Модель угрозы

Foreign key доказывает только существование target row. Он не доказывает, что row
видима текущему пользователю или принадлежит его tenant. FK-проверка поэтому не
заменяет authorization check.

Даже когда RLS скрывает данные target при последующем SELECT, чужая ссылка может:

- создать UUID-existence oracle по различию success/foreign-key error;
- испортить domain semantics;
- вызвать cross-tenant `CASCADE`/`SET NULL` side effect;
- при `ON DELETE RESTRICT` заблокировать owner удаление собственной строки.

Проверка выполняется на каждом INSERT и UPDATE reference column. Проверки только на
SELECT или только на INSERT недостаточно.

## Результаты аудита

### Риски и принятое состояние

| Source reference | Текущая защита | Чужая private ссылка | Недоступный system/global target | Риск | Решение |
|---|---|---:|---:|---|---|
| `workout_template_exercises.exercise_id -> exercise_library.id` | Revised migration 29 проверяет parent и доступный exercise target | Нет после migration 29 | Неканонический target отклоняется | Critical blocker закрыт статически; runtime pending | Реализовано: preflight + inline `EXISTS` в INSERT/UPDATE `WITH CHECK` |
| `workout_exercises.exercise_id -> exercise_library.id` | Policy проверяет только owned `workout_id` | Да | Да | Critical: тот же `RESTRICT` DoS и semantic corruption | Новые command-specific policies либо усиленный ALL `WITH CHECK` с exercise `EXISTS` |
| `workout_exercises.original_exercise_id -> exercise_library.id` | Не проверяется | Да | Да | High: history poisoning, UUID oracle, чужой DELETE вызывает `SET NULL` | В том же `WITH CHECK`: NULL либо разрешённый exercise target |
| `workouts.template_id -> workout_templates.id` | Workout policy проверяет owner и owned `client_id`, но не template | Да | Да | High: foreign template reference и cross-tenant `ON DELETE SET NULL` | Добавить NULL/accessible-template `EXISTS` в workout INSERT/UPDATE check |
| `trainer_hidden_exercises.exercise_id -> exercise_library.id` | Проверяется только `trainer_id = auth.uid()` | Да | Да | Medium: UUID oracle и cross-tenant `ON DELETE CASCADE` | Усилить INSERT/UPDATE `WITH CHECK` доступным exercise target |
| `exercise_library.similar_exercise_id -> exercise_library.id` | Owner/custom policy source row; target не проверяется | Да | Да | High: classification/history poisoning и cross-tenant `SET NULL` | Constraint trigger: при non-NULL разрешать только canonical system exercise |

Под «разрешённым exercise target» понимается ровно:

```sql
(exercise.trainer_id = (SELECT auth.uid()) AND exercise.is_custom = true)
OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
```

Под «разрешённым template target» понимается ровно:

```sql
(template.trainer_id = (SELECT auth.uid())
 AND template.is_global = false
 AND lower(btrim(template.category)) <> 'global')
OR (template.trainer_id IS NULL AND template.is_global = true)
```

После migration 29 canonical system exercise и global template доступны authenticated
пользователю. Поэтому «недоступный system/global target» означает inconsistent row,
который не соответствует этим canonical predicates. Preflight должен отклонять его,
а write check — не позволять создать новую ссылку на него.

### Связи, уже защищённые

| Source reference | Почему cross-tenant ссылка запрещена | Дополнительный механизм |
|---|---|---|
| `trainer_profiles.id -> auth.users.id` | Profile policy требует `id = auth.uid()` | Не нужен |
| `clients.trainer_id -> auth.users.id` | Clients policy `USING/WITH CHECK trainer_id = auth.uid()` | Не нужен |
| `exercise_library.trainer_id -> auth.users.id` | Migration 29 требует owner + `is_custom=true` для writes | Не нужен |
| `workout_templates.trainer_id -> auth.users.id` | Migration 29 требует owner private canonical state | Не нужен |
| `workout_templates.client_id -> clients.id` | Migration 29 явно требует NULL либо client текущего trainer | Не нужен |
| `workout_template_exercises.template_id -> workout_templates.id` | INSERT/UPDATE проверяют owned private canonical parent | Не нужен |
| `workouts.trainer_id -> auth.users.id` | Workout `WITH CHECK` требует `trainer_id = auth.uid()` | Не нужен |
| `workouts.client_id -> clients.id` | Workout `WITH CHECK` требует client текущего trainer | Не нужен |
| `workout_exercises.workout_id -> workouts.id` | Child `USING/WITH CHECK` проверяет owned workout parent | Не нужен |
| `workout_exercise_sets.workout_exercise_id -> workout_exercises.id` | Policy проходит через workout_exercises к owned workout | Не нужен |
| `client_measurements.client_id -> clients.id` | Policy требует owned client parent | Не нужен |
| `trainer_hidden_exercises.trainer_id -> auth.users.id` | `WITH CHECK trainer_id = auth.uid()` | Не нужен |
| `feedback.user_id -> trainer_profiles.id` | INSERT policy требует `user_id = auth.uid()`; UPDATE только admin | Не нужен |
| `user_roles.user_id -> auth.users.id` | Authenticated имеет только SELECT own role; write grant/policy отсутствует | Не нужен |

Referential actions (`CASCADE`, `SET NULL`) выполняются системой и не должны зависеть от
обычного user RLS. Безопасность обеспечивается запретом создать cross-tenant reference
до того, как такой action станет возможен.

## Почему RLS и trigger используются по-разному

### Inline RLS `WITH CHECK`

Для ссылок между разными таблицами inline `EXISTS` является минимальным механизмом:

- проверяет INSERT и новое состояние UPDATE;
- использует тот же canonical predicate, что SELECT target;
- не создаёт callable `SECURITY DEFINER` helper и UUID oracle;
- позволяет trusted migration/service workflow отдельно от authenticated RLS.

`USING` продолжает определять, какую source row пользователь может изменять. Проверка
нового foreign key обязательно находится в `WITH CHECK`.

### Constraint trigger для `similar_exercise_id`

`similar_exercise_id` — self-reference внутри `exercise_library`. Прямой subquery к
`exercise_library` из policy этой же таблицы создаёт риск recursive RLS evaluation.
Кроме того, product semantics сильнее tenant visibility: closest analogue должен быть
только canonical standard/system exercise, а не другое custom exercise пользователя.

Минимальная design-модель:

1. Перед DDL проверить, что каждый non-NULL `similar_exercise_id` указывает на
   `trainer_id IS NULL AND is_custom = false`.
2. Создать narrowly-scoped trigger function с фиксированным `search_path`.
3. Для INSERT/UPDATE при non-NULL target проверять canonical system row и при нарушении
   выдавать generic exception без раскрытия target details.
4. Запретить прямой EXECUTE функции для `PUBLIC`, `anon`, `authenticated`.
5. Создать `CONSTRAINT TRIGGER` `AFTER INSERT OR UPDATE`, initially immediate.

Trigger обеспечивает domain invariant для любого writer, включая trusted paths. Если
trusted seed tooling должен иметь исключение, это должно быть отдельным явным решением,
а не зависимостью от caller role.

## Минимальное исправление blocker migration 29 — реализовано, не применено

Утверждённый patch ограничен `workout_template_exercises`:

1. В migration preflight добавить zero-row assertion для existing child rows, где
   exercise не является owned custom exercise parent owner либо canonical system row.
2. В `Trainers create exercises in own private templates` добавить второй `EXISTS`
   для разрешённого `exercise_id`.
3. В `Trainers update exercises in own private templates` добавить тот же `EXISTS`
   только в `WITH CHECK`.
4. `USING`, SELECT и DELETE policy не усложнять: owner должен иметь возможность удалить
   invalid row при incident cleanup; preflight и future writes не дадут такой row.
5. Добавить positive/negative pgTAP для own custom, canonical system, foreign custom и
   inconsistent target на INSERT и UPDATE.

Это наименьшее изменение, которое закрывает текущий 1B-1 blocker без расширения lock
scope migration 29 на другие таблицы.

## Варианты sequencing

### Вариант A — revise pending migration 29 (выбран)

После полученного design approval выполнены пункты 1–2; остальные ещё pending:

1. Изменить только preflight и две child write policies migration 29 — выполнено.
2. Пересчитать hash и признать прежний reviewed hash устаревшим — выполнено.
3. Обновить hash manifests/evidence, повторить static review и clean disposable rehearsal.
4. Запустить все 73 Phase 1B-1 assertions; требовать полный PASS.
5. Повторить final dry-run и подтвердить, что pending остаётся только migration 29.

Плюсы: migration 29 не deploy-ится с известным gap; candidate boundary остаётся
самодостаточной. Минус: прежняя hash attestation становится недействительной и должна
быть полностью обновлена.

Остальные пять risks не следует незаметно добавлять в migration 29: это расширит её
scope на `workouts`, `workout_exercises`, `trainer_hidden_exercises` и trigger/function
DDL. Для них нужен отдельный будущий package после отдельного review.

### Вариант B — оставить hash 29 и подготовить отдельную future migration

Будущая migration закрывает все шесть risk references, включая WTE blocker. Тогда:

1. Migration 29 нельзя аттестовать как самостоятельный полный cross-reference fix.
2. 1B runtime qualification проводится для composite state `29 + follow-up`.
3. Обе migration применяются под write freeze без пользовательского трафика между ними.
4. Нужны отдельные preflight, locks, rollback и hash для follow-up.

Плюс: сохранён текущий hash 29. Минусы: известный gap существует между commits, scope и
операционный rollback сложнее. Этот вариант приемлем только при гарантированном write
freeze и явном изменении Phase 1B exit criteria.

## Рекомендованный план

1. Variant A для узкого WTE blocker утверждён и реализован локально.
2. Заново выполнить qualification текущего hash; до PASS migration не применять.
3. Отдельно спроектировать future Cross-reference Integrity package для:
   `workout_exercises`, `workouts.template_id`, `trainer_hidden_exercises` и
   `exercise_library.similar_exercise_id`.
4. До любого DDL добавить read-only preflight counts и детальные private evidence queries
   для каждой invalid-reference категории.
5. Расширить runtime suite positive/negative INSERT и UPDATE cases для всех шести risks.
6. Не предлагать production apply, пока WTE assertions, новый hash review и disposable
   rehearsal не дадут PASS.

## Decision gate

- [x] Утверждено: revise migration 29 для WTE blocker.
- [ ] Утверждена semantics `similar_exercise_id`: canonical system only.
- [ ] Утверждена semantics hidden exercises: own custom + canonical system.
- [ ] Утверждена semantics workout template reference: own private + canonical global.
- [ ] Подготовлены zero-row preflight queries для всех risk categories.
- [x] Подготовлены runtime tests для WTE INSERT/UPDATE positive и negative paths.
- [ ] Подготовлены runtime tests остальных пяти deferred risk references.
- [ ] После любого изменения повторены hash review и disposable rehearsal.

До закрытия decision gate Phase 1B-1 остаётся **pending / not qualified**.
