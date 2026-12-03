# CoachMate — зависимости Supabase, M46

Редакция 03.12.2026. Это карта действующих зависимостей, не план замены SDK.
Принято официальное Docker-размещение Supabase с прежними Auth/RLS/RPC.

| Область | Действующий механизм | Действие при переносе |
|---|---|---|
| src/lib/supabase.ts | Auth, профиль, signup/recovery, delete_trainer_account | Новый Supabase URL/ключи и Auth redirect allowlist; UUID сохраняются |
| src/lib/hooks.ts | PostgREST, клиенты, каталог, workouts, templates | Сохраняются SDK и tenant-scoped query keys |
| src/lib/workoutService.ts | Атомарные RPC, фактические подходы, завершение | Перенести определения/права/receipts, проверить nonce replay |
| src/lib/workoutDetail.ts | Связанный агрегат тренировки | Проверить PostgREST relationships и RLS |
| src/lib/templateService.ts | Шаблоны и группы | Сверить строки/FK/права |
| src/lib/clientProgressService.ts | Замеры и безопасный локальный cache | Перенести M46-таблицы, сохранить identity guards и ключи |
| src/lib/exerciseHistoryService.ts | История выполненных подходов | Сверить данные, canonical exercise IDs и доступ |
| src/lib/feedbackService.ts, src/App.tsx | Feedback и Realtime badge | Проверить Realtime/WebSocket через gateway |
| experiments/coachflow-ai/src/beta | Relational AI, операции, бюджет, доменные RPC | Сохранить все записи, owner allowlist и финансовые защиты |
| server/timeweb | Host существующего AI API | Проверить Auth/SSE/readiness, без платных проб |

Точный перечень 43 public-таблиц, private-таблиц и M1–M46 закреплён в
supabase/timeweb/copy-manifest.json. Auth/Storage inventory собирается
динамически и проверяется перед записью. Платформенные данные архивируются
полностью; несовместимые непустые области не пропускаются молча.

Прежние /api/clients, /api/workouts и app.current_user_id() из server/src —
историческое предложение, а не работающие маршруты нового размещения.
Актуальный сценарий: deploy/timeweb/RUNBOOK.txt.
