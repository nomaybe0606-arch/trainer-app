# CoachFlow — backup/restore, 16 октября 2026

**Статус BLOCKED, production NO-GO.** Получено разрешение владельца: удалить текущие Test-данные, сделать read-only production backup, восстановить только в DELETE-ME-CoachFlow, проверить M36/M37 и регрессии, удалить временные копии. Это заменяет прежний запрет использовать существующий Test и план третьего проекта. Старые отчёты остаются историческими.

## Что выполнено

- Management API projects list: точный source `hcmkxgdavtxeeekvucis` и target `njoazsdgeehxvaieyodw`, оба ACTIVE_HEALTHY. Имя target точно DELETE-ME-CoachFlow. PASS.
- Проверена доступность инструментов в PATH и известных локальных местах: Docker/Podman/pg_dump/pg_restore/psql не найдены. Встроенный PostgreSQL runtime прошлых тестов не содержит необходимых dump/restore clients.
- Проверены только имена потенциальных credential environment variables, значения не выводились; известный DB-пароль source не предоставлен. .env/секреты приложений не читались и не менялись.
- Подготовлен `scripts/protect-coachflow-restore-access.ps1`: интерактивный скрытый ввод существующих DB-паролей, Windows CurrentUser DPAPI, ACL только текущий пользователь и SYSTEM, без сетевых вызовов. Synthetic self-test шифрование/дешифрование/ACL PASS; временный probe удалён. Реальные пароли не запрашивались/не сохранялись агентом.
- Конфиденциальная временная папка `output/backup-restore-20261016/` исключена из Git. Это дополнение к DPAPI/ACL, не замена шифрованию.

**Test пока не очищен.** Сначала нужен доступный путь полного backup/restore, чтобы не уничтожить рабочий стенд и не остановиться на середине. Production SQL/dump/CLI login-role в этом этапе не запускались. APK/OTA/Vercel не менялись.

## Блокер строгого read-only доступа

Supabase account/Management API доступ не равен существующему паролю PostgreSQL. Passwordless CLI-подключение может создавать/обновлять `cli_login_postgres` и её пароль. Такой запрос не запускаем на production, даже если дальнейший SQL был бы BEGIN READ ONLY. Официально endpoint создания CLI login role имеет database:write scope: [Supabase Management API](https://supabase.com/docs/reference/api/v1-create-login-role); поведение passwordless CLI описано в [Supabase troubleshooting](https://supabase.com/docs/guides/troubleshooting/permission-denied-when-deleting-the-cli_login_postgres-role-808bae).

Для строгого соблюдения условия нужен **существующий DB-пароль production** либо уже существующий и достаточный DB read-only доступ. Production password не сбрасываем, новых ролей не создаём, JWT/API keys не переносим.

## Что требуется от владельца

1. Найти существующий **Database password** production в своём менеджере паролей. Это не пароль входа в Dashboard и не anon/service_role key. Если пароль неизвестен — сообщить об этом; сбрасывать его в production нельзя в рамках текущего разрешения.
2. На этом Windows-компьютере открыть PowerShell вручную и выполнить:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\Dev\project\scripts\protect-coachflow-restore-access.ps1"
   ```

   Скрипт запросит два существующих DB-пароля: production и DELETE-ME-CoachFlow. Ввод не отображается. Пароли сохраняются только в зашифрованных DPAPI-файлах под текущей Windows-учётной записью; .env не используется, подключения/смены паролей нет. Повторное выполнение не перезаписывает существующие файлы автоматически. Если часть ввода не удалась, не удалять файлы вслепую — сообщить агенту для проверки состояния.
3. Прислать только «пароли подготовлены», без значений. Если пароль Test неизвестен, сообщить отдельно: разберём доступ только Test; production не менять.
4. Оставить CoachFlow Test закрытым на время будущего restore и не использовать его до очистки восстановленных production-данных. Новый тариф/третий проект сейчас не нужны; платные функции не использовались.

PG17 client tools агент подготовит отдельно после разблокировки доступа; устанавливать Docker/менять BIOS ради cloud restore сейчас не требуется. Секреты не помещать в чат, argv команд или отчёты. Доступ и пароль source не передавать в Test.

## Последовательность после доступа

1. Проверить TLS source/target и отсутствие write-побочных эффектов подключения. Source — только read-only transaction/pg_dump с явным ref/host gate, target — только njoazsdgeehxvaieyodw. Повторить source/target инвентаризацию и совместимость Auth/Storage/PG; последние M35/PG17.6 относятся к предыдущей проверке, не к новому dump.
2. Подготовить шифрованный временный backup с согласованным snapshot всех нужных data tables. Состав: public и другие app schemas/data, Auth records/password hashes/identities и необходимые прочие Auth tables, RLS/ACL/RPC/functions/triggers/constraints/FK/sequences, managed-schema customizations, migration ledger, extension/roles/platform inventory. Secrets signing/JWT/SMTP/OAuth в Test не копировать. Storage-файлы отдельно, если появились. Состав подробно описан в [плане восстановления](supabase-restore-new-project-20261015.md); требования полноты оттуда сохраняются, правило «создать третий проект» заменено этим разрешением.
3. Только после проверенной читаемости и полноты backup повторно проверить exact Test ref, отключить signup и побочные Test jobs/hooks/webhooks/SMTP. Очистить только согласованные Test app/Auth данные и app objects, сохранив нужные provider-managed структуры. Не делать DROP managed schemas вслепую. Избавиться от M36/M37 app objects/ledger на target так, чтобы сначала доказать точное восстановление production baseline M35.
4. Восстановить backup в Test с stop-on-error; никакого смешивания старых Test records. Проверить до миграций counts/digests/UUID/relations, Auth hash integrity/identities, schemas/RLS/ACL/RPC/triggers/ledger и ограничения. При несовместимости не пропускать Auth-колонки/таблицы ради зелёного результата.
5. Проверить Auth/PostgREST/RLS с отдельными synthetic target-only аккаунтами, не входить в реальные аккаунты. Сессии source в новом issuer не считать автоматически переносимыми; production signing keys ради проверки не копировать. Synthetic fixture не должен менять восстановленные реальные записи.
6. На target применить ровно проверенные M36/M37 и ledger в транзакции. Проверить существующие beta-Pro, отсутствие ретро-Trial у восстановленных аккаунтов и exact сохранность их данных. Новые регистрации/Trial expiry/Free3/group/parallel/grace window/RPC/IDOR/races — только synthetic fixtures в Test.
7. После итоговой сверки удалить восстановленные production/Auth records из Test и все временные локальные production backups/дешифрованные буферы/credential files согласно разрешению. Проверить отсутствие реальных данных. Оставить чистую M1–M37 тестовую среду для дальнейшего CoachFlow Test. Каналы/production/рабочий APK не менять. Проверить, что новые synthetic регистрации вновь возможны только после согласованного возврата Test Auth settings.

Официальный logical restore workflow отдельно учитывает migration history и managed-schema customizations: [Supabase backup/restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore). Этот документ — план следующего запуска, не доказательство уже созданной копии.

## Итог проверок

| Критерий | Статус |
|---|---|
| Exact project ref/name/health | PASS |
| Локальный synthetic DPAPI/ACL self-test | PASS |
| Доступ для полного строгого read-only backup | BLOCKED |
| Полная backup-копия и фактическое восстановление | NOT RUN |
| Целостность восстановленного Auth/public/RLS/RPC/ledger | NOT RUN |
| M36/M37 на восстановленной базе и регрессии | NOT RUN |
| Возврат Test после restore/rehearsal | NOT RUN — Test не очищали |

Оставшиеся релизные блокеры: реальный backup/restore, репетиция M36/M37 на восстановленных данных, legacy production APK upgrade, production OTA HTTPS origin/подпись релиза. Test v3→v4 пока отдельно не выполнен и не является проверкой исходного com.coachflow.app v1.

Ни production, ни Test база в текущем запуске не изменены. Миграции/commit/push/deployment не выполнялись. Обезличенное evidence: `supabase/attestation/evidence/backup_restore_20261016/preflight.json`.
