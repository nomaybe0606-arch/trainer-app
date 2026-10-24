# CoachFlow — Android upgrade и backup/restore, 15 октября 2026

> Продолжение: владелец отдельно разрешил Test v3 → v4 без удаления/очистки. Выбран новый пустой cloud Supabase для restore; production-копия пока не разрешена. [Инструкция создания и состав восстановления](supabase-restore-new-project-20261015.md). Перед установкой требуется завершить baseline на открытом CoachFlow Test; пункты ниже описывают состояние первоначальной инвентаризации.


Статус: **NO-GO**. Этот этап — инвентаризация Samsung только для чтения и подготовка восстановления. APK не устанавливались и не удалялись; production не изменялась; полный backup не создан и восстановление не выполнялось. Разрешение использовать Samsung для проверки не заменяет отдельного подтверждения на установку/удаление.

## Результаты

| Проверка | Результат | Что фактически подтверждено |
|---|---|---|
| Samsung: package/version/signature/backend | PASS | SM-G781B, Android 13; прочитаны метаданные и код APK двух установленных приложений |
| Подготовленный Test v4 | PASS, статическая проверка | Тот же Test applicationId/сертификат, versionCode выше; только Test Supabase; Trial/OTA; нет приватного OTA-ключа в APK |
| In-place Test v3 → v4 и сохранность данных | NOT RUN | Ожидается отдельное согласие на эту конкретную установку |
| Исходный com.coachflow.app v1 → новая production-оболочка | NOT RUN / блокер | Установленная v1 использует production; квалифицированного rehearsal-кандидата пока нет |
| Production backup inventory | PASS, только чтение | PG17.6, 35 записей ledger; метаданные Auth/Storage/extensions; API не вернул доступных backup-артефактов |
| Отдельная конфигурация restore | PASS, 14 проверок конфигурации | PG17, отдельные project_id/порты, без hosted link, автоприменение app migrations/seed и дополнительные сервисы отключены |
| Запуск изолированного полного Supabase | BLOCKED | Docker/Podman отсутствует; конфигурация не подтверждает реальную сетевую изоляцию |
| Полный backup и пробное восстановление | NOT RUN / блокер | Нет выгрузки данных, проверки Auth/PostgREST после restore и фактического доказательства восстановления |

PASS выше ограничен указанным объёмом. NOT RUN не означает обнаруженную потерю данных и не является PASS релизного критерия.

## Что именно установлено на Samsung

| Установка | versionCode | Встроенный backend | APK SHA256 |
|---|---:|---|---|
| com.coachflow.app | 1 | production hcmkxgdavtxeeekvucis | 5026340b0e5583238ad8c5db4afbde4f807b6f82e262e493a26dec209282ddc7 |
| com.coachflow.app.test | 3 | DELETE-ME-CoachFlow njoazsdgeehxvaieyodw | f6242cafcedd7277a33cd2ad4fb98080e79ea081ee85b12e24cf5eacdd2cdaa5 |

Сертификат обоих установленных APK: SHA256 `b994befd4df16fccf5ca0fd3092a3ed6e703a4409b2c6011bf41fc9f79cfe8ed`, Android Debug. Это необходимая проверка совместимости подписи, но не доказательство сохранности данных при реальной установке и не решение постоянной release-подписи.

Рабочие Auth/session/private storage не читались. Вывод о backend основан на коде APK и native pin, а не на входе в рабочий аккаунт. Test процесс на момент инвентаризации не был запущен; текущая активная OTA этой проверкой не считывалась. Ранее вручную принятая React-версия 31bf5f4d и APK versionCode — разные версии.

Рабочий профиль или Secure Folder нельзя считать гарантией независимой версии APK: Android использует один APK на package name между профилями. Изоляция пользовательских данных не означает изоляцию обновления кода. [Официальное пояснение Google](https://developers.google.com/android/work/connected-apps/connected-apps).

## Подготовленный безопасный сценарий Samsung

### A. Ограниченный тест отдельного CoachFlow Test

Кандидат: `output/android-ota/CoachFlow-Test-release-preflight-20261015-v4.apk`, applicationId `com.coachflow.app.test`, versionCode 4. SHA256 `f758100b85b0a99fbaac0ea2323ab6bc68016bb9e25a780e8f4879bbe11580f7`. Подпись совпадает с установленным Test v3. Не использовать существующий installer baseline-v3 для этого перехода.

1. Получить отдельное подтверждение именно Test v3 → v4. Не удалять приложение и не очищать данные.
2. Открыть только Test. Проверить отсутствие активной тренировки, несохранённых форм/recovery и незавершённых сохранений. Если есть — остановиться, дать пользователю сохранить; не сбрасывать dirty ради испытания.
3. Снять обезличенные fingerprints Auth identity, recovery/settings, native/React build и серверной истории Test. Не выводить токены, персональные данные и содержимое форм. Не сравнивать JWT побайтово: штатный refresh допустим.
4. Повторно сверить устройство, applicationId, versionCode, сертификат и SHA256 кандидата. Любое несовпадение — STOP.
5. Выполнить in-place install -r только Test-кандидата. Не использовать uninstall, pm clear или downgrade. При ошибке остановиться без автоматической переустановки.
6. Запустить только Test и проверить тот же Auth identity, fingerprints локальных данных/истории, Test backend, сохранение и повторный запуск. Проверить активный React bundle отдельно от native версии.
7. Не менять OTA-канал: существующая Test sequence9 ограничена native v3; для v4 она не является новым предложением. Зафиксировать реальное поведение плагина при native update.
8. Любая потеря сессии/данных, обращение к production или некорректный запуск — FAIL и STOP. Downgrade/удаление требуют нового согласия.

Этот сценарий подтверждает только Test v3 → v4. Он не закрывает критерий обновления оригинального production v1.

### B. Исходный com.coachflow.app v1

HOLD: приложение обращается к production. Test v4 имеет другой applicationId и не обновляет эту установку. Новый production Trial-клиент зависит от M36/M37, тогда как production пока на M35. Простая подмена production URL на Test инвалидирует контекст Auth и не является честной проверкой сохранности авторизации.

Для полного сценария нужен отдельно согласованный кандидат с исходными applicationId/сертификатом, контролируемым backend и сетевой изоляцией, а также синтетический baseline Auth/local/server. На Samsung это потребует отдельного согласования изменений именно исходной установки и защищённой копии до действий. Альтернатива — отдельное устройство. Эмулятор и BIOS по последнему указанию владельца не готовить. До согласования конкретного B-кандидата и условий ничего поверх com.coachflow.app не устанавливать.

## Резервное копирование: что доступно и чего пока нет

Проверки production выполнены SQL-транзакциями BEGIN READ ONLY / ROLLBACK и read-only API. Пользовательские строки/секреты не выгружались. PostgreSQL17.6; ledger M1–M35. В Storage нет buckets/objects, Vault пуст, pgsodium labels отсутствуют; cron schema не обнаружена; список Edge Functions пуст. Это состояние нужно повторно сверить перед backup.

Backup API вернул `backups: null`, `physical_backup_data: {}`, `pitr_enabled: false`, `walg_enabled: true`. Наличие WALG не доказывает наличие доступной и пригодной копии. Готовая provider-копия и возможность её восстановления не подтверждены. [Supabase Backups](https://supabase.com/docs/guides/platform/backups).

Варианты:

- **Логическая копия Supabase CLI / PG17 clients**. Нужны runtime с pg_dump/psql, безопасный существующий доступ и отдельный target. Production password не сбрасывать. Standalone PostgreSQL позволяет проверить SQL-часть, но не заменяет полный Supabase/Auth/PostgREST стенд.
- **Provider restore/clone**. Только если Dashboard подтвердит доступную копию и подходящий тариф/квоту. Сейчас оснований считать этот путь готовым нет. Новый платный проект/тариф без согласия не создавать. [Restore to new project](https://supabase.com/docs/guides/platform/clone-project).

Официальный logical restore workflow: [Supabase backup/restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore). При полном restore нужно дополнительно учитывать ограничения managed schemas: [Self-hosted restore](https://supabase.com/docs/guides/self-hosting/restore-from-platform).

### Состав и критерии полноценного backup

1. Роли/права без неконтролируемой подмены provider roles; public schema, RLS/ACL, функции, triggers, constraints, sequences и пользовательские данные.
2. Полные Auth records/identities и необходимые managed-schema данные. Отдельно сохранить пользовательские изменения Auth/Storage triggers/policies, которые стандартный CLI schema dump может исключить. Не пропускать несовместимые таблицы/колонки.
3. Migration ledger `supabase_migrations` — отдельно включить в экспорт; обычного dump недостаточно считать его покрытым. Исторические M1–M35 не выполнять повторно поверх восстановленной схемы.
4. Данные должны соответствовать согласованному snapshot. Для отдельных schema/data/ledger экспортов нужны общий snapshot либо проверка стабильности DDL/ledger и согласованный способ консистентной выгрузки; изменения данных во время разных несвязанных экспортов нельзя выдавать за атомарную копию.
5. Storage metadata и реальные файлы — разные компоненты. Сейчас Storage пуст; если изменится, файлы выгружать отдельно. Auth/SMTP/OAuth/JWT конфигурация проекта и внешние интеграции не восстанавливаются из одной SQL-копии: нужен защищённый инвентарь и процедура их восстановления. Production secrets в Test не копировать.
6. Manifest: PG/extension/Auth-schema версии, время/snapshot, размеры/хэши архивов и результаты проверки полноты. Архив хранить шифрованно с отдельно контролируемым ключом; .gitignore не является шифрованием. Чувствительные значения не включать в публичный отчёт.
7. Restore на отдельный пустой target с остановкой при первой ошибке. До данных проверить Auth/Storage schema compatibility и отключение исходящей почты/webhooks/jobs. Проверить RLS/ACL/functions/triggers/ledger, row fingerprints/relationships/sequences, synthetic Auth login и реальные PostgREST/RPC. Рабочие аккаунты не использовать для входа.
8. Только фактически успешный restore плюс эти проверки переводят backup в PASS. Если managed-schema несовместимы — STOP, без обхода ошибок фильтрацией таблиц.

### Подготовленный стенд

Папка `output/android-backup-blockers-20261015/restore-stack/` содержит отдельные `supabase/config.toml`, `restore-target.json` и README. Project_id `coachflow-restore-20261015`, PG17, API55431/DB55432. Hosted project не привязан. App migrations/seed, Realtime/Studio/Edge Runtime/analytics отключены; signup и production redirects отключены.

14 проверок конфигурации PASS. **Стек не запущен.** Docker/Podman отсутствует; работающий PostgreSQL18 fixture прошлых задач не является таким стендом. Требования internal Docker network, loopback ports и проверки запрета исходящего доступа только записаны; runtime isolation ещё не проверена. До production-копии это обязательные gates. Существующий DELETE-ME-CoachFlow не использовать для перезаписи: там есть данные ручного тестирования.

## Что требуется от владельца

1. Выбрать, разрешаете ли ограниченную установку **только CoachFlow Test v4 поверх Test v3**. Если нужен именно оригинальный v1, текущую установку не выполнять: сначала согласовать отдельный B-сценарий.
2. Для restore выбрать отдельный пустой Supabase-проект либо другой ПК с Docker. Создание облачного проекта может упереться в квоту/оплату; существующие production/Test не очищать. На этом ПК BIOS пока не трогать.
3. После выбора target подтвердить копирование production-данных в него и способ защищённого хранения backup. Доступ к БД передавать безопасным локальным способом; пароли/ключи в чат не присылать, .env и production DB password не менять.
4. После подготовки доступа/runtime выполнить backup → restore → сверку. До этого оба основных релизных критерия остаются незакрытыми.

Скрипты этапа: `scripts/inspect-samsung-upgrade-readonly.mjs`, `scripts/inspect-backup-readiness-readonly.mjs`, `scripts/check-backup-restore-preparation.mjs`. Обезличенные доказательства: `supabase/attestation/evidence/android_backup_blockers_20261015/`. Изменения продуктового кода/миграций в этом этапе не требовались; production, секреты, рабочая установка и OTA-каналы не менялись. Commit/push/deployment не выполнялись.
