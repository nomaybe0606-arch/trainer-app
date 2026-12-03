# CoachMate — актуальный план переноса M46

Редакция 03.12.2026. Production не переключён.

## Принятая архитектура

Используется официальный self-hosted Supabase через Docker, PostgreSQL 17.6,
Supabase Auth, PostgREST, Realtime и API gateway. Frontend сохраняет
VITE_DATA_PROVIDER=supabase. RLS продолжает использовать auth.uid().
Собственные Auth, refresh tokens и новый domain backend не создаются.

Основной исполняемый сценарий: deploy/timeweb/RUNBOOK.txt.
Закреплённые версии: deploy/timeweb/upstream.lock.json.
Инвентарь M46: supabase/timeweb/copy-manifest.json (43 public-таблицы).

## Frontend и существующие операции

Текущие Supabase SDK/RPC остаются каноническими. Создание, сохранение,
завершение и перенос тренировок используют прежние атомарные RPC;
права доступа и идемпотентность сохраняются.
Node host server/timeweb/main.mjs обслуживает существующий
api/coachflow-ai.ts. Nginx отдаёт SPA и проксирует Auth/REST/Realtime/Storage;
SSE не буферизуется. Неподдерживаемые /api/* возвращают 404.

## Устаревшие предложения — не активный путь

server/src/routes/manifest.ts, src/data/provider/timeweb и SQL
supabase/timeweb/0001_identity_and_request_context.sql — прежний проект
собственного backend. Он не реализован и НЕ требуется для Docker Supabase.
Не включать timeweb-api, app.current_user_id() или новые /api/auth/*.
Не применять старые заготовки, рассчитанные на 16 таблиц.

## Данные и безопасность

Переносятся Auth UUID/bcrypt, public, coachflow_private, ledger миграций,
все relational AI-записи и неизменяемый legacy-архив. Перенос выполняется
скриптами scripts/timeweb/* с consistent snapshot, шифрованием, проверкой
строк/метаданных и защитой от повторного импорта. Старая AI writer-ветка,
повторная выдача Trial/кредитов и переинициализация финансов запрещены.
Новые серверные секреты отделены от public frontend-конфигурации.
Отдельный execution SHA берётся из фактической новой сборки; существующее
финансовое согласование, лимит и uncertain-записи остаются прежними.

## Следующие шаги после предоставления сервера

1. Linux Docker build/up и отдельный синтетический Supabase smoke.
2. Проверка HTTPS, реального Auth, SMTP, RLS двух тренеров и целевых устройств.
3. Проверка совместимости исходной Cloud-схемы и пустой целевой базы.
4. Независимая репетиция восстановления и сохранность ключа вне сервера.
5. Только после отдельного решения: остановка source writers, финальный
   импорт/verify и переключение с единственным активным контуром записи.

До целевых записей возможен возврат frontend/DNS и снятие source freeze.
После новых записей простой возврат старой базы недопустим: предпочтителен
откат кода на той же новой базе либо отдельно проверенная обратная сверка.
Подробные GO/rollback-команды и необходимые доступы приведены в RUNBOOK.
