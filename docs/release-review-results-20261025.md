# CoachFlow: подготовка релиза без адреса,25 октября 2026

Выполнены четыре согласованных пункта. Production/рабочий APK/Vercel не менялись; подключений к production в этом этапе не было. Commit/push/staging не выполнялись. Новые проекты/платные сервисы не создавались, действующий DELETE-ME не очищался.

| Область | Результат |
|---|---|
| Backup/restore M39 | PASS: настоящий read-only backup DELETE-ME с Auth/public/private/ledger; восстановление PostgreSQL17.6, точные row-digests и тела функций. Дополнительно 32 проверок независимого rich restore,22 реальных PostgREST/JWT/API проверок, поздний транзакционный отказ и отбраковка повреждённого архива. |
| Переход M35→M39 | PASS: 17 проверок dump/restore/pending-apply/replay rejection; сохранены beta, старые аккаунты без ретро-Trial, история и шесть фактических M32 implementations. M35 Auth в этой отдельной репетиции — синтетическая SQL-модель. |
| Рабочий APK | PASS по доступным метаданным:7 локальных original APK, versionCode1, единый прежний сертификат. Bridge M35→M39:19 проверок; adapters18; release guards26; local key restore/sign9. Реальной установки original-package/его Auth storage в этом этапе НЕ БЫЛО. |
| Git | Подготовлены manifest и проверка известных форматов секретов/запрещённых артефактов. Финальный результат — evidence git-preflight.json. Index пуст; commit/push отсутствуют. Исторические M1–M37 не менялись. |
| Инструкция | [Точный порядок выпуска и восстановления](release-runbook-m39-20261025.md), включая M39 baseline backup и запрет rollback к старому SELECT* клиенту. |

## Что именно доказано backup-проверкой

Архив создан из одного REPEATABLE READ READ ONLY snapshot Test по TLS, зашифрован AES-GCM с DPAPI-защищённым ключом. Восстановлены настоящие Auth users/identities/sessions и custom hooks, public/private data, migration ledger. Во время импорта hooks не перезапускали Trial/регистрацию/награды. Сравнены RLS, функции, table/column ACL, constraints и triggers с действующим Test. Незначительное представление owner ACL NULL и explicit owner grant приведено к PostgreSQL acldefault; права не игнорировались.

Синтетические тренировочные данные создавались исключительно в локальной восстановленной копии: Trial+queued days, активные бонусы, billing/beta pauses, Free slots/tombstones, история, темы/метки/избранное, незавершённое приглашение и четыре уникальные награды. Второй независимый restore сохранил все строки; четыре награды остались четырьмя. Нативный pg_restore --single-transaction реально откатил импорт при поздней намеренной ошибке CREATE POLICY.

Во время настройки стенда исправлены транспорт COPY/ожидание фонового pg_ctl и переносы строк Windows. Финальная процедура использует бинарный native pg_restore напрямую в БД, без превращения dump в SQL-текст; исходные тела M32 совпадают точно. Это изменения инструментов проверки, приложение и миграции ради restore не переписывались.

Все временные архивы, ключи, credentials, Auth-копии и локальные базы удалены. Фоновый сервер слушал только 127.0.0.1 с SCRAM и защищёнными ACL; теперь остановлен. Временный Test login истёк; оставшихся backup connections0. Неизменность всех исходных public/private таблиц Test подтверждена digest; ledger39 и исходный Auth-аккаунт сохранены.

## Что НЕ доказано этим этапом

- Это не свежий production backup: production не подключался, прежний проверенный production-архив уже удалён в прошлом этапе. Перед выпуском нужна свежая удерживаемая копия по отдельному согласованному доступу.
- Полный managed Supabase/GoTrue/SMTP/OAuth/Storage/Realtime restore с внешними secrets не запускался. Auth-данные/функции восстановлены; реальные HTTP-проверки здесь — PostgREST с временными JWT синтетических пользователей. Это честная граница локальной репетиции, а не обещание восстановления всего проекта одним SQL-файлом.
- Не проверялись установка original com.coachflow.app поверх рабочего приложения, все APK у других пользователей, installed PWA и публичные referral/App Links. Ранее Test v5→v7→v8 и OTA на Samsung PASS — отдельное доказательство.

## Подготовленные артефакты

- Новый pending-only файл: supabase/cutover/20261025120000_trial_referrals_pending_apply.sql. Применяет только M36–M39 одной транзакцией после exact M35 ledger; повторный запуск отвергает. Подготовлен локально, не применён к production/Test.
- Воспроизводимый генератор: scripts/prepare-referral-production-cutover-20261025.mjs --check. Исторический M36/M37-only генератор не менялся и для реферального релиза недостаточен.
- Хэши пакета и отдельных миграций: output/release-review-20261025/pending-m36-m39.json и evidence summary.json.
- Состав файлов для согласования: output/release-review-20261025/git-candidates.json; [план Git](git-review-plan-20261025.md).
- Полные обезличенные доказательства: supabase/attestation/evidence/release_review_20261025/.
- Действующий Test APK остаётся v8/build318dfc6f из предыдущей проверки; новый production APK не собран и не установлен. Адрес не подставлялся фиктивно, guards не снимались.

## Что требуется дальше

От владельца — выбрать production HTTPS OTA/public referral адрес и место независимой зашифрованной копии ключей; отдельно утвердить signing continuity и дальнейшие commit/push. Установка рабочего APK — только отдельным подтверждением конкретного пакета/стенда. Перед публикацией — актуальный production preflight/backup, обеспеченное окно остановки старых API writers/регистраций, финальная приёмка и отдельное разрешение миграций/публикации. Пока production NO-GO.
