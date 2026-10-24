# CoachFlow — backup/restore и репетиция M36/M37, 20 октября 2026

**PASS: логическая резервная копия фактически создана, восстановлена в существующий DELETE-ME-CoachFlow и проверена. Production-релиз остаётся NO-GO по отдельным Android/OTA-блокерам.** Новый облачный проект и платные функции не создавались. Все операции выполнялись фоном.

| Проверка | Результат |
|---|---|
| Exact source/test refs, health и совместимость | PASS; source `hcmkxgdavtxeeekvucis`, target только `njoazsdgeehxvaieyodw`, оба PG17.6 |
| Source ledger | PASS, exact M1–M35 до/после; Trial в production не применён |
| Полная логическая выгрузка | PASS, native pg_dump17.6, единый exported snapshot из REPEATABLE READ READ ONLY, verified TLS |
| Защищённое временное хранение | PASS, AES-256-GCM, ключ/manifest CurrentUser DPAPI, закрытый ACL, plaintext backup на диск не писался |
| Читаемость копии | PASS, archive TOC, SHA256 и decrypt roundtrip проверены до очистки Test |
| Изоляция Test на время реальных копий | PASS, signup/email providers выключены; PostgREST pre-request проверен настоящим отказом; public-таблицы исключены из Realtime |
| Восстановление данных | PASS, 44 таблицы Auth/public/ledger совпали по counts и детерминированным полным row digests |
| Связи и история | PASS, 52 FK orphan checks; история, подходы, измерения, группы и UUID сохранены |
| Runtime DDL/ACL/RLS/RPC | PASS, определения и текущие права приложения совпали; только provider-default исключение ниже |
| M36/M37 на восстановленной базе | PASS, pending-only transactional wrapper; ledger стал M37 только в Test |
| Старые аккаунты и beta-Pro | PASS, все существующие аккаунты legacy, 0 ретро-Trial; beta-Pro сохранён, entitlement/roster RPC проверены на копии без реального входа владельца |
| Данные после M36/M37 | PASS, 43 исходные Auth/app таблицы полностью неизменны; отличие ledger ожидаемо — добавлены M36/M37 |
| Регрессии на реальном Supabase | **427 PASS**: публичная регистрация19, Auth/PostgREST/RLS/RPC239, pgTAP155, React/JSDOM+RPC14 |
| Окончательная очистка | PASS, 29 пользовательских/Auth/fixture счётчиков =0; реальные копии и синтетические аккаунты удалены |
| Временные локальные копии/реквизиты | PASS, архив, AES key, manifest, DPAPI credentials и защищённые диагностики удалены |
| Production временный доступ | PASS, пароль истёк, активных backup-соединений0; managed CLI role не удалялась |
| Build/typecheck/lint/migration checks | PASS; build только в локальный `output/release-operations-20261020/web-check/` |

## Что именно восстановлено

Копия включала public, Auth и migration ledger, данные, функции, RLS/ACL, индексы, ограничения, последовательности и пользовательские Auth triggers. Auth password hashes, identities, sessions и refresh-token records сравнивались по полному содержимому внутри защищённой проверки, без вывода значений. Все связанные app записи сравнивались до миграций и после M36/M37.

Source snapshot: **2026-10-20 14:18:41 UTC**. Custom archive721036 bytes; SHA256 `f28843e51b2644dcd3af67fa70994bdeefbd3cb29b16fc9650dd735193efdcae`. Данные/ledger экспортированы из одного snapshot. Полный archive TOC и неприватная inventory проверялись; исходные signing/JWT keys и пароли DB roles не переносились.

Storage buckets/objects, Vault records и pgsodium labels в источнике отсутствовали. Отдельный перенос файлов или корневого ключа шифрования для этой копии не требовался. Служебные Storage/Realtime structures, service roles и проектные секреты Test сохранялись; Auth migration history совпала с источником и оставлена managed. Это логический restore, не проверка PITR/provider physical restore. SMTP/OAuth/JWT/внешний хостинг из SQL-копии не восстанавливаются автоматически. Порядок учёта managed customizations и отдельного ledger соответствует [Supabase backup/restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

**Явное provider-default исключение:** source содержит default ACL для будущих объектов, создаваемых `supabase_admin`. Роль postgres не вправе изменять эти provider-owned defaults. В Test сохранены его исходные managed defaults. Текущие object ACL, public owner/usage, RLS, RPC/functions/triggers и defaults для migrations от postgres совпали; лишних runtime GRANT не оставлено. Полное побайтовое совпадение public dump не заявляется. Этот контролируемый platform-only diff отражён в `restore-integrity.json`, а не скрыт.

Первые две transactional попытки откатились из-за managed sequence ownership и supabase_admin default ACL. Порядок исправлен без выдачи дополнительных прав: Auth очищался с CONTINUE IDENTITY и исходным setval, managed public schema/defaults сохранялись, postgres defaults сбрасывались до восстановления объектов. Порядок подряд идущих GRANT нормализован при сравнении; SQL тела и сами права не игнорировались.

## Проверенные сценарии и состояние Test

Публичный Auth signup автоматически выдал 14 календарных дней; refresh, duplicate signup, восстановление профиля и две независимые сессии не продлили Trial. Проверены 0–6 клиентов, server-time expiry, фиксированная тройка, запрет ротации/обхода лимита через archive/API/races, приватность locked children, все четыре Pro-привилегии, сохранность и возврат Pro, групповые/параллельные тренировки, серверный start receipt и истечение3h, IDOR, однократные этапы уведомлений. React проверки используют реальный компонент в JSDOM и реальные Test RPC; новый визуальный/физический Samsung прогон в этом этапе не проводился.

Обнаружены три ранее существующих production M32 wrappers и их три `_m32_base` реализации. После удаления реальных данных Test пересобран из неизменённых M1–M37, а эти шесть фактических implementation definitions сохранены под guarded `_m37_base` boundary. Все шесть определений сверены с backup, прямой authenticated/anon execute отозван. Поэтому 427 регрессий проверяют фактический production M32 контракт вместе с M37. Исходные файлы M32/M33/M1–M35 не менялись; canonical hashes M36/M37 совпали с reviewed manifest.

Test оставлен пустым: Auth, profiles, clients, workouts, history/measurements, owned exercises/templates и entitlement fixtures отсутствуют; сохранены только canonical seed records и M1–M37 ledger. API/Realtime/безопасные Auth flags возвращены в исходное Test состояние. Signup включён, **Confirm email остаётся OFF, как было до проверки**. При желании его теперь можно вернуть ON только в Delete; будущие signup-тесты без email потребуют снова OFF. Старые Test аккаунты по разрешению удалены — для CoachFlow Test потребуется новая регистрация. Production аккаунты/данные этим не затронуты.

Временный production `cli_login_postgres/read_only=false` создан только после отдельного разрешения владельца и успешного approval review. Роль технически привилегирована, но source connections использовали READ ONLY и pg_dump; app schema/RLS/data/DB password/signing keys не менялись. Срок пароля проверен истёкшим, source backup connections0. Managed роль не удаляли, чтобы не затронуть CLI других операций.

Защищённый временный archive удалён по требованию владельца после доказанного restore. Это не сохранённая актуальная disaster-recovery копия: **перед production cutover нужна новая свежая зашифрованная копия с согласованным хранением на весь период отката**. Secure physical erasure SSD не заявляется; удалены файлы и ключ, исходный материал шифровался. Credential Manager и Vercel auth не удалялись.

## Оставшиеся блокеры и порядок

1. Старые APK/PWA с `clients.select('*')` после M37 несовместимы. Повторный synthetic HTTP probe: старый запрос403, актуальные roster/entitlement RPC200. HTTP200 facade и ослабления color_label/RLS не добавлялись. До M37 нужен фактически проверенный переход всех клиентов на новый контракт.
2. Требуется безопасный upgrade исходного `com.coachflow.app` с сохранением подписи/Auth/local data. В этом этапе ни Test APK, ни рабочая установка не устанавливались/не удалялись; Testv3→v4 не подтверждает оригинальный upgrade. Отдельный release-keystore по последним сведениям отсутствует.
3. Production OTA HTTPS адрес/подпись/канал и custody ключей ещё не квалифицированы. Новых Vercel проектов не создавать. Существующий trainer-app содержит Production/Preview, но Test backend для Preview не подтверждён; Vercel/env/channels/deployments здесь не менялись. Подготовленный локальный web-check не является выпущенным или пригодным для ручного APK artifact.
4. Перед публикацией повторить production read-only preflight, определить окно обслуживания, свежий защищённый backup и критерии остановки. Только после отдельного разрешения — exact pending M36/M37, postflight, согласованные canary APK/PWA и затем отдельная OTA публикация. Не откатывать старый клиент поверх M37.
5. Для будущего RuStore остаются review release signing/OTA требований и актуальные реквизиты privacy policy из release preflight. Никакие сообщения или загрузки в магазин не отправлялись.

**От владельца для завершённой проверки backup/restore больше ничего не требуется.** Production migrations, commit, push, Vercel/OTA deployment не выполнялись. Старые отчёты со статусом «backup NOT RUN/BLOCKED» относятся к предыдущим этапам.

## Артефакты

- Итог: `supabase/attestation/evidence/backup_restore_20261020/summary.json`.
- Доказательство копии/restore: `protected-backup.json`, `restore-execution.json`, `restore-integrity.json`, `restored-cutover.json`, `restored-cutover-data.json`.
- Контракт фактического M32 и cleanup: `source-m32-contract.json`, `clean-test-baseline.json`, `test-api-reopened.json`, `source-backup-access-expiry-final.json`, `private-cleanup.json`.
- Все свежие 427: подпапка `regressions/`; исторические отчёты предыдущего прогона не перезаписывались.
- Операционные scripts: `prepare-supabase-backup-access.ps1`, `lib/coachflow-restore-access.mjs`, `create-coachflow-protected-backup.mjs`, `quarantine-coachflow-restore-target.mjs`, `restore-coachflow-isolated-copy.mjs`, `verify-coachflow-restored-copy.mjs`, `rehearse-coachflow-restored-trial-cutover.mjs`, `verify-coachflow-restored-cutover-data.mjs`, `reset-coachflow-restore-test-clean.mjs`, `preserve-coachflow-source-m32-contract.mjs`, `reopen-coachflow-clean-test-api.mjs`, `cleanup-coachflow-restore-private.ps1`, `finalize-coachflow-restore-verification.mjs`. Наличие файлов не разрешает повторно запускать destructive шаги или production SQL.
- `pro-trial-hosted-tools.mjs`: добавлены только строгий override пути evidence текущего прогона и фоновое/captured CLI выполнение. Application frontend/Android/история/функция удаления тренировок не перерабатывались.
