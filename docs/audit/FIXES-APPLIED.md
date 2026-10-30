> Обновление M42, 29.10.2026: актуальные результаты — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Ниже сохранены исходные результаты глубокого аудита до реализации M42; прежние формулировки «proposal» / «APK не пересобран» относятся к тому этапу. Production не изменён.

# Изменения

## Опубликовано

Только initial copy display fix. Explicit adoption подтверждённого server plan, обычные refetch не заменяют dirty editor. Frozen manifest output/stabilization-20261029/release-copy-fix/web-candidate.json; все 13 remote bytes сравнены.

## Только локально

- App: одинаковая anonymous identity не сбрасывает referral form.
- previousWorkoutCopy: trainer/generation cache и late response guard.
- supabase/feedback: без полного auth URL в диагностике.
- registrationErrors/RegisterScreen: честные SMTP quota/maintenance сообщения.
- WorkoutBuilder/builderDraftRecovery: original server version, guard legacy draft без baseline, trainer/context persistence и quota warning.
- ProgressionView/workoutRecovery: server recovery пустого плана только после согласия и архива snapshot.
- hooks/ClientProfile: ошибка истории остаётся ошибкой, доступны cached data и retry.
- package/lock: SDK 8.4.3, Vite 6.4.5, plugin 4.7.0 и совместимые transitives; npm audit 0.
- Regression scripts before/after для новых дефектов, fault/concurrency SQL; стандартизирована JSDOM browser environment теста.

## Предложение

M42_atomic_workout_writes.sql вне canonical migrations: два invoker RPC, проверенных в disposable PG. Нет ledger entry и production apply. Существующий frontend продолжает M41 protocol. Нельзя заявлять CF-AUD-006/007/008 закрытыми, пока baseline/nonce/legacy direct writes не интегрированы.

Исторические M1–M41, .env, signing keys, USB archive и APK v10 не изменялись. Никаких новых APK/OTA/commit/push. Новые attestation outputs копируются отдельно, исторические tracked evidence восстанавливаются, чтобы не переписывать прежние доказательства.
