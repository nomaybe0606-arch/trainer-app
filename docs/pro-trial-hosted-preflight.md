# Pro Trial — hosted preflight, 13 октября 2026

Цель: только DELETE-ME-CoachFlow, ref njoazsdgeehxvaieyodw. Production не запрашивался для чтения данных и не изменялся. .env, M1–M35, пользовательские данные, commit/push/deployment не затронуты.

## Фактический результат

- PASS: проект ACTIVE_HEALTHY, PostgreSQL 17.6.
- PASS: SQL через Supabase Management API с явным --linked --project-ref njoazsdgeehxvaieyodw.
- PASS: Auth endpoint доступен; без API-ключа ожидаемо возвращает HTTP 401. Первоначальный ECONNRESET оказался ограничением маршрута запроса без proxy; с --use-env-proxy endpoint отвечает. Это ещё не Auth signup test.
- PASS: read-only каталог совпадает с локально восстановленным M1–M34: 0 различий по таблицам/RLS-флагам, колонкам/типам/default/NOT NULL, ограничениям, индексам, policies, определениям функций/EXECUTE ACL и триггерам. Локальный PGlite имеет каталог PostgreSQL 18, поэтому его отдельные pg_constraint строки типа n исключены; NOT NULL всё равно сравнивается по attnotnull. Определения и содержимое системных seed-данных не являются полной историей миграций; owners, table grants/default privileges и Auth settings потребуют отдельных проверок.
- FAIL: ожидаемый baseline M1–M35 пока отсутствует: нет clients.color_label и trainer_favorite_exercises.
- BLOCKER: relation supabase_migrations.schema_migrations отсутствует. Поэтому автоматический db push недопустим; он не сможет отличить уже существующие объекты от pending миграций. Фиктивная история не записывалась.
- PASS: Auth users, profiles, clients, workouts, measurements, private exercises/templates и feedback: 0. Проверка количества не читала персональные записи.
- PASS: признаки M34 ACL есть; anon не может вызвать is_admin/delete_trainer_account; atomics доступны authenticated, закрыты anon; M32 base закрыт authenticated.
- BLOCKED: M36/M37 не применены; реальный signup/signin, PostgREST/RLS/RPC и визуальные сценарии пока не запускались.

## Подготовленный безопасный вариант

1. Перед записью снова проверить ref/имя/ACTIVE_HEALTHY и повторить read-only сравнение M1–M34; не использовать default linked target.
2. Применить только отсутствующую M35 одной транзакцией: supabase/rehearsal/pro-trial-test/01_prepare_missing_m35.sql. Файл подготовлен, не выполнялся. Проверяет отсутствие M35/M36, отсутствие пользовательских записей и признаки M32–M34; при несоответствии откатывается. Исторический M35 встроен без правок. DROP/TRUNCATE/reset и migration-ledger DML отсутствуют.
3. Проверить фактический результат M35 и ACL. Отсутствие ledger зафиксировать как test-only attested baseline; не объявлять неизвестные записи истории достоверными и не использовать db push. Восстановление ledger — отдельная согласованная операция, если потребуется.
4. Подготовить synthetic legacy/beta fixtures и запуск M36/M37 только на этом ref с проверками существующего контракта и транзакциями. Не копировать production-аккаунты или пользовательские данные. Exact hashes подготовленных M35/M36/M37 сохранены в supabase/rehearsal/pro-trial-test/manifest.json.
5. Выполнить настоящие Auth/PostgREST тесты с отдельными тестовыми пользователями и двумя сессиями. Ключи держать в памяти процесса, не писать в .env, логи или evidence. Временные изменения сроков/прав ограничить UUID fixture текущего запуска.
6. Проверить старую сборку до/после M37, уведомления и unsaved формы в браузере. Затем дать итоговый PASS/FAIL, blockers и production rollout plan; никаких production действий без отдельного разрешения.

## Почему сейчас остановлено применение

В исходном задании прямо указано: если тестовая база не соответствует M1–M35, предложить безопасный способ подготовки. Это условие сработало. Нужна согласованность следующего шага: добавить только M35 в тестовую базу и затем продолжить подготовку M36/M37 и интеграционные испытания. Владельцу с телефона достаточно подтвердить этот план; SQL запускать самостоятельно не нужно.
