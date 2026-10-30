> Обновление M42, 29.10.2026: актуальные результаты — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Ниже сохранены исходные результаты глубокого аудита до реализации M42; прежние формулировки «proposal» / «APK не пересобран» относятся к тому этапу. Production не изменён.

# Supabase

Production hcmkxgdavtxeeekvucis: фактический ledger M41, M36–M41 source statements совпали с canonical файлами. DELETE-ME njoazsdgeehxvaieyodw: M41, только tagged synthetic fixtures; reset/перезапись restore-стенда не выполнялись. Исторические миграции не менялись.

27 public tables с RLS, 58 SECURITY DEFINER, у всех закреплён search_path. Live каталог индексов/триггеров/ACL сохранён в output/stabilization-20261029/schema-audit.json. Missing index не выводился только по факту Seq Scan малой таблицы.

Новый hosted referral прогон: 41 PASS с настоящими Auth/PostgREST/RLS/RPC. Два клиента; 4 workouts не хватает; 5 за 2 дня не хватает; 5 за 3 дня дают одну награду; completion race/re-save/delete+recreate не удваивают reward; очередь Trial, paid pause/resume, активация из Free, 130 дней без лимита 30/60/90, возврат всех Pro-данных. Подмена дат/кошелька только у собственных tagged Test fixtures. Admin-confirmed fixture не доказывает email delivery.

Серверный календарный день — Europe/Moscow; workout event и reward operation уникальны. Связь назначается на Auth insert; metadata update не меняет inviter. Inviter видит обезличенный прогресс, raw wallet не client-writable. Beta-Pro сохранён, существующим аккаунтам Trial задним числом не выдавался.

Native loopback: 5 фаз PASS — M1–M41 Trial, M32/M33 регрессии, referral DB, реальный local PostgREST JWT/RLS и новые integrity/proposal tests. Cluster остановлен и удалён. Локальные Auth rows/JWT синтетические; hosted Auth — отдельный прогон. Старые 315 hosted не объявляются повторно выполненными.

Прошлые encrypted M35 backup и M41 baseline с фактическим restore сохранены. В этом аудите новый production dump не создавался; нельзя считать прежний snapshot свежей точкой после открытия доступа. Новый disposable cluster не содержал production данных.

Новых production/test migrations не применялось. Proposal M42 отдельно и требует review, client integration, direct-write concurrency tests и новой backup/cutover процедуры.

Signup открыт; Confirm email включён; custom SMTP отсутствует, quota=2/hour. Public signup фактически встретил 429. Требуется SMTP-SETUP.md.
