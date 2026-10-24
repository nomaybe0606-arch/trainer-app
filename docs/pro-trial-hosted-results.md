# CoachFlow Pro Trial — интеграционные результаты 14 октября 2026

**Решение о production: NO-GO до снятия блокеров ниже.**

**Дополнение после отдельной legacy-проверки 14 октября:** 42 diagnostic + 6 временных view checks PASS; полноценная совместимость BLOCKED не только из-за 403. Старый APK не читает entitlement/не подтверждает старт; старые autosave функции допускают ложный успех при RLS zero-row UPDATE. M36/M37 и права не менялись, постоянный facade не добавлялся. [Точные ограничения и стратегия обновления](pro-trial-old-build-compatibility.md).


Цель всех удалённых запросов/изменений — только DELETE-ME-CoachFlow (njoazsdgeehxvaieyodw), PostgreSQL 17.6. Production hcmkxgdavtxeeekvucis не использовался для SQL, регистрации, изменения данных или испытаний. .env, M1–M35 и реальные пользовательские данные не изменены. Commit, push, deployment не выполнялись.

## Применение и схема

Исходная структура соответствовала M1–M34, M35 отсутствовала; migration ledger отсутствует. После прямого согласования владельца применена только M35, затем M36/M37. Full-history bundle и db push не запускались. Даты и права изменялись только у синтетических fixture UUID, проверенных по уникальной метке запуска.

При HTTP-тесте обнаружен отказ INSERT RETURNING: SELECT policy пыталась найти ещё не вставленную строку по ID. Исправлены только новые client/workout SELECT predicates в M37: проверяют поля новой строки и прежние серверные права/выделенные места/receipt. Это не выдаёт более широкие права. Добавлены четыре native SQL-регрессии для Pro/Free client/workout INSERT RETURNING. Исправление применено к тестовой базе отдельным patch, затем включено в подготовленную M37. Начальный и итоговый SHA-256 сохранены в rehearsal/pro-trial-test/manifest.json. M1–M35 неизменны: 35 файлов сверены с Git.

Финальный read-only каталог public совпадает с локальным M1–M37: 0 различий по таблицам/RLS, колонкам/default/NOT NULL, constraints/indexes, policies, public functions/EXECUTE ACL и triggers. Это не утверждение о достоверной истории ledger, owners/default privileges или SMTP; отдельные ACL проверены ниже. Ledger не подделывался и не восстановлен.

## PASS/FAIL

| Проверка | Статус | Доказательство |
|---|---|---|
| M35/M36/M37 только на тестовом проекте | PASS | Manifest timestamps/hashes и финальный catalog comparison |
| Реальный Auth Admin create и password sign-in | PASS | Синтетические users, реальные подписанные JWT |
| Сохранение прежнего beta-Pro без Trial | PASS | Synthetic account с прежним beta UUID создан до M36, sign-in и entitlement через PostgREST |
| Старый Free без ретроактивного Trial | PASS | Создан до M36; четыре старых клиента сохранены доступными по legacy-условиям |
| 14 дней при серверной публичной регистрации, отсутствие сброса при входе/восстановлении профиля | PASS | 19 дополнительных checks: public signup 200 с настоящей сессией, PostgreSQL calendar dates, второй login/refresh, duplicate signup и запрет изменения прав |
| Trial → Free, 0–6 клиентов, первые три, архив/новые свободные места, запрет ротации | PASS | Реальные HTTP запросы, проверка второго JWT и fixed timestamp |
| Четыре Pro-возможности отключаются, данные сохраняются и возвращаются | PASS | Клиенты, маскирование цвета, RLS favorites, Standard/сохранённая Olive, восстановление Pro |
| Начало до expiry, конкретные parallel receipts, 3h grace и истечение | PASS | Два фактических begin RPC до короткого server deadline; ожидание настоящего expiry; 3h expiry ускорено изменением только fixture receipts |
| Группы упражнений и завершение | PASS | Aggregate save, partial replacement с сохранённым выполненным подходом, finish и отказ последующего grace edit |
| Одновременные JWT-сессии | PASS | Два sign-in, гонка за последним местом и notification claims |
| Два физических устройства | NOT RUN | HTTP sessions не объявляются физическими устройствами |
| Прямые PostgREST/RPC, IDOR, anonymous и закрытые base RPC | PASS | 239 HTTP assertions в повторном прогоне 14 октября, blockers: 0 |
| M32/M33/IDOR/global RLS на настоящем hosted PostgreSQL | PASS | 155 pgTAP assertions, все fixture изменения ROLLBACK |
| React-уведомления и блокировка active/unsaved state | PASS | 14 checks настоящего TrialNotice/trialActivity в JSDOM с реальными PostgREST claims |
| Полный визуальный E2E, unsaved ProgressionView после reload | BLOCKED | Chrome открывает приложение, но tool не подключает debugger; screenshot/DOM полного приложения не получены |
| Обычная публичная регистрация /auth/v1/signup | PASS | После отключения Confirm email владельцем только в тестовом проекте: HTTP 200, серверный Trial и настоящая сессия без Admin-confirm; основной runner также PASS |
| Старая сборка с clients.select('*') после M37 | FAIL | До M37: 200. После M37: 403/42501, в том числе для beta-Pro |
| Очистка собственных фикстур | PASS | 14 октября: 26 проверенных счётчиков Auth/сессий/пользовательских и дочерних данных = 0; системные каталоги сохранены |

Native перепроверка после исправления: 144 assertions, прежние SQL suites, grouped grace и 15 настоящих двухсоединительных races. TypeScript, build, check:db и UI model checks проходят. Build сохраняет предупреждение о большом JS chunk.

Hosted pgTAP запускается настоящим расширением в транзакции и откатывается вместе с фикстурами. Для global RLS negative anon results_eq адаптер допускает SQLSTATE 42501 вместо ожидаемого count=0: hosted table ACL строже локальных scaffolding grants. Реальные anon privileges не расширялись. Все 75 assertions захвачены, not ok и plan mismatch: 0. Это адаптация ожидаемого отказа, а не ослабление защиты.

React/JSDOM — проверка поведения компонента, не визуальный browser E2E. Identity/supabase imports в компоненте заменены тестовым adapter; его RPC идут в реальный test PostgREST с user JWT. Блокировка busy/blocked проверяет отсутствие запроса claim, показ трёх этапов после safe state, dismiss/no repeat и scoped dirty recovery. Полный unsaved workout reload на реальном экране остаётся обязательным.

## Повторная проверка 14 октября и Confirm email

Владелец временно отключил Confirm email только в DELETE-ME-CoachFlow. GET /auth/v1/settings подтвердил mailer_autoconfirm=true и разрешённую регистрацию. Публичный POST /auth/v1/signup вернул 200 и настоящую сессию без Admin-confirm. PostgreSQL выдал Trial от 2026-10-14 10:23:22.263603 UTC до 2026-10-28 10:23:22.263603 UTC — 14 календарных дней Europe/Moscow. Login второй сессии, refresh, восстановление профиля и duplicate signup не продлевают срок. Прямая запись в entitlement отклонена. Отдельный набор: 19 PASS.

Полный HTTP-набор повторён после изменения условия: 239 PASS, blockers=0. Предыдущая запись с почтовым блокером сохранена как http-integration-before-public-signup-fix.json; новая проверка не подменяет историю. Дополнительное доказательство: public-signup-20261014.json. Тестовые даты менялись только в остальных помеченных fixture accounts; в отдельном public-signup тесте даты не ускорялись.

Финальная проверка завершена: **427 PASS** (19 public signup + 239 HTTP + 155 hosted SQL + 14 React/JSDOM). Схема public повторно сверена с M1–M37: 0 различий. Все 35 исторических файлов миграций неизменны. 26 счётчиков, включая Auth identities/sessions/refresh tokens, клиентов, историю, подходы, группы, персонализацию, уведомления и receipt: 0. Evidence: summary-20261014.json и final-fixture-counts-20261014.json.

Очистка подтверждена; можно вернуть Confirm email в положение ON в **тестовом** проекте. Автоматически настройка не менялась; production настройки не затрагивались. Это не проверка отправки письма: реальная доставка и confirm-link flow при включённом подтверждении остаются непроверенными. Если production использует этот flow, его нужно проверить на контролируемом тестовом адресе в отдельном окружении, сохраняя подтверждение email.

Документация об исходном почтовом ограничении: https://supabase.com/docs/guides/auth/passwords и https://supabase.com/docs/guides/auth/auth-smtp. Старые 400/429 относятся к состоянию 13 октября до изменения тестовой настройки.

## Отдельное решение проблемы старых сборок

Рекомендуется согласованное переключение M36/M37 и совместимой сборки с обязательным фактическим обновлением старых клиентов. Старая сборка с SELECT * до обновления останется закрыта; обещать ей совместимость нельзя. Возвращать SELECT на исходный color_label недопустимо. Если старые сборки обязаны работать без обновления, нужен отдельно спроектированный маскирующий серверный слой, включая проверку PostgREST relations и всех операций записи. Подробное предложение: [pro-trial-old-build-compatibility.md](pro-trial-old-build-compatibility.md). Никакое ослабление защиты или изменение механизма PWA update не выполнено.

## План безопасного внедрения в production

1. Public signup test завершён. Выполнить полноценные UI/E2E checks, включая повторный вход, две независимые среды браузера, active/group workout у границы expiry, несохранённую форму, reload recovery, theme fallback/restore и закрытие уведомлений. Отдельно проверить реальную доставку подтверждения там, где email confirmation остаётся включённым.
2. Принять решение по несовместимым старым сборкам. Без ослабления запрета raw colors они не могут продолжать select('*'). Минимальный план — согласованный maintenance/cutover и обновление клиентов перед включением M37. Если требуется работа старых сборок без обновления, нужен отдельный дизайн совместимого masked read слоя; текущий M37 в таком виде не публиковать. Android/PWA update не менялись.
3. Только после отдельного разрешения провести production read-only preflight: точный ledger до M35, реальные ACL/owners/default privileges/exposed schemas, источники Pro и соответствие beta ID. Backup/PITR и восстановление должны быть проверены владельцем; production здесь не проверялся.
4. Подготовить план остановки выпуска и возврата к совместимой UI версии, сохраняя серверную защиту, entitlements/trial dates/allocations/notices/history. При несовместимости закрыть проблемные операции до исправления; не возвращать старые небезопасные grants/policies. Не удалять данные и не продлевать Trial откатом. Не использовать полный migration bundle на живой базе.
5. В согласованное окно применить только pending M36, затем M37, каждую одной транзакцией, reload PostgREST schema cache, опубликовать совместимую UI сборку, проверить собственные canary accounts и журнал ошибок. Учесть Auth table lock M36 и открытую старую UI cache.
6. Наблюдать RLS/latency/deadlocks, retries и очереди сохранения; сохранять fail-closed поведение. Коммит, push, migration apply и production deployment — отдельные согласованные действия, не часть этого выполненного запуска.

## Воспроизведение без production

Все remote helpers жёстко используют njoazsdgeehxvaieyodw, проверяют project name/health и принадлежность JWT API keys этому ref. API keys/passwords/JWT не пишутся в файлы и evidence. Создание fixture и изменение сроков — только с уникальной меткой запуска; cleanup проверяет ту же метку. .env не используется для remote credentials и не редактируется.

~~~powershell
npm.cmd install --prefix output/pro-trial-runtime --no-audit --no-fund --ignore-scripts @electric-sql/pglite@0.5.8 embedded-postgres@18.4.0-beta.17 pg@8.23.1 react@18.3.1 react-dom@18.3.1 jsdom@26.1.0
node --use-env-proxy scripts/check-pro-trial-hosted-http.mjs
node --use-env-proxy scripts/check-pro-trial-hosted-sql-regressions.mjs
node scripts/build-pro-trial-react-check.mjs
node --use-env-proxy scripts/check-pro-trial-react-notifications.mjs
node scripts/inspect-pro-trial-hosted-baseline.mjs --after-migrations
~~~

Для отдельного public signup теста: node --use-env-proxy scripts/check-pro-trial-public-signup.mjs. Он требует mailer_autoconfirm=true, проверяет test ref и хэши, удаляет только собственный tagged fixture и сверяет исходные/итоговые counts. Не запускать его с включённым Confirm email в ожидании успеха без подготовки подтверждения. Evidence: supabase/attestation/evidence/pro_trial_hosted_20261013. Test migration provenance: supabase/rehearsal/pro-trial-test/manifest.json.
