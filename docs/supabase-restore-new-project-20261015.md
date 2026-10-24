# Новый Supabase для проверки восстановления CoachFlow

Дата плана: 15 октября 2026. Новый target ещё не создан/не проверен. Разрешена только подготовка; **production-данные не выгружать и не копировать до отдельного подтверждения владельца**. Не использовать DELETE-ME-CoachFlow как restore-target. Production/Vercel/оба действующих OTA-канала остаются без изменений.

## Действия владельца — можно сделать с телефона

1. Открыть [Supabase Dashboard](https://supabase.com/dashboard), выбрать свою организацию и **New project**. Не выбирать production или DELETE-ME-CoachFlow и не нажимать Restore/Delete/Reset у существующих проектов.
2. Назвать новый проект **DELETE-ME-CoachFlow-Restore-20261015**. Это новый пустой проект, без шаблонов, подключения Git/Vercel, импортов SQL и копирования существующей базы.
3. Сгенерировать **новый отдельный database password**, сохранить в своём менеджере паролей. Не использовать пароль production. Пароль, service_role/secret key и connection string с паролем в чат не отправлять; .env проекта не менять.
4. Выбрать Frankfurt / eu-central-1, если доступен. Обычного минимального ресурса достаточно начать проверку пустого стенда. Если Dashboard требует платного тарифа/дополнительной оплаты, сначала остановиться и сообщить стоимость: автоматически оплачивать или удалять существующие проекты ради квоты не нужно.
5. Дождаться состояния Healthy/Active. Для первого приёма target нужен PostgreSQL17, поскольку источник PG17.6. Если при создании есть выбор версии — выбрать 17; если выбора нет, оставить созданный проект пустым и сообщить об этом. Версию и совместимость Auth мы проверим до любого импорта. Несовпадение версии не обходить удалением Auth-колонок или обновлением production.
6. Только **в новом проекте**: Authentication → Sign In / Providers (или General configuration) → выключить **Allow new users to sign up** и **Allow anonymous sign-ins**. Email provider оставить включённым, Confirm email оставить включённым. Отключение signup сохраняет вход существующих пользователей; настройка подтверждается [документацией Auth](https://supabase.com/docs/guides/auth/general-configuration).
7. Не настраивать production SMTP/OAuth providers/Auth hooks, не добавлять production redirect URLs. Site URL оставить локальным, без production origin. Не приглашать пользователей и не отправлять reset/magic links. При необходимости эти настройки target позже проверит агент без отправки писем.
8. Не создавать таблицы, пользователей, Storage buckets, Edge Functions, cron/jobs/webhooks и не применять M1–M37. Все эти действия до restore меняют исходное пустое состояние. Не подключать к target Android/PWA.
9. Прислать **только Project ref либо ссылку Dashboard нового проекта** и фразу «проект создан». Ref и ссылка без ключей не являются DB-паролем. На этом этапе разрешение на копирование данных не требуется и не подразумевается.

Далее агент проверит, что это третий, отдельный ACTIVE_HEALTHY проект: ref отличается от production `hcmkxgdavtxeeekvucis` и Test `njoazsdgeehxvaieyodw`; имя и PG version корректны; пользовательские public/Auth/Storage данные отсутствуют. Системные таблицы, служебные Auth migration records и provider-функции допустимы и не означают, что проект уже содержит app-данные. Автоматического удаления неизвестных объектов не будет.

## Приёмка пустого target перед данными

- Сохранить allowlist ровно нового ref в отдельной конфигурации restore вне .env и без изменения root Supabase link. Во всех write-командах — явный target, проверка имени/ref/marker/пустоты. Блокировать production/Test refs.
- Сверить PG major, extension versions, Auth/Storage schemas и миграции managed services. Сохранить baseline служебной схемы target. При несовместимости — STOP и согласование конкретного решения, без пропуска таблиц.
- Получить безопасный существующий доступ. Пароли не писать в argv/логи/отчёты и не сохранять в репозитории; использовать отдельный защищённый локальный механизм. Если доступ недоступен — остановиться. Production DB password не сбрасывать.
- Cloud target не является офлайн-карантином. До импорта проверить API/SQL доступ, signup, SMTP, hooks, jobs/webhooks; никакие production-исходящие действия не должны запускаться. IP restrictions БД не закрывают Auth/PostgREST/Storage HTTPS API — [ограничение Supabase](https://supabase.com/docs/guides/platform/network-restrictions). Не публиковать target URL/keys в приложениях. Любые ограничения target-only и временные grants должны быть записаны; итоговую безопасность проверять после восстановления исходных RLS/ACL.
- Не переносить production JWT/signing/API/SMTP/OAuth secrets в стенд. Не запускать восстановленные cron/webhooks/Edge Functions, пока не проверены их назначения и отключение побочных действий. Если это невозможно обеспечить до копии — STOP.
- Подготовить PG17 pg_dump/pg_restore/psql, TLS-подключение и шифрованное хранилище backup. Docker на текущем ПК отсутствует; облачный target не устраняет потребность в подходящем инструменте экспорта. До выполнения будет выбран portable PG17 client либо другой разрешённый runtime. Само создание проекта ничего в production не экспортирует.

## Что войдёт в полноценное восстановление

| Компонент | Что сохраняем и как проверяем |
|---|---|
| Auth | UUID пользователей, password hashes, identities/provider bindings, metadata, подтверждения; существующие Auth sessions/refresh tokens/MFA и остальные непустые Auth tables — с проверкой версии и связей. Пароли пользователей не сбрасываем, реальными аккаунтами в стенд не входим. Auth migrations не смешиваем с app ledger. |
| Public schema и данные | trainer_profiles; clients и client_measurements; exercise_library/hidden/favorite exercises; templates и упражнения/группы шаблонов; workouts, workout_exercises, workout_exercise_sets и группы/слоты; user_roles/feedback и **все другие существующие таблицы источника**, даже если не перечислены здесь. Перед backup получить окончательную инвентаризацию. |
| Серверная логика и безопасность | Functions/RPC и их overloads, security definer/invoker, owners, search_path, EXECUTE grants; RLS enabled/forced и policies для каждого действия; table/column ACL/default privileges; triggers и зависимости, индексы, constraints/FK, sequences и их значения. Не заменять восстановленную защиту упрощёнными тестовыми policies. |
| Управляемые схемы | Пользовательские triggers/functions/policies/indexes в auth/storage, которые стандартный schema dump может пропустить. Отдельно сверить определения с источником и совместимость с target; provider-owned структуру не перезаписывать вслепую. |
| Migration ledger | Полные schema/data `supabase_migrations`, exact M1–M35 на момент последней read-only проверки. M36/M37 не являются частью текущего production backup и не применяются автоматически. Исторические миграции поверх восстановленной схемы повторно не запускать. |
| Связи | Те же UUID; auth.users → trainer_profiles/clients/workouts и дочерние записи; связь упражнений, групп, слотов и подходов; отсутствие orphan rows. Никакой генерации новых UUID для восстановленных данных. |
| Storage | Bucket/object metadata плюс реальные файлы отдельно. Последняя инвентаризация: пусто; перед backup повторить. SQL backup не содержит файлов Storage. |
| Extensions/прочие схемы | Проверить все пользовательские схемы, роли и extensions. PG17.6: pg_stat_statements, pgcrypto, plpgsql, supabase_vault, uuid-ossp. Vault/pgsodium/cron/foreign servers/publications/subscriptions — инвентаризация до копии, секреты не печатать, внешние задания не запускать. Сейчас Vault пуст, labels pgsodium нет, cron schema не обнаружена. |
| Внешняя конфигурация | Auth settings, redirect allowlist, OAuth/SMTP, JWT/API key strategy, PostgREST settings, Storage settings и Edge Functions — отдельный защищённый инвентарь/процедура восстановления. Последняя проверка Edge Functions: 0. Production credentials не импортировать в стенд, использовать собственные target keys. |
| Локальные данные устройства | Не входят в Supabase backup: browser/native session storage и несинхронизированные workout drafts. Их сохранность проверяется отдельным APK-тестом. |

Стандартный workflow и отдельное сохранение migration history/custom Auth/Storage objects описаны в [Supabase backup/restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore). Различия managed schemas и версий требуют отдельной приёмки — [Supabase restore](https://supabase.com/docs/guides/self-hosting/restore-from-platform).

Для Auth нужно различать целостность записей и переносимость сессий: существующие session records/hashes должны сохраниться, но production access JWT не станет валидным для нового проекта с другими signing keys/issuer. Такая переносимость между проектами не заявляется. В стенде проверяем Auth через отдельного synthetic user, созданного там после сверки восстановленных данных; production keys ради этого не копируем. План аварийного восстановления в исходный проект должен отдельно учитывать сохранность его защищённой конфигурации и ключей.

## План после отдельного подтверждения backup/restore

1. Указать подтверждённый новый ref, владельца копии, срок хранения, шифрованную директорию и способ доступа. Согласовать read-only экспорт production и запись **только** в этот target. Новое разрешение должно явно охватывать реальную production-копию, а не только создание проекта.
2. Повторить read-only инвентаризацию источника, сверить M35 baseline и DDL/ledger. Получить консистентную data snapshot, включая Auth и app/ledger данные: по возможности общий exported snapshot для необходимых фильтрованных экспортов в read-only transaction. Несогласованные дампы разных моментов не выдавать за атомарную копию. Если source не позволяет этот способ, представить конкретный альтернативный план до выгрузки.
3. Отдельно сохранить schema/roles, managed-schema customizations и platform inventory. Проверить, что CLI filters не исключили нужные Auth/ledger/private данные. Не запускать plain dump с непроверенными provider internals и не подставлять M1–M35 вместо отсутствующих объектов.
4. Создать шифрованный архив и manifest: time/snapshot, PG/extension/service versions, файлы/размеры/хэши, schema/ledger fingerprints, counts/data digests. Не выводить rows/пароли/metadata пользователей в отчёт. Проверить читаемость архива и соответствие manifest.
5. Ещё раз проверить target allowlist/пустоту/изоляцию и совместимость. Restore — stop-on-error и транзакционно для согласованного SQL набора. Если временно выключаются triggers на target при загрузке, вернуть их режим и отдельно проверить FK/constraints/trigger effects после данных: одного успешного COPY недостаточно.
6. До synthetic smoke сравнить source snapshot и восстановленный target: exact tables/counts/digests, Auth UUID/hash integrity/identities, ledger, RLS/ACL/RPC/triggers, FK/orphans, sequences и группы тренировок. Зафиксировать разрешённые target-only provider-различия. Любое потерянное поле/таблица или ослабление защиты — FAIL/STOP.
7. Создать отдельного synthetic target-only пользователя без писем и входа в реальные аккаунты. Проверить реальный Auth login/session refresh, PostgREST, RLS positive/negative/IDOR, RPC и атомарные операции обычной/групповой тренировки. Проверить не только успех, но и отказ чужому пользователю. Удалить лишь synthetic fixture и сверить, что восстановленные данные остались прежними.
8. Вынести PASS только при полном успешном restore и проверках. Обязательные нерешённые несовместимости — блокер релиза. Не применять M36/M37 на source/target автоматически: rehearsal миграций требует отдельного согласования и идёт после доказательства исходного восстановления.
9. После проверки защитить/остановить target по согласованному плану хранения. Не удалять проект или backup автоматически; удаление и срок хранения согласовать отдельно.

## Критерии остановки

Неверный target ref, неизвестные существующие данные, отсутствие согласия на копию, недостаточный доступ/необходимость сменить production password, несовместимость Auth/PG, неполный/неконсистентный экспорт, небезопасное хранилище, незаблокированные побочные действия, ошибка SQL/сверки/RLS/Auth — STOP. Production rollback/restore этот сценарий не выполняет.

Текущий итог: **PLAN PREPARED; TARGET NOT CREATED/VERIFIED; PRODUCTION EXPORT NOT AUTHORIZED; BACKUP/RESTORE NOT RUN**.
