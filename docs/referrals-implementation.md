# Обновление 25 октября: hosted и Samsung

Ниже сохранён первоначальный локальный отчёт. Его статусы hosted/Android NOT RUN заменены результатами последующего этапа: [Samsung и настоящий Supabase](referrals-samsung-results-20261025.md). Production/PWA публичные ссылки/новая restore-репетиция остаются непроверенными.

# CoachFlow — реферальная система, 25 октября 2026

Реализована локально, готова к проверке кода и изолированной интеграционной приёмке. **Production rollout: NO-GO.** Production/Test Supabase, Vercel, действующие APK и OTA-каналы не менялись. Commit/push/deployment не выполнялись. [Исходный аудит и архитектура](referrals-design.md).

## Реализовано

- Постоянный уникальный серверный 12-символьный код у нового и существующего аккаунта. Привязка возможна только в INSERT Auth пользователя, не при входе, восстановлении профиля или изменении metadata. Клиент передаёт код; UUID приглашающего определяет сервер. Самопривязка и ручные записи запрещены.
- Автоматическая награда только приглашающему: ровно 10 дней, один журнал/operation UUID на реферальную связь. Число приглашений/наград/баланс не ограничены бизнес-лимитами. Баланс numeric, API возвращает большие значения строками, не обрезая до JS integer.
- Условия: 2 созданных после регистрации клиента, 5 разных сохранённых завершённых тренировок в 3 разных дня. Архивирование не отменяет факт создания клиента. Для завершения нужна серверная start receipt. Группы упражнений считаются одной тренировкой; разные participant workout ID — отдельными. Дата — первое серверное завершение по Europe/Moscow; scheduled_date, часы устройства и присланный completed_at не влияют.
- Повторные saves, reopen/finish, удаление/recreate с тем же ID не создают новую единицу прогресса. Удалённые или снова незавершённые тренировки не учитываются до награды. Уже выданные дни не отзываются. После награды новые события для этой связи не собираются.
- Серверный бонусный wallet включён в тот же has_pro/RLS механизм, что Trial/manual/beta/billing. Приоритет Trial → действующий внешний Pro → бонусы → Free. Пересекающиеся Trial/paid интервалы исключаются как объединение: бонусы не расходуются параллельно. Платный период, начавшийся во время бонусов, сохраняет остаток и ставит его на паузу. Постоянный beta/manual Pro сохраняет бонусы без расходования.
- Доступ считается по серверному времени без cron или часов frontend. При добавлении награды/изменении внешнего периода баланс пересчитывается под блокировкой entitlement. Истёкшее время не становится долгом для будущих наград. Награда, wallet и completed workout фиксируются в одной транзакции; rollback не оставляет отдельного кредита.
- После реферального Pro используются существующие три фиксированных Free-слота. Нет удаления/пересоздания клиентов, истории или персонализации. Первый бонус legacy Free переводит только его future-expiry policy в referral, не выдавая Trial; при окончании фиксируются первые 3 по прежней сортировке created_at/id. Старые аккаунты без бонуса и beta не переводятся автоматически на Trial.
- Окно завершения связано с конкретной серверной receipt и непрерывным Pro-периодом, максимум 3 часа после его конца. Имена старых receipt-колонок сохранены; существующие M37 RLS/дочерние проверки продолжают работать. Одновременные повторные starts не меняют deadline. Если Pro закончился во время самого RPC, используется момент старта, а не поздний ответ. Удаление тренировок не переписано.
- Экран «Пригласить тренера» доступен из настроек на любом тарифе. Ссылка/код, Copy/Share, общие счётчики, дни и постраничный список с 0/2, 0/5, 0/3. Имена/email/UUID приглашённого, данные его клиентов и тренировок не раскрываются. Видны только анонимный номер, прогресс и статус. Пагинация 50 записей не ограничивает общее число приглашений.
- Альтернатива бесплатного Pro добавлена в тарифы, Free-лимит клиентов и Pro-уведомление настроек. Без автоматических переходов или рекламы поверх тренировок. Новых платежей/фиктивной покупки нет.
- /r/CODE и ?ref=CODE открывают регистрацию с сохранённым публичным кодом. Код сохраняется до успешного signup; при ошибке доступна повторная попытка. Password/confirmation остаются в памяти формы. Возврат из privacy и recovery route сохранены; recovery имеет приоритет над referral query. Ошибка недоступного RPC не выдаётся за неверный код и не приводит к signup без приглашения.

## Данные и миграции

| Файл | Назначение |
|---|---|
| M38: 20261024120000_referral_entitlements.sql | Wallet, расходование вне Trial/Pro, точный Pro horizon, аддитивный entitlement JSON, согласование grace и Trial notices |
| M39: 20261024130000_referral_activity.sql | Коды, связи, минимальные client/completion события, уникальный reward ledger, registration/activity hooks, validate_referral_code/get_my_referrals |

Все шесть новых таблиц включают RLS и revoke browser privileges. Чтение/запись через private SECURITY DEFINER helpers с search_path=pg_catalog, а публичные RPC проверяют auth.uid(). Anonymous RPC возвращает только boolean валидности публичного кода. В M39 Auth signup блокируется на время backfill/установки trigger, чтобы не пропустить регистрацию. M38/M39 применять вместе после M37 в согласованной транзакции.

Обновлён только генерируемый manual_apply_all_migrations.sql: 39 канонических миграций. Изменения Position XX/37 → XX/39 — служебные маркеры, не изменение исторического SQL. **Полную историю нельзя запускать на существующей базе.** Production ранее был M35; эта задача не обновляет его ledger и не готовит разрешение применить всю историю.

Контракт get_my_entitlement сохраняет plan free/pro и прежние поля; добавляет source=referral, pro_access_ends_at и строковые referral_remaining_seconds/days. NULL horizon при Pro означает непрерывное неограниченное покрытие; старый M37 без поля поддерживается. Frontend использует server_now+монотонное время и обновляет права при истечении, не доверяя Date.now. begin_workouts сохраняет прежнюю форму и возвращает точные completion_deadlines по ID.

## Проверки

| Область | Результат |
|---|---|
| Новая схема/реферальная логика/RLS/истечение/пауза/гонки/rollback/группы/граница RPC | 73 PASS, настоящая локальная PostgreSQL |
| Прямой PostgREST HTTP, JWT, чужие cursor, закрытые таблицы, сохранение M37 SELECT* запрета | 17 PASS |
| Actual React App/registration/privacy/referral screen, веб/PWA и Android adapter | 33 PASS |
| Реальная функция signup, нормализация/metadata, Confirm email response, invalid/network/duplicate | 9 PASS с замоканным Supabase SDK |
| UI entitlement horizon, чужая identity, неверные часы, backward M37 contract | 9 PASS |
| Существующая Trial SQL матрица | 144 PASS на M1–M39 |
| M32 transactional, M33 groups, IDOR, global RLS SQL fixtures | PASS |
| Независимые SQL соединения, старые races и account deletion | 15 races + grouped grace/delete PASS |
| Actual React обычные/групповые/параллельные autosaves | 22 PASS |
| Native OTA controller / React guard | 31 / 20 PASS; plugin mocked |
| Trial notification delivery, session isolation A–D, PWA update suite | PASS |
| Typecheck app/node, lint, Vite build, migration bundle/RLS/baseline conventions | PASS |

Новые SQL проверки реально заработали 130 дней за 13 отдельных квалификаций; отдельно проверено большое numeric значение. Пересекающиеся группы проверок нельзя суммировать как независимые E2E. Искусственное перемещение дат касается только синтетических server events/wallet/receipts в удаляемом локальном кластере. Один boundary-тест задерживает ответ только локального base RPC: настоящее серверное время пересекает конец Trial. Миграции/RLS ради тестов не ослаблялись. Устаревший exact count 12 публичных RPC в тесте обновлён на 14 при наличии двух новых RPC; M37 по-прежнему ожидает 12. Фикстуры grace используют одну server timestamp вместо трёх разных микросекундных clock_timestamp.

Все собственные PostgREST/PG процессы остановлены, временный кластер удалён. Логи — output/referral-tests. Обезличенные результаты и SHA256 M38/M39 — supabase/attestation/evidence/referrals. Реальных пользователей/секретов в отчёте нет.

Локальный повтор:

    node scripts/run-referral-tests.mjs
    node scripts/check-referrals-react.mjs
    node scripts/check-referral-registration.mjs
    node scripts/check-referral-entitlements.mjs
    npm run typecheck
    npm run lint
    node scripts/generate-migration-bundle.mjs --check

Native PostgreSQL/pg/JSDOM/PostgREST используются из уже имеющихся игнорируемых output runtime/tools; ничего платного или внешнего не создаётся.

## Ограничения и действия перед публикацией

1. Настоящие Supabase Auth/Confirm email/повторный signup и управляемый PostgREST/RLS на M38/M39 ещё NOT RUN. В SQL стенде Auth строки синтетические, JWT проверяет настоящий локальный PostgREST с временным ключом. Реальный SDK signup/UI tests используют mock boundary. Не переносить PASS автоматически на hosted Supabase; действующий DELETE-ME/backup-restore не затрагивался.
2. Нужна отдельная приёмка установленной PWA и Android на устройстве. Platform adapters проверены, нативного install/OTA/Share sheet здесь не было. Web Share API имеет fallback копирования. Существующие Testv6/production staging были собраны раньше рефералов и этой функции не содержат; не публиковать их как реферальный релиз.
3. Настроить VITE_PUBLIC_APP_URL на выбранный реальный публичный origin; VITE_WEB_APP_URL — fallback. Web/PWA без настройки используют текущий origin; Android localhost не рекламируется, доступны постоянный код и ручной ввод при регистрации. Автоматические Android App Links и передача кода через установку из магазина требуют выбранного домена, association и отдельной нативной приёмки. Это не реализовано фиктивной ссылкой на coachflow.app.
4. Будущий billing-provider должен менять Pro-покрытие вперёд по времени. Backdated изменения при начисленных бонусах сервер отвергает с 22023: необходим отдельный reconciliation, иначе потеря уже потраченных дней была бы скрытой. Сама платная подписка/YooKassa не реализованы. Существующая модель допускает один внешний beta/manual/billing период; будущий billing обязан сохранять permanent beta, а не перезаписывать его.
5. Критерии активности не доказывают, что разные аккаунты принадлежат разным людям. Самопривязка/повторная привязка/двойное начисление закрыты; Sybil через новые email требует отдельно согласованной проверки identity/risk без скрытых лимитов.
6. Перед production нужен свежий read-only preflight и backup/restore drill уже для M38/M39. В inventory включить Auth metadata, entitlements, wallet/accounted_at, codes, links, events, ledger, схемы/функции/RLS и ledger миграций. При доверенном восстановлении Auth нельзя повторно запускать signup hooks как новые регистрации: отдельно отрепетировать порядок/временное отключение triggers только на restore-стенде и точное восстановление исходных кодов/Trial/балансов. Старый M35 restore proof этого не доказывает. Здесь production-данные не копировались.
7. Сначала отдельно согласовать и проверить backend M36–M39 на подходящем стенде; затем новый frontend/native acceptance. Не снимать column ACL, не выдавать локальный Pro и не менять Trial ради совместимости. Порядок перехода старых APK через M35 bridge остаётся прежним. Production migration/APK/Vercel/OTA/commit/push требуют отдельного решения владельца.

Файлы UI: src/components/ReferralScreen.tsx, RegisterScreen, SettingsScreen, SubscriptionScreen, ClientsScreen, ProFeatureNotice; App route. Модель: src/lib/referralLinks.ts, referrals.ts, supabase.ts, trialModel.ts, entitlementState.ts, entitlements.ts. Исторические M1–M37, WorkoutService/ProgressionView, удаление тренировок, native Android/PWA updater, платежи/Timeweb не переписывались.
