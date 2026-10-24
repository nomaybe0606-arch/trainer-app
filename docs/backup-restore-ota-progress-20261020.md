# CoachFlow — удалённый backup/restore и OTA, 20 октября 2026

## Финальный результат текущего этапа

**Backup/restore PASS; 427 свежих интеграционных проверок PASS.** Проверенная согласованная зашифрованная production-копия восстановлена строго в существующий Test, M36/M37 прошли на восстановленных данных. Counts/digests44, FK52, beta/legacy, сохранность43 исходных таблиц после cutover PASS. Реальные копии/fixtures удалены, 29 counters=0, Test M1–M37 вновь доступен. Production остаётся M35, временный source пароль истёк, archive/key/credentials удалены. Build/typecheck/lint/migration checks PASS. Новые проекты, APK установки, Vercel/OTA deployment/commit/push отсутствуют. Release NO-GO сохраняется из-за Android/OTA/legacy; перед релизным окном потребуется свежая удерживаемая копия.

Полный актуальный отчёт: [backup-restore-results-20261020.md](backup-restore-results-20261020.md). Summary/evidence: `supabase/attestation/evidence/backup_restore_20261020/summary.json`. Разделы ниже — история доступа и промежуточных блокировок, не текущий backup verdict. Отдельное разрешение пользователя на cli_login_postgres получено после auto-review отказа; последующий запуск одобрен.

## Текущий результат

Продолжение после «Делай всё что необходимо»: автоматический safety review **отклонил** запуск `-CreateBackupLogin`, создающий production `cli_login_postgres` с `read_only=false`. Указанная причина: нет отдельного явного разрешения именно на технически привилегированную роль; общее разрешение на чтение/backup не принято. Команда не выполнена, новый login не создан. Отправлен отдельный async-запрос с точным названием роли, read_only=false, TTL5 минут и ограничением операций только чтением. Не повторять создание до явного ответа и успешного review, не обходить отказ косвенным вызовом.

Независимая работа завершена: read-only Management API подтвердил exact production M1–M35 ledger; Test ledger отсутствует, как и было отмечено в историческом manifest. Оба PG17.6; 271 Auth-колонка и версии расширений совпадают; production Storage buckets/objects=0, Vault=0, pgsodium labels=0. Auth outgoing hooks Test выключены. **11 metadata compatibility checks PASS**, но backup/restore NOT RUN. У managed Storage trigger definitions есть различия; при restore сохранять совместимые provider-managed объекты Test и отдельно проверять пользовательские изменения, не выполнять DROP managed schemas. Никакая Test Auth/API quarantine ещё не применена; текущие аккаунты Test не удалены. Evidence: restore-readiness.json и restore-readiness-checks.json. Скрипт `check-coachflow-restore-readiness.mjs` не подключается к базам и не восстанавливает данные.

**NO-GO остаётся.** Авторизовано повторное использование существующего Test `njoazsdgeehxvaieyodw`; третий проект не создавался. Владелец разрешил краткосрочный служебный доступ production для чтения и проверки backup. Не авторизованы production migrations/изменения пользовательских данных/deployment.

| Проверка | Результат |
|---|---|
| Source `hcmkxgdavtxeeekvucis` и Test `njoazsdgeehxvaieyodw`, exact name/health | PASS, оба ACTIVE_HEALTHY; Test — DELETE-ME-CoachFlow |
| Краткосрочный source login `read_only=true` | PASS, `cli_login_supabase_read_only_user`, TTL300s |
| Защита временных реквизитов | PASS, Windows CurrentUser DPAPI и ACL только текущий пользователь/SYSTEM; пароль не выводился |
| Настоящее PostgreSQL TLS-подключение | PASS с проверкой CA и hostname; системные DNS/VPN/TLS settings не менялись |
| Полный read-only доступ к Auth и ledger | FAIL: `auth_usage=false`, `ledger_usage=false`; SQLSTATE42501 при обращении к Auth |
| Portable PostgreSQL17.6 clients | PASS: pg_dump/pg_restore/psql --version; только извлечение клиентов/DLL, без установки служб |
| Полная backup-копия, restore, M36/M37 rehearsal | NOT RUN; Test не очищен и не изменён |
| Vercel CLI | Device login PASS; API работает, секреты не выводились |
| Существующие проекты и окружения | Supabase coachFlow и DELETE-ME-CoachFlow подтверждены; внутри Vercel trainer-app есть Production и Preview; Test backend у Preview не подтверждён |
| Production APK / Vercel / OTA / migrations / commit / push | Изменений/публикации не было |

Read-only service-role подключение — не полный backup PASS. Доступа к Auth и ledger недостаточно; их пропуск недопустим.

## Что найдено и подготовлено

- Использован существующий Supabase credential из Windows Credential Manager. Токен не печатался и не экспортировался в отчёт. Источник/назначение проверены read-only Management API.
- Через разрешённый API создан/обновлён краткосрочный `cli_login_supabase_read_only_user` с `read_only=true`, TTL5 минут. Это единственное согласованное изменение production в этом этапе — служебный доступ. Application schema, RLS, пользовательские данные, DB password и signing keys не менялись. `read_only=false` не вызывался; grants на Auth/ledger/общую read-only роль не расширялись.
- Локальное DNS-разрешение не дало работающий PostgreSQL endpoint. Публичный DNS-over-HTTPS вернул реальные адреса pooler. Это использовано только внутри соединения процесса, с исходным TLS servername; системные DNS/VPN не менялись.
- Получен публичный Supabase Root2021 CA из distribution bucket и настроена проверка CA/hostname. Никакого `rejectUnauthorized=false`, sslmode=require fallback или trust-all не использовано. Обычный system trust store для этого pooler оказался недостаточным. Фоновая UI-вкладка не открыта: browser visibility capability недоступна, пользовательский запрет мешать работе соблюдён.
- Подготовлены `scripts/prepare-supabase-backup-access.ps1` и `scripts/check-supabase-backup-access.mjs`. Первый жёстко закреплён на source ref и параметре read_only=true; реквизиты только DPAPI. Второй делает только BEGIN READ ONLY / metadata SELECT / ROLLBACK, не экспортирует пользовательские строки.
- Официальный PG17.6 archive получен по HTTPS с ограничением скорости2MB/s. Извлечены только pg_dump/pg_dumpall/pg_restore/psql и DLL в `output/release-operations-20261020/pg17/bin/`. Архив SHA256: `d378882abd001a186735acd6f6ba716bca6ccd192e800412d4fd15ed25376b3e`. Версии совпадают с реально прочитанным source PG17.6. Server/initdb/services не запускались.
- Vercel CLI64.7.0 установлен во временную tooling-папку, не в package.json приложения. CI=1 не позволяет CLI открывать браузер на ПК. Отдельная auth-конфигурация находится под ограниченным ACL. Первая device-ссылка истекла без подтверждения, создана новая. Коды/токены не записаны в evidence. Не выполнены project link, pull/env export, deploy или изменение хостинга.

## Что нужно с телефона

1. По отдельному запросу подтвердить либо отклонить **краткосрочный `cli_login_postgres`** для полного backup. Это более привилегированная роль: технически допускает запись. Предлагаемое использование — только read-only SQL preflight и pg_dump, без production migrations/DML/password reset. На такое расширение текущего разрешения `read_only=true` недостаточно, поэтому без ответа этот вариант не выполняется. Альтернатива — существующий DB-пароль через защищённый локальный ввод позже.
2. Vercel-вход уже выполнен. Повторная авторизация не нужна. Новые проекты владелец запретил: прежнее предложение создать coachflow-ota отменено.

После доступа план остаётся прежним: encrypted consistent full production backup → restore только в Test → fingerprints/Auth/RLS/RPC/ledger checks → M36/M37 только Test → synthetic regressions → удаление production-копии из Test и временных файлов → чистый Test. Неполную копию или M35 schema recreation по файлам миграций вместо реального backup за успешный restore не выдавать.

Готовность production OTA этим этапом не подтверждена: ещё нужны идентифицированный host/project, постоянный HTTPS URL, отдельная защищённая production OTA-подпись и реальные проверки канала. Test и production channels не смешивать даже если файлы будут на одном хостинге. Оригинальный APK upgrade и стратегия Android release-подписи остаются отдельными блокерами.

Evidence: `supabase/attestation/evidence/backup_restore_20261020/source-access.json` и `progress.json`. Конфиденциальные временные файлы в ignored `output/release-operations-20261020/private/`; production backup/user data туда пока не копировались. Никаких APK/телефонных данных в этом этапе не меняли.

Финальная read-only проверка срока доступа: пароль временной роли истёк, подтверждено в source-login-expiry.json. Сама managed CLI роль не удалялась. Две локальные DPAPI-записи истёкшего login/pooler удалены; исходный Credential Manager и ожидающий Vercel OAuth не тронуты.

## Подтверждённый Vercel-вход — продолжение

Device login PASS. Только чтение: во всех доступных scope найдены два Vercel-проекта: trainer-app (рабочий CoachFlow, trainer-app-umber.vercel.app) и schneider-redesign. Внутри trainer-app есть Production main и Preview release/pwa-save-safety. Supabase-проекты coachFlow и DELETE-ME-CoachFlow существуют; путать их с верхним списком Vercel-проектов нельзя. Повторно подтверждены exact refs/name/ACTIVE_HEALTHY, без изменения ресурсов. Создание coachflow-ota отменено владельцем; новые проекты не создавать. Локальный макет release/ota-vercel-staging не опубликован.

Настройка VITE_SUPABASE_URL в trainer-app общая для production и preview, без branch override; sensitive-значение через отдельный GET не раскрыто. Production JS ссылается на hcmkxgdavtxeeekvucis. Preview защищён Vercel login (302), его фактический backend не подтверждён. Protection не менялась; CLI curl не выполнялся, поскольку способен создавать bypass token. GET интеграций с view=account — 200, configurations пуст; GET storage — 200, stores пуст. Эти результаты не отменяют наличие Test в Supabase. Нет оснований считать Preview безопасным Test-стендом без дальнейшей проверки.

Evidence: supabase-project-inventory.json, trainer-app-environments.json и trainer-app-nested-check.json в evidence текущего этапа. Все операции этой проверки — чтение API и локальная документация; ни создания, ни deployment, ни изменения env/каналов не было.

Hobby ограничен personal/non-commercial использованием; коммерческую production OTA-раздачу на этом плане не считать разрешённой. Перед production нужен совместимый тариф либо другой хостинг; paid action не выполнялся. [Официальные условия Hobby](https://vercel.com/docs/plans/hobby). Это отдельный host readiness gate, а не обязательная подписка Capawesome.
