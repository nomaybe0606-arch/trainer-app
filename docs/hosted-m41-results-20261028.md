# CoachFlow — M41: итог разработки и тестирования,28октября2026

**PASS по разрешённому этапу.** Test DELETE-ME M41. Production остаётся M35. Production-миграции/deployment/OTA/распространениеAPK/commit/push не выполнялись.

| Направление | Итог |
|---|---|
| M41 dry-run и Test apply | PASS:6functions/9explicit business raises. Сначала rollback-репетиция, затем одна транзакция Test M40→M41 |
| Сигнатуры/ACL/RLS/атомарность | PASS. OID и все pg_proc metadata кромеprosrc неизменны. При замене PT409 обратно на40001 каждое тело побайтово равно исходному. Исторические M1–M40 не менялись |
| Hosted редактор/SDK/микроистория | PASS31. Stale identity/set/completion,identical replay,2Authsessions,all/remaining grip↔stance,group slots/continuation/roundoffset,late rollback,client/trainer history isolation. Конфликтные ответы около0.14–0.25с, требование тестов <5с |
| Другие ошибки/перенос | PASS4. Инжектированная поздняя ошибка23514 остаётся HTTP400/23514, граф/даты откатываются; обычный перенос работает |
| Trial/Free/Pro/Auth/RLS | PASS239; signup200;0blockers. 0–6clients,fixed3,lockedchildren,colors/favorites/themes,restore,grace3h,parallel/group sessions,concurrent slot/notice claims,IDOR |
| Hosted referral bonuses | PASS41. Три реальные квалификации/3uniqueoperations/30earned days;2clients,5savedworkouts,3Moscowdays;duplicate/edit/delete/recreate/race protections;Trialqueue,naturalTrial/paidexpiry,Free→bonus→Free/restoration;130day numeric fixture proves no90day cap |
| Истинные serialization failures | PASS локальная native PostgreSQL: настоящий SERIALIZABLE write-skew по-прежнему40001, проигравшая транзакция откатывается. Через hosted PostgREST такой engine-fault отдельно не инжектировался; общих exception handlers/транзакционных настроек M41 не меняла |
| UI «Сохранено»/черновики | PASS actual React headless. PT409 не даёт ложный ack; числовой черновик и прежний граф сохраняются, потерянный ответ сверяется чтением, неоднозначная замена блокирует ввод до readback |
| Production backup/restore M35→M41 | PASS. Реальный retained backup восстановлен на закрытой PG17.6,11checks. Исходные Auth/client/history/set digests сохранены; actual sixM32 bodies отличаются только reviewed codes; beta/no-retro-Trial сохранены. Plaintext-копия удалена |
| APK1.0.0v10 | PASS контрактно, пересборка не требуется. SHA256 508817ad45d4203e4c7249e3b13607097873ffff0ffbaa8ec5cd47552c2bcb7c неизменён. M41 не меняет параметры/returntypes, SDK/UI понимают409. Живой production41 не проверялся, так как он M35; физический Android NOT RUN |
| Types/lint/bundle/PWA | PASS.41migrations exact canonical bundle, pending-only41 reproducible, editor/visual/history/PWA safety suites. APK inspector14checks/459entries и disabled-OTA runtime10PASS |

Суммарно **315 hosted-проверок**, плюс локальные SQL/UI/artifact проверки. Это не заявление об исчерпывающей branch coverage: редкие merge-target reschedule/save guards проверены точной адресной трансформацией и сохранением тела, не все принудительно вызваны через HTTP.

## Что исправлено

M41 supabase/migrations/20261028130000_editor_conflict_http409.sql, SHA256 4bc55f8bafbf983ff28acc3b574126f4f3ba95909164a15c88118491aa155a69.

В allowlist save_workout_plan_atomic/reschedule_workout_atomic/replace_remaining_workout_sets_atomic runtime bases/wrappers и replace_workout_exercise_atomic выбираются только точные явно RAISE40001 с8известными messages.9occurrences в6functions становятсяPT409. Любая неизвестная syntax/message/inventory/metadata вызывает rollback, а не частичный patch. Параметры/returntype,locks,grants,SECURITY DEFINER/INVOKER,search_path,policy и реальная обработка engine serialization не меняются. Сообщения существующих бизнес-конфликтов сохраняются.

PostgREST14.5 на Test не обновлялся. На этой же версии реальные HTTP409 вернулись быстро и перестали запускать retry-loop. [Причина и рекомендуемый HTTP mapping Supabase](https://supabase.com/kb/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions).

## Данные и очистка

После всех прогонов сравнивались29исходных public/private/Auth datasets с baseline доM40. Все digests совпали, исходный Auth-аккаунт1сохранён, fixture schemas0/lock waits0. Все созданные Test users/clients/workouts/customexercises/bonuswallets удалены адресно по tags; original data не удалялись. Синтетические календарные даты менялись только у собственных Test records. Production данные/роли не менялись.

## Отклонения и исправления стенда

- Один CLI-control SQL запрос получил544 при renewal временного SQL login. Actual SDK/APIRPC уже прошли; контрольный доступ/cleanup переведён на direct management API с жёстким DELETE-ME ref, без per-query CLI login churn. Это отдельная проблема инструмента, не замаскированный app hang.
- Backdated Trial после начисления бонуса правильно отвергается22023. Тест теперь задаёт будущий короткий Trial до награды и ждёт реальной серверной границы; защита не отключалась.
- Entitlement не публикует pro_valid_until; paid fixture end берётся из собственного admin SQL RETURNING, затем проверяется naturalexpiry. API ради теста не расширялся.
- RETURN NULL в искусственном BEFORE UPDATE не воспроизводит reschedule guard, расположенный до UPDATE. Неверное ожидание HTTP409 снято; scoped late23514 проверяет отсутствие blanket remapping/partialwrites. Ошибка delimiter временного fixture SQL исправлена в стенде.
- При проверке hidden history учитывается действующий конкретный3h receipt. Срок истекал только у fixture перед проверкой полного запрета; guards не менялись.

Новых причин зависания editor RPC после M41 не обнаружено.

## Backup и APK

Retained production snapshot 2026-10-28T17:33:55.946Z; read-only сравнение 2026-10-28T19:17:33.3606747Z показало неизменность44Auth/public/ledger table-digests. Во время реального cutover всё равно нужны fresh preflight/backup. Это SQL/Auth data restore, не проверка всего managed GoTrue/SMTP/OAuth/rootsecrets.

APK v10 остаётся исходным release APK с production ref, новым постоянным сертификатом и отключённым OTA. Его код не зависит от буквального40001; actual service/PT409/React recovery работают. Изменены release-метаданные requiredSchema41, не бинарный файл. Сертификат/пакет/versionCode сохраняются.

## Готовый production-план

Pending M36–M41: supabase/cutover/20261028140000_initial_production_m41_pending_apply.sql, SHA256 2c2b8cf4d0e66356abe15f6d5ff1fc51ebefaf89bb20f26aaafd9c8b161bf18b. Генератор scripts/prepare-coachflow-initial-cutover.mjs --check. [Актуальный полный rollout/rollback](initial-production-rollout-20261028.md).

Оставшиеся условия первого релиза:

1. Отдельное согласование production M36–M41, ревизии/хэшей,commit/push,Vercel и дальнейшего Telegram.
2. Старые PWA: проверить временный server writer/signup stop/reopen в Test, согласовать окно и завершение текущих форм/тренировок. Этот механизм данной задачей не устанавливался/не квалифицировался. Одна maintenance-страница не блокирует прямой Supabase API.
3. Fresh production preflight и удерживаемый backup на cutover, затем M41 baseline до пользовательских записей.
4. Подтвердить независимое хранение recovery-фразы; USB-key backup уже проверен ранее и не изменялся этим этапом.
5. Physical iPhonePWA/Android acceptance остаётся NOT RUN. Samsung не требуется для выполненной локальной подготовки и не является блокером backend/web подготовки; аппаратную проверку не объявляем пройденной.

Публикация остаётся HOLD по этим условиям, прежний технический blocker SQLSTATE40001 закрыт.
