# CoachFlow: пакет изменений для согласования Git

Ничего не добавлялось в index, commit/push/merge не выполнялись. Ветка integration/pro-trial-pwa-20261024; исходный HEAD e1ab44024b45904bc7cec4cc05bc3c7da6343eb5. Перед будущим push отдельно проверить actual remote/upstream и Vercel branch policy: подготовка Git не разрешает deployment.

## Состав

1. Реферальная функциональность: M38/M39, generated manual migration bundle, server entitlement/wallet/registration/activity hooks, UI приглашений/регистрации/Free CTA, current IDOR matrix и соответствующие автоматические проверки. Server/UI/schema сохранять согласованным набором; generated full bundle НЕ запускать на существующей БД.
2. Исправление сообщения после подтверждённого отказа доступа к тренировке: ProgressionView.tsx, workoutAccessError.ts и regression actual React25. Серверная защита и функция удаления тренировок не меняются.
3. Инструменты/обезличенные доказательства Samsung, hosted Auth и Test OTA. Они фиксируют настоящий install/rollback, но не содержат APK, keystore, credentials, local recovery либо raw Auth-дампы. Приватные runtime материалы находились только в игнорируемом output и удалены после проверок.
4. Backup/restore, совместимость и выпуск: новый pending-only M36–M39 пакет, генератор, Test-only read-only export/local restore/API/preflight tooling, release/runbook и evidence текущего этапа. Новый пакет — HOLD-артефакт для проверки, его наличие в Git не разрешает SQL/deployment.

Рекомендуемый порядок отдельных commits после согласования: (1) referrals server+UI+tests+bundle; (2) access-error message+regressions; (3) release/restore tooling, pending artifact и документация; (4) связанные обезличенные evidence при необходимости. Первый commit уже должен содержать все зависимости, перечисленные в reports. Не применять промежуточные commits к production и не отправлять ветку в main автоматически.

## Проверка

scripts/check-release-git-candidates-20261025.mjs проверяет tracked diff и untracked candidates, private/generated extensions и каталоги, private PEM blocks, Supabase/GitHub секреты, literal JWT и DB URL с паролем. Совпадения выводятся только по файлу/типу, без значения. Проверены ignore для .env, DB dumps, signing/DPAPI/recovery files; M1–M37 byte diff отсутствует; index пуст и diff --check чистый. Детальный SHA256/размер/группа каждого candidate — output/release-review-20261025/git-candidates.json. Сам generated scan-report исключён из hash manifest во избежание циклического self-hash.

Последние результаты: app/node typecheck и lint PASS; канонический bundle39 и pending generator --check PASS; restored schema/data/API и bridge checks PASS. Локальная проверка signing backup не подтверждает независимую копию. Тестовый канал, APK и приватные keys не включать в commit; public OTA key является открытым материалом, не паролем.

Автоматический scan — проверка перечисленных форматов, а не доказательство отсутствия любого возможного секрета. Перед commit использовать точный manifest и review, не git add . поверх непроверенных новых файлов. До явного решения владельца index остаётся пустым.
