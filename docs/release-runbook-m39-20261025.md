# CoachFlow: выпуск M39 и восстановление при ошибке

Статус: план подготовлен и локально отрепетирован; production NO-GO. Публикация, production SQL, установка поверх рабочего APK, commit/push требуют отдельных решений владельца. Этот документ не является таким разрешением.

## Что подтверждено сейчас

- Из DELETE-ME-CoachFlow / njoazsdgeehxvaieyodw создан настоящий согласованный custom-format pg_dump PostgreSQL17.6: auth, public, coachflow_private, supabase_migrations. TLS и REPEATABLE READ READ ONLY проверены. Тестовый проект не очищался; его приложение/пользовательские таблицы в конце совпали с исходными полными digest.
- Восстановлены реальные Auth rows, identities, sessions, custom Auth triggers, функции и migration ledger. Данные/тела функций совпали; public/private RLS, table/column ACL и constraints сверены с действующим Test. NULL ACL владельца сравнивается через PostgreSQL acldefault, права не игнорируются.
- В первой локальной копии добавлена только синтетическая активность, затем выполнены независимые dump/restore: Trial, активный бонус, внешний billing-period, beta, Free, незавершённое приглашение, четыре награды, избранное/темы, закрытые клиенты и tombstones. Награды не удвоились, постоянные коды не сменились, queued seconds не расходовались вместе с Trial/внешним Pro.
- Реальный поздний отказ CREATE POLICY с event trigger ENABLE ALWAYS откатил всю restore-транзакцию: перенесённые таблицы отсутствовали, прежний sentinel остался. Повреждённый AES-GCM архив отвергался до записи в БД. Первый тестовый guard без ENABLE ALWAYS не сработал в replica-режиме; это исправление стенда, не изменение приложения/прав.
- M35 backup→restore→pending M36–M39 отрепетирован отдельно на синтетической Auth-модели и фактических шести M32 definitions из Test, ранее аттестованных против источника. Beta сохранился, старым пользователям Trial не выдан, история сохранена, replay отвергнут, новая регистрация получила 14 дней и одну реферальную связь.

Ссылки: [результаты текущего этапа](release-review-results-20261025.md), evidence supabase/attestation/evidence/release_review_20261025/.

## Границы резервного копирования

Это успешная репетиция SQL-восстановления M39 на локальном PostgreSQL17, а не доказательство свежей production-копии или запуска полного Supabase после аварии. Production в этом этапе вообще не подключался. Настоящий hosted GoTrue/SMTP/OAuth/Storage/Realtime/Auth callback recovery на восстановленной локальной БД не запускался; API-проверки использовали настоящий PostgREST и временные JWT только синтетических локальных аккаунтов. Роли для локального restore создавались без исходных паролей; provider-owned Auth ownership не приравнивается к локальному postgres-superuser. Права приложения и тела Auth-функций проверены отдельно.

Перед production окном нужен свежий read-only экспорт именно production и согласованное хранение на весь период отката. В источнике проверить Storage objects/buckets, Vault/pgsodium, cron, extensions, Auth hooks и внешние зависимости. В проверенном Test Storage/Vault были пусты; из этого не следует, что они пусты в production. SQL backup не содержит сами Storage-файлы; их копируют/проверяют отдельно при наличии. JWT signing keys, SMTP/OAuth secrets, домены/redirects, webhook конфигурация и пароли DB-ролей требуют отдельного защищённого inventory и процедуры, а не печати в логи или безусловного переноса между проектами.

В текущем этапе временные Auth/DB копии были защищены ACL пользователя+SYSTEM; архивы AES-GCM, ключи/credentials DPAPI CurrentUser. Локальные PG data files хранились только под этими ACL, сервер слушал 127.0.0.1 с SCRAM-паролем. Все копии/ключи/локальные базы удалены после проверки. Это НЕ сохраняемая disaster-recovery копия и не независимый backup signing-ключей. Физическое стирание SSD не заявляется.

## Готовность старого APK

1. Проверены семь имеющихся локальных копий com.coachflow.app: известный versionCode1, одинаковый сертификат b994befd4df16fccf5ca0fd3092a3ed6e703a4409b2c6011bf41fc9f79cfe8ed. Локальный keystore восстановлен из зашифрованного комплекта, реально подписал canary, исходный ключ не изменён. Это прежний AndroidDebugKey; новый произвольный release-сертификат поверх существующей установки не подойдёт. Пригодность этой signing-стратегии для RuStore отдельно не подтверждена.
2. Сверить ВСЕ фактически раздававшиеся APK, не только локальные файлы. Новый versionCode должен превышать максимальный production-package versionCode. Testv8 имеет другой applicationId и не задаёт номер production-обновления.
3. До сборки определить постоянный production HTTPS manifest URL и публичный URL приглашений; утвердить custody ключей и проверить независимую зашифрованную копию с отдельно хранимой фразой. Эти решения владелец отложил; flags не менялись.
4. В production-кандидате явно enableM35Bridge=true. Проверенный bridge принимает только подтверждённую M35-схему; auth/сеть/permission ошибки не превращаются в legacy/Pro. После первого M39 ответа backend contract pin запрещает downgrade. Подписанный OTA trial-v1 до серверного перехода не применяется.
5. Реферальный RPC существует только после M39. Не начинать приглашения/рекламировать бонусы до cutover; до него экран новой функции может показать недоступность сервера. Обычные M35-сценарии проверены отдельным bridge-тестом. Не выдавать это за реальную работу рефералов на старом backend.
6. Сначала отдельный безопасный original-package стенд с синтетическим аккаунтом и сетевой изоляцией от production. Предпочтительно отдельное устройство/профиль/эмулятор. На Samsung владельца — только после отдельного подтверждения конкретного APK и сценария. Не подменять Test backend/key в production flavor и не запускать штатный production Auth ради пробной регистрации.
7. До install проверить сертификат, applicationId, versionCode, native public key/runtime/API compatibility, отсутствие Test ref/CA и private keys. Снять защищённый baseline и пригодную копию локальных данных; резервирование рабочей release-сборки может быть недоступно Android. Если сохранность не обеспечена — STOP.
8. Только install-r, без uninstall/clear/-d. Проверить persistent/session Auth, все recovery/settings, history/sets/group IDs и значения, обычные/групповые/параллельные тренировки, перезапуск, OTA и fallback. Не допускать production writes тестового сценария. Сейчас actual original-package upgrade NOT RUN; успешные Test v5→v7→v8 его не заменяют.

## Перед окном обслуживания

1. Владелец утверждает source revision, migration hashes, APK/web/OTA hashes, окно, исполнителя и путь свежей удерживаемой копии. Перед commit/push проверить именно manifest подготовленных файлов и deployment policy ветки; push не равен разрешению production deployment.
2. Выполнить свежий read-only production preflight: точный ledger, schema drift, actual M32 wrappers, beta UUID/account correspondence, Auth/Storage/extensions/RLS/RPC. Последний известный production ledger был M35; сегодня он не перечитывался. Если отличается — STOP, а не автоматический repair.
3. Завершить активные M35-тренировки: старый backend не создавал receipts, задним числом grace не выдать. Закрыть формы, сверить подтверждённые сохранения с сервером и сохранить локальные черновики.
4. Обеспечить согласованную остановку старых клиентов, регистраций и фоновых API-записей. Vercel-страница обслуживания не блокирует прямой Supabase API старого APK. Проверенного общего серверного writer-gate в текущем этапе не внедряли. Если остановку нельзя обеспечить — STOP.
5. Создать свежую согласованную production M35 backup-копию и подтвердить пригодность по отрепетированному формату. Доступ к production для этого предоставляется отдельно; временный privileged role на production здесь не создавался. Не запускать старые prepare-access скрипты автоматически.
6. Проверить производственную HTTPS-доставку без ключей в public: TLS, MIME, no-store manifest, immutable ZIP, CORS, подпись metadata/ZIP, SHA256, min/max native version/runtime/API contract, blocked bundles/rollback. Канал Test не переиспользовать.

## Согласованное применение

- Использовать только новый pending-only файл supabase/cutover/20261025120000_trial_referrals_pending_apply.sql. Генератор scripts/prepare-referral-production-cutover-20261025.mjs --check сверяет воспроизводимость. Хэши находятся в output/release-review-20261025/pending-m36-m39.json. Ни этот файл, ни полный migration bundle не запускались на production.
- Он требует точный M1–M35 ledger и отсутствие Trial/referral объектов, проверяет наличие подтверждённого beta UUID, выполняет M36/M37/M38/M39 и записи ledger в ОДНОЙ транзакции, затем transactional NOTIFY. Auth signup lock M36/M39 удерживается до COMMIT. Beta email/account correspondence проверяется отдельно в preflight: наличие UUID само по себе не подтверждает личность.
- lock_timeout5s, statement_timeout120s. Ошибка/timeout — весь apply откатывается, публикацию/возобновление работы не продолжать. Повторный запуск на M39 отказывается до повторного DDL. Если production уже не M35 — этот файл неприменим, нужен отдельный точный pending-plan.
- Не запускать manual_apply_all_migrations.sql на существующей БД. Старый M36/M37-only wrapper не считать достаточным для реферального релиза. Исторические миграции не переписывать.
- После COMMIT, ДО открытия записи: проверить ledger39/hashes, schema cache, beta/no-retro-Trial, row counts, RLS/column ACL/guarded RPC, новые Auth hooks и отсутствие открытых private таблиц. Никаких синтетических пользователей/тренировок в production без отдельного решения.
- Сделать дополнительный удерживаемый backup согласованной M39 baseline до пользовательских записей. Это предпочтительная точка восстановления для текущего M39-клиента. Затем только утверждённые APK/web/production OTA canary, проверка устройства/авторизации/сохранений и контролируемое открытие записи.

## При ошибке

1. Остановить новые записи и распространение неисправной сборки/manifest; не удалять локальные черновики и не сбрасывать сессии.
2. Если apply не COMMIT: проверить rollback/старый ledger и продолжить анализ на M35. Не публиковать frontend, требующий M39.
3. Если backend уже M39, а проблема в UI/OTA: предпочтителен последний проверенный M39-совместимый web/native пакет или исправление вперёд. Не откатывать к старому clients.select('*'), не открывать color_label/RLS и не очищать backend pin. Native rollback возвращает к embedded APK, а не гарантированно к любой предыдущей скачанной OTA; embedded должен поддерживать текущий API. Failed bundle блокируется; новый выпуск имеет новый immutable ID/более высокий sequence.
4. Если повреждены данные: оценить записи после snapshot и согласовать RPO/потерю последних операций. Восстанавливать полный согласованный набор Auth/public/private/ledger из M39 backup, а не отдельно wallet или reward ledger. Хранить коды, links, events, operation IDs, accounted_at и даты прав как единый snapshot. Не запускать signup/award hooks на импортируемых старых строках; проверять точные digest и источники прав до открытия доступа.
5. M35 pre-cutover restore — крайняя аварийная стратегия с отдельным решением о потерях и согласованным клиентом. Устройства с M39 pin намеренно не откатятся автоматически на M35. Нужна отдельная проверенная процедура совместимости и контролируемого восстановления контракта; массовую очистку storage/pin не выполнять. Такой downgrade на реальных установках здесь не испытывался.
6. Если подпись/native version/backend неизвестны, backup не прошёл проверку, есть активная запись, потеря recovery/Auth или schema drift — STOP. Удерживать обслуживание, сохранить обезличенные доказательства и разбирать на стенде.

## Официальные основания

[Supabase backup/restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore): ledger и custom Auth/Storage hooks учитываются отдельно. [Supabase backups](https://supabase.com/docs/guides/platform/backups): SQL backup не содержит сами Storage-файлы. [PostgreSQL pg_dumpall](https://www.postgresql.org/docs/17/app-pg-dumpall.html): пароли ролей не переносятся при no-role-passwords. Секреты и managed services не объявляются восстановленными только по успешному SQL import.
