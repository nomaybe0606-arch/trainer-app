# CoachFlow — совместимый переход M35→M37, 22 октября 2026

> Дополнение24октября: реальная локальная API/UI репетиция M35→M37 завершена36 PASS; подготовлены ключи и signed staging. Границы доказательства, независимый backup/HTTPS/original APK ещё открыты: [новый отчёт](m35-api-and-release-preparation-20261024.md). Старые NOT RUN ниже относятся к22октября.

> 24октября: Test v5 реально установлен поверхv4, same account/data retained, actual group save/finish/restart PASS, synthetic cleanup PASS. Сейчас badge84c4a797. Original production package не обновлялся. [Актуальный отчёт](samsung-transition-v5-install-20261024.md). Ниже зафиксирована подготовка22октября.


**Локальный код и отдельный Test APK-кандидат подготовлены. Production NO-GO; установок и публикации не было.** Владелец выбрал Samsung и отдельно согласовал подготовку совместимого плана/сборки, сохранив отдельное подтверждение перед установкой.

## Почему потребовался переход

Рабочий com.coachflow.app на Samsung — v1 и production M35. Нынешний новый frontend требует RPC M36/M37; его обычная установка до миграций нарушила бы работу приложения. Существующий Test v4/167ebc9e и его успешный OTA-цикл не доказывают обновление original package. На Samsung пока не устанавливался ни новый original APK, ни новый Test v5.

## Реализованный адаптер

- Только явная переходная сборка с VITE_ENABLE_M35_BRIDGE=true допускает M35. Без флага остаётся актуальный M37 контракт. .env не менялся.
- Сначала запрашивается server get_my_entitlement. Успешный валидный ответ с совпадающим trainer ID закрепляет trial-v1 за backend в отдельном ключе localStorage. После этого downgrade запрещён, в том числе при ошибке/откате серверной схемы.
- M35 разрешён только при точном PGRST202 для get_my_entitlement, отсутствии pin, проверке user ID реальным Auth getUser и положительном SELECT id,color_label LIMIT0. Последний не возвращает Pro-значения и после M37 закрыт column ACL даже для beta. 401/403/сеть/таймаут/чужая идентичность/неполный переход не включают старый режим. Pin повторно проверяется после probe, чтобы задержанный M35 ответ не выиграл у параллельного успешного M37.
- В M35 нет фиктивного entitlement, server clock или Trial. Сохраняется только прежний beta preview allowlist после проверки Auth. В M37 используются исключительно серверные права, без объединения с allowlist.
- Список/профиль/архивирование адаптированы к существующему M35 API; чтение использует явные колонки. Free не запрашивает цветовые метки, beta сохраняет их. После обнаружения M37 используются list_my_clients/get_my_client/archive_my_client. Сортировка M35 сохранена created_at ascending; M37 остаётся штатной created_at,id.
- В M35 старт группы проверяет наличие всех принадлежащих тренеру workouts, не подделывая server receipts или 3h deadlines. В M37 используется begin_workouts; RLS и окно3h не менялись. Дубли/недоступные IDs и zero-row archive дают ошибку.
- M35 темы сохраняются по прежнему локальному контракту; после M37 — штатная server personalization с сохранением предпочтений. Все workout save/readback/zero-row гарантии и функция удаления тренировок сохранены.
- OTA trial-v1 до готовности сервера не применяется: при M35 показано понятное сообщение, current bundle/data не меняются. После M37 действует прежний безопасный handshake, подписи и watchdog. Нельзя называть M35 APK уже включённым Trial.

## Проверки

| Область | Результат |
|---|---|
| Реальные M1–M35→M36/M37 в изолированном PostgreSQL/PGlite |19 PASS: grants LIMIT0, отсутствие ретро-Trial, новая регистрация14дней, pin/гонки/отказы |
| Реальные функции adapters с явно тестовым транспортом |18 PASS: подтверждение Auth user, Free columns, beta, roster/detail/archive, группы, zero-row, переключение на RPC и запрет downgrade |
| Реальный DELETE-ME-CoachFlow Auth/PostgREST/RLS/RPC |18 PASS: actual bridge + current workout functions, server Trial14, roster, закрытый raw color probe, receipt четырёх тренировок/двух parallel-pair сценариев, autosave/finish/add/retry, expiry/locked writes, server-confirmed Pro restoration и сохранность групп |
| React группового autosave |17 PASS, оба Samsung эпизода, поздние ответы/отказ/confirmation failure |
| React регистрация/политика |19 PASS |
| OTA controller/React |29+17 PASS |
| Дополнительные регрессии |workout state, parallel groups, session isolation, Trial clocks/drafts/notifications, M32 integration PASS |
| Сборка |Vite+Gradle Test candidate PASS, app/node typecheck и lint PASS |
| Статический APK preflight |Test-only ref, appId/name, same cert, versionCode5, native key, safe OTA config, отсутствие production ref/private key PASS |

Две hosted попытки остановились на служебных Supabase SQL login-role500/544 и очистились. Тест перенесён на существующий admin HTTP API только для помеченных synthetic IDs. Ещё одна попытка выявила неподтверждённое восстановление тестового Pro; fixture усилен обязательным affected-row/readback и датами от server_now. Финальный прогон18/18 PASS, исходные Auth/clients/workouts/sets counts до/после равны1/0/0/0. Новый аккаунт владельца не менялся; секреты в evidence не сохранялись. Предыдущие неуспешные попытки сохранены отдельно, не считаются PASS.

**Граница доказательства:** M35 проверен изолированным SQL и actual adapter code с mock transport. Полного M35 Supabase Auth/PostgREST/UI device E2E нет. Реальный hosted прогон относится к M37. Нельзя выдавать это за завершённый original v1 upgrade или полноценный production acceptance.

## Артефакт для следующего разрешённого шага

C:/Dev/project/output/android-ota/CoachFlow-Test-transition-auth-20261022-v5.apk

- Package com.coachflow.app.test, CoachFlow Test, versionCode5.
- SHA256 a3e5cf90cade6d544625f024aa6d0cdfb7a4806777b3c298d2bccf03a9cd2ed3.
- Certificate SHA256 b994befd4df16fccf5ca0fd3092a3ed6e703a4409b2c6011bf41fc9f79cfe8ed, как у установленного Test v4.
- Embedded build84c4a797-bdfe-46d9-80e9-45f5f5142124. Только Test Supabase, прежний Test OTA trust/runtime. Канал не менялся; sequence12 рассчитан на native4 и не объявляется готовым OTA для native5.
- Первый candidate transition-20261022-v5 superseded; использовать только transition-auth-20261022-v5 с указанным SHA.
- Подготовлен, но не исполнен scripts/check-samsung-transition-install-20261022.mjs: fresh baseline, same signature/package, v4→5, exact APK hash, Test foreground/idle/no dirty/forms/pending saves, server/local/auth equality перед install-r; без uninstall/clear/downgrade. Сам script прошёл syntax check; установка пока NOT RUN.

## Signing / hosting

Публичный сертификат имеющегося исходного Android debug-keystore совпал с установленным original v1. Приватный ключ не экспортировался/не менялся. Это не независимый backup и не готовая release key custody. Новые production OTA ключи не создавались, произвольная смена Android сертификата не допускается.

Подготовлен только локальный вариант внутри существующего trainer-app: release/ota-existing-trainer-app/. Предложенный адрес https://trainer-app-umber.vercel.app/ota/channels/coachflow-production.json, без покупки домена/нового проекта. Это ещё не утверждённый/published native endpoint. Draft отделяет OTA404 от SPA fallback, no-store metadata, immutable ZIP, MIME/CORS и read-only HTTP. Корневой vercel.json не менялся; реальный Preview HTTP не проверен. Правила основаны на официальной модели Vercel routes: https://vercel.com/docs/project-configuration/vercel-json .

Изначальный Vercel API403 устранён штатной проверкой CLI; последующий GET200 подтвердил exact trainer-app/project ID и aliases. Новый вход владельца сейчас не требуется. Не было deployment, env changes, protection bypass или новых проектов.

## Дальнейший безопасный порядок

1. Получить отдельное согласие на **Test v4→v5**. Открыть Test, сохранить работу; свежий baseline/guard, install-r, сравнить identity/local recovery/server данные, обычные и групповые saves/readback и restart. Рабочий com.coachflow.app не трогать. Проверка Test не закрывает original-package пункт.
2. До original APK закрыть полный M35 API/UI rehearsal и подготовить original production candidate с утверждёнными origin/долговечным отдельным OTA ключом, неизменным Android сертификатом и независимым backup ключей. Текущий production builder fail-closed и такого APK пока не создаёт. Нельзя временно вставить Test key/ref/CA в production profile.
3. Для Samsung original v1→candidate снова требуется отдельное согласие именно на com.coachflow.app. Перед этим нужен план сохранности локальных данных и явный запрет автоматических production writes; штатное приложение может выполнять profile sync/Auth refresh. Установка на working production account не является изолированным серверным тестом. Не создавать там synthetic clients/workouts и не объявлять read-only запуск проверкой сохранения.
4. На время M36/M37 по-прежнему закончить тренировки и остановить старые клиенты: bridge не создаёт задним числом receipts для M35-started workouts. Новый frontend может быть подготовлен заранее, но само переключение и защита требуют отдельного согласованного окна, свежего удерживаемого backup и postflight.
5. Только после этих acceptance отдельно утвердить production migration/deploy/channel release. Production, Vercel и installed working APK в этом этапе не менялись, commit/push не было.

## Изменённые участки

Новые src/lib/serverCompatibility.ts, entitlementAccess.ts, clientAccess.ts; адаптированы entitlements.ts, entitlementState.ts, hooks.ts, workoutService.ts, nativeOta.ts, preferences.tsx, vite-env.d.ts, ClientsScreen.tsx и null-clock guard ProgressionView.tsx. M1–M37 и .env не менялись. Созданы dated regression/install scripts, evidence и локальные hosting drafts. Дизайн/навигация, billing/YooKassa/Timeweb/referrals/PWA update не перерабатывались.

Evidence: supabase/attestation/evidence/m35_transition_20261022/summary.json. Все тестовые credentials оставались в памяти; никаких production rows не копировалось.
