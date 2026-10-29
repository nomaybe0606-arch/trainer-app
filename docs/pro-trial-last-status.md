## 29 октября 2026 — разрешён Git checkpoint первого релиза

Владелец разрешил commit/push только проверенной релизной подготовки. Production M35, Vercel остаётся прежним, текущие сессии не затрагиваются. Перед Git проверены фактические tracked/new/staged файлы и main auto-deploy guard. [Короткий сценарий: 10 GO/NO-GO точек](production-switch-checkpoints-20261029.md). Подтверждения старой PWA, recovery-фразы и времени окна ещё не получены; production apply/deployment/Telegram/OTA не разрешены.

## 29 октября 2026 — подготовка первого production-переключения

Подготовка PASS; production M35/Test M41, Vercel пока старый. Проверены 23 целевых maintenance cases, исходные Test данные/настройки восстановлены. Локальный production prebuilt web 6dacdab2-daff-4f0f-a717-3ecdf4a92bb8 собран, Vercel dry-run PASS без deployment. APK v10/USB keys повторно проверены; отдельное хранение recovery-фразы не подтверждено. Старые offline dirty PWA — STOP condition, сервер их не видит. 315 серверных проверок не повторялись. Production/commit/push/OTA/Telegram не менялись. [План и подтверждения](initial-production-final-preparation-20261029.md).

## 28 октября — M41 Test PASS, production не публиковался

M41 заменяет только9явных business40001 наPT409 в6runtimeRPC; остальные body bytes/metadata/ACL/RLS сохранены.315hosted checks(31editor+4reschedule+239Trial+41referrals), local SSI40001/ReactPT409/migration bundles/typecheck/lint/actual backup M35→M41 PASS. Test ledger41/originalAuth1/29data-digests preserved. Production M35 read-only, retained snapshot rows match; APKv10 SHA508817ad…cb7c unchanged, rebuild not required. Publication/OTA/commit/push absent. [Отчёт](hosted-m41-results-20261028.md) · [План](initial-production-rollout-20261028.md). Нужны окно старых PWA+проверенный stop/signup/reopen, fresh cutoverbackup и отдельные production/Git/Telegram разрешения; фраза recovery отдельно не подтверждена. Ниже — история.

# CoachFlow — актуальная остановка

## 25 октября — backup/restore M39 и подготовка Git без публикации

Настоящий Test M39/Auth backup восстановлен локально на PG17;32 проверки rich restore,22 HTTP/JWT/RLS,17 restored M35→M39 и19 bridge/18 adapters/26 release guards PASS. Все временные копии удалены; Test application digests прежние, SQL-доступ истёк. Подготовлен новый pending-only M36–M39 пакет, release/rollback runbook и manifest для Git. Index пуст, commit/push/deployment/production connections отсутствуют. Рабочий APK не устанавливался. [Результаты и действия](release-review-results-20261025.md) · [План выпуска](release-runbook-m39-20261025.md) · [Пакет Git](git-review-plan-20261025.md).

Адрес и независимая копия ключей по-прежнему отложены владельцем. Fresh retained production backup/preflight и actual original-package upgrade остаются обязательны; production NO-GO.


## 25 октября — Samsung, hosted Auth и рефералы

Проверки выполнены в DELETE-ME / com.coachflow.app.test; M38/M39 применены только к Test, ledger39. Настоящие Auth/Trial/referral/concurrent reward, UI групп/хвата/политики, OTA с реальным rollback и сохранностью данных PASS. Найдено и исправлено пояснение отказа сохранения после окна; actual React25 PASS и повтор на Samsung PASS.9 синтетических аккаунтов и служебные примеры удалены, исходные таблицы/8 локальных записей/вход владельца сохранены. Итоговый Testv8/build318dfc6f; установлен поверхv7 без удаления и очистки, исходный вход/8 recovery и DB digests точны. Временные секретные копии удалены, Test-сервер остановлен; телефон можно отключить от USB. [Полный отчёт](referrals-samsung-results-20261025.md).

Production, рабочий APK и Vercel не изменялись; commit/push/deployment отсутствуют. Адрес production OTA/публичных приглашений и независимая копия ключей по-прежнему отложены владельцем. Original production APK upgrade, новая restore-репетиция M38/M39 и публичные ссылки/App Links остаются блокерами; production NO-GO.


## 25 октября — реферальная система реализована локально, без commit/push/deployment

По новому поручению добавлены M38/M39, referral wallet/immutable award identity, server activity/registration hooks, приоритет Trial/paid/bonus/Free и экран приглашений. Старые M1–M37, production/Test Supabase, Vercel, APK/OTA не менялись. [Полный отчёт, результаты и блокеры](referrals-implementation.md); [архитектура](referrals-design.md). Новые файлы и правки оставлены в рабочем дереве для проверки, не включены в предыдущий commit e1ab440. Ранее собранный Testv6 не содержит рефералы.

Локальные PostgreSQL/RLS73, PostgREST/JWT17, actual React33, signup SDK boundary9, monotonic entitlement9, прежний TrialSQL144/M32/M33/IDOR/races15/autosave22/native31+20/PWA/typecheck/lint/build PASS. Внешний Supabase Auth и физические устройства NOT RUN. Public referral origin/App Links, M38/M39 hosted+restore acceptance и прежние production key/OTA/upgrade blockers остаются; NO-GO. Выбор OTA адреса владелец снова отложил; не считать его утверждённым.

## 24 октября — подготовка без телефона

Локально собран Testv6/build2fffe7b5 из integration d7bf67a; same cert, versionCode5→6, Test-only APK assets13 подтверждены. Подписанный Test OTA native6/seq13 только в отдельном staging, активный channel12/native4 не менялся. Актуальный production web744a24ff + signed ZIP/envelope только локально, NOT READY TO PUBLISH. APK/install/phone0. Artifact19, production signing6, local key restore9, release guards26, native31/20, typecheck/lint/build PASS. Durable signing key/backup hashes прежние. Инструменты повторного ACL verify и скрытого build исправлены. [Отчёт и действия без телефона](phone-free-release-preparation-20261024.md).

Вопросы владельцу: выбор OTA URL и путь независимой копии + separate phrase custody. Ответов пока нет; origin/backup/signing flagsfalse, production APK не собран, каналы/production неизменны. Original APK upgrade/физический Testv6 OTA/production HTTPS/свежий retained DB backup остаются NOT RUN; NO-GO.

## 24 октября — PWA/main согласованы с autosave/Trial/OTA в integration-ветке

По поручению владельца создан integration/pro-trial-pwa-20261024 от backup97741df и подготовлено объединение main5d68937. Пять пересечений разрешены с сохранением shared activation lock, persistent recovery и полного server readback, page-lifetime failed/dirty markers, guarded retries, compact Later и same-origin release probe. Полный save ждёт старые запросы только своей тренировки и подтверждает snapshot до finish/navigation. TrialNotice откладывает claim/show при retained save, не самоотменяя собственный protected POST.

PASS: shared18, actual autosave22, privacy19, native controller31/React20, PWA React14, Trial delivery9, main PWA suite, real local M35→M37 API/UI36, actual two-build PWA+real Test Auth12, M32/M33,37 migration bundle,26 release guards, build/typecheck/lint. Synthetic Test cleanup вернул Auth1/profile1/client0/workout0/set0; owner account/Trial не менялись. Dedicated browser sessions/PG data/servers очищены. [Отчёт, гарантии и ограничения](pwa-autosave-integration-20261024.md).

Main/production push/deploy не разрешены этим этапом. Exact integration/backup branches исключены из Vercel auto-deploy. Фактический commit/push verify записывается в output/pwa-integration-20261024/ и Git. Backup97741df и main5d68937 сохраняются. Старый local staging62e57e25/seq1 помечен superseded, не публиковать. Новый APK на Samsung/installed Safari PWA не проверялись. Адрес OTA и independent key backup остаются отложены; original APK upgrade/production HTTPS OTA/свежий retained DB backup — открыты, production NO-GO. Исторические SQL/RLS/entitlement/deletion/.env/native конфигурации не менялись.


## 24 октября — разрешён Git checkpoint без production rollout

Владелец разрешил последовательно сохранить накопленные изменения и выполнить push отдельной ветки. Создан backup/pro-trial-ota-20261024, checkpoint c5b467e. Это не разрешение на main merge, production migration, Vercel deployment, публикацию APK или OTA. В vercel.json точная backup-ветка исключена из Git deployments. output целиком, credentials/private keys/backups/build artifacts исключены из Git. Gitleaks + дополнительные JWT/private-key проверки PASS; узкое SHA256 evidence-исключение проверено4 canary, исторические admin identity ссылки не менялись.

Свежий fetch подтвердил origin/main5d68937. Пробный merge показал5 пересечений App/PWA notice/autosave/version probing/Vercel config; он безопасно отменён, проверенное Samsung состояние восстановлено точно. Оба среза сохраняются отдельно. Согласование двух механизмов PWA/autosave — дополнительный release blocker перед любым объединением, нельзя выбирать ours/theirs без профильных регрессий. Typecheck/lint/Vite build/migration bundle/release guards PASS. Состояние remote push проверять по git status/log и output/git-checkpoint-20261024/; подробнее docs/git-checkpoint-20261024.md.

Адрес OTA и независимый key backup владелец отложил, flags остаютсяfalse; original APK upgrade NOT RUN, production NO-GO. Production/Samsung/Vercel project settings не менялись. Предыдущий one-off запрос обычного выключения уже выдавался; автоматическое повторение выключения в новом Git-этапе не планируется.


## 24 октября — владелец отложил адрес и независимую копию; текущая работа сохранена

Ответы владельца: «Резервную копию сделаю позже» и «Выбрать адрес позже». Никаких новых согласований origin/backup из этих ответов не следует. Config flags остаютсяfalse; новый original APK не собран/не установлен, release NO-GO. Подтверждение проверки APK сохраняется на будущий этап, без повторного запроса того же согласия.

Текущая доступная локальная работа завершена и сохранена; дальнейшая сборка/установка отложены до решений владельца и проверки сохранности/сетевой изоляции. Собственные тестовые серверы/браузер завершены. Выполняется ранее порученное обычное выключение ПК после сохранения результатов, без /f и без принудительного закрытия программ. Это не завершение production-релиза.


## Поручение владельца: выключить ПК после завершения необходимых процессов

Владелец попросил: «После того как закончишь все необходимые процессы, выключи компьютер». Выключение разрешено только после фактического завершения текущей работы, остановки собственных тестовых процессов и сохранения результатов. Пока APK-проверка ожидает OTA-адрес и место для независимой копии ключей, работу не считать завершённой и выключение не запускать. Не использовать принудительное закрытие приложений с возможными несохранёнными данными.


## 24 октября — подтверждение проверки original APK принято, fresh readonly preflight PASS

Владелец: «Подтверждаю проверку апк». Подтверждение следующего этапа проверки рабочего пакета зафиксировано; повторно этот же вопрос не задавать. Samsung authorized SM-G781B: original com.coachflow.app v1/certb994befd…fe8ed/APKSHA5026340b…82ddc7 unchanged; Testv5/APKSHAa3e5cf90…9cd2ed3 unchanged. Original остановлен, Test запущен. Public bundle original использует production ref, coachflowAuthSession присутствует; Trial/OTA в original отсутствуют. Private storage/Auth не читались, original не запускался; install/uninstall/clear/network/production actions0.

Нового qualified original APK ещё нет. Два необходимых ответа владельца остаются: куда сохранить независимую копию ключей/отдельно recovery-фразу; использовать ли proposed trainer-app HTTPS URL. Предыдущее подтверждение проверки не отвечает на эти два вопроса. Config origin/backup/signing flags остаютсяfalse, не поднимать их ради сборки. Перед допустимой установкой нужны fresh protected local-data baseline/backup и проверяемая защита от production writes/profile sync/Auth refresh; Test PWA/полный локальный M35 прогон это не заменяют.

Evidence: supabase/attestation/evidence/m35_api_rehearsal_20261024/original-apk-preflight.json. Production NO-GO. Ниже — результаты подготовки и история.


## 24 октября — M35 API/UI36 PASS, защищённые ключи и signed staging готовы локально

Реальная изолированная репетиция PostgreSQL18.4/PostgREST14.18/React UI + настоящий Test Auth через узкий loopback identity relay: **36 PASS**, включая M35 group save/finish/parallel, live M37 transition, sticky pin/Auth, beta,14дней, natural expiry, Free3, grace3h, concurrent slots/notices, Pro restore. Исходные Test Auth1/profile1/client0/workout0/set0 сохранены; собственный synthetic аккаунт и browser session удалены, локальные серверы остановлены, временные PG каталоги очищены. Это не hosted M35 clone и не original Android update.

Production builder исправлен: explicit boolean M35 bridge, безопасный dated output, fail-closed origin/independent key backup. **26 release guards PASS**. Создан защищённый key-kit: сохранён исходный Android private key/cert в новом password-protected PKCS12, новый отдельный encrypted OTA RSA3072, DPAPI credentials, portable encrypted backup. **9 local restore/signing checks PASS**, исходный debug.keystore unchanged. Независимая копия/хранение фразы ещё не подтверждены.

Build/typecheck/lint PASS. Production web **62e57e25** и подписанный ZIP/envelope seq1 только в output/release-preparation-20261024/production/; HTTPS/активация не проверены, APK production не собран/не установлен. Owner questions pending: путь для независимой копии ключей и proposed trainer-app HTTPS address. Нужны separate original-package Samsung approval/test, HTTPS delivery/OTA acceptance и свежий retained production backup перед окном. Ledger source заново здесь не читался; последняя проверка M35 от20октября.

Production/Samsung/Vercel/опубликованные OTA channels/M1–M37/.env не менялись; commit/push/deploy нет. **Production NO-GO** до закрытия оставшихся acceptance. [Подробный отчёт, артефакты и действия владельца](m35-api-and-release-preparation-20261024.md). Ниже — история.


## 24 октября — Samsung Testv4→v5 PASS, установка завершена

Выполнен ранее разрешённый install-r только com.coachflow.app.test:4→5, same cert, actual APKSHAa3e5cf90…9cd2ed3, без удаления/очистки. Сейчас embedded badge **CoachFlow Test ·84c4a797**. Same Auth,9 контрольных recovery/preferences/22 table hashes сохранены через install; actual v5 UI ordinary history/group2 exercises4 sets/weight53 readback/restore/finish PASS. Настоящий Test-only restart и readiness>30s PASS. Own1 client/2 workouts/7 sets/1 recovery cleaned; final22 Test tables и все исходные8 local records точно совпали с initial. Новый аккаунт сохранён, Trial не перезапускался. Working originalv1 bytes/cert неизменны; private storage не читался.

Ни production/Vercel, ни Test/production OTA channels не менялись, миграций/commit/push/deploy нет. Новый native5 OTA cycle NOT RUN: channelseq12 по-прежнему native4. Originalv1 upgrade и полный M35 real API/UI device rehearsal остаются NOT RUN; production NO-GO по этим acceptance, key custody/independent backups и production OTA origin/delivery. От владельца для завершённой Test установки ничего не требуется. [Отчёт, ограничения, evidence](samsung-transition-v5-install-20261024.md). Разделы ниже — история.


## 22 октября — Test v4→v5 разрешён, требуется разблокировать Samsung

Владелец разрешил установку в ответ на конкретный запрос Testv4→v5 без удаления/очистки. Свежий readonly APK inspection: Testv4, originalv1, прежние hashes/certs; candidatev5 signer совпадает. Экран былDozing; безопасный wake показал Keyguard showing=true. Не обходили блокировку. Baseline не получен, install НЕ выполнен, fixtures не создавались; production/каналы/данные не менялись. Pending: supabase/attestation/evidence/m35_transition_install_20261022/pending.json. От владельца нужно только разблокировать Samsung и оставить CoachFlow Test открытым со всем сохранённым; повторное разрешение на эту же Test-установку не требуется.


## 22 октября — переходный Test v5 кандидат подготовлен, установка НЕ разрешена/НЕ выполнена

По согласию владельца подготовлен opt-in M35→M37 adapter: real Auth verification + positive LIMIT0 permission proof, persistent M37 pin/anti-downgrade/race guard, ordinary M35 roster/archive/start/theme и server-only M37 paths. PostgreSQL19, actual adapters18, hosted Test18, autosave17/privacy19, OTA29+17 PASS; build/typecheck/lint PASS. Hosted synthetic cleanup вернул исходные1 Auth/0 client/0 workout/0 set; новый аккаунт сохранён.

**Кандидат** output/android-ota/CoachFlow-Test-transition-auth-20261022-v5.apk, SHAa3e5cf90…9cd2ed3, same cert, Test-only, build84c4a797. На Samsung по-прежнему рабочийv1 и Testv4/167ebc9e. Никаких install/deploy/channel changes в этом этапе. Нужен отдельный ответ владельца перед Testv4→v5. Original v1 upgrade и полный M35 API/UI device E2E остаются NOT RUN, production NO-GO. Исходный Android cert найден; independent key backups/production OTA keys ещё не подготовлены.

Для existing trainer-app есть только локальный /ota hosting draft; read-only GET200 подтверждён после штатного CLI refresh, новый вход владельца не нужен. Production origin не публиковался/не закреплялся в APK. [План, код, результаты и ограничения](m35-compatible-transition-20261022.md).


## 22 октября — свежий Test v4 OTA цикл PASS

На Samsung native4 реально применён новый подписанный Test пакет **167ebc9e** (seq10), затем намеренно сломанный подписанный JS (seq11). Watchdog за30.558s вернул встроенный v4/ab03a800, сохранил Auth/recovery и blocklisted fault. Healthy167ebc9e возвращён seq12; реальный restart/save-readback PASS. Проверены запреты Apply при настоящей активной тренировке, заполненной форме, dirty recovery и удержанном успешном HTTP201 save response. Все22 Test table fingerprints после собственных fixture cleanup равны исходным; новый аккаунт и все8 прежних local records сохранены побайтово. 46 local OTA regressions, Vite build, typecheck/lint PASS. Рабочий APKv1 code/cert неизменны.

Только локальный изолированный HTTPS Test-канал теперьseq12/native4; production/Vercel не менялись, Test APK не переустанавливался. HTTPS server/только собственные USB forwards остановлены. От владельца для этой проверки ничего не требуется. Production NO-GO: original APK upgrade/signing + production HTTPS origin/key custody; перед окном свежий retained backup. [Результаты и ограничения](samsung-test-v4-ota-20261022.md). Старые разделы ниже исторические.

## 22 октября — Samsung CoachFlow Test v3→v4 PASS

Ранее отдельно разрешённое обновление только com.coachflow.app.test выполнено реальным adb install-r: v3→v4, без удаления/очистки. Подпись совпала, installed APK SHA256=f758100b…11580f7. **23 device/data checks PASS**: тот же новый аккаунт владельца, Trial entitlement unchanged, completed history/plan/6 sets,9 saved local records и preferences сохранены через update и настоящий restart. Реальное сохранение/readback из v4 WebView PASS. После own fixture cleanup все22 Test table fingerprints вернулись к исходным; новый аккаунт и исходные8 local records сохранены. Пароли/токены в evidence не сохранялись. Сейчас Test native4, встроенная React отметка ab03a800; прежняя31bf5f4d была OTA native3.

Рабочий com.coachflow.app осталсяv1 с теми же code bytes/cert, его private storage не читался. Production Supabase/Vercel/OTA/исторические миграции/app source не менялись; commit/push/deploy нет. Test OTA seq9 не менялась и ограничена native3; fresh v4 signed OTA cycle ещё NOT RUN. Исходный working-package v1 upgrade этим Test-переходом не квалифицирован. Production NO-GO по original upgrade/signing/OTA origin+cycle; backup/restore20октября PASS.

[Отчёт и ограничения](samsung-test-native-upgrade-20261022.md). Evidence: supabase/attestation/evidence/android_upgrade_20261022/summary.json. От владельца для завершённого Test upgrade больше ничего не требуется.


## 20 октября — backup/restore и репетиция M36/M37 PASS

Получено отдельное явное разрешение на временный cli_login_postgres/read_only=false. Source подключение только READ ONLY; защищённый pg_dump из единого snapshot фактически восстановлен в существующий DELETE-ME-CoachFlow. 44 data checks/52 FK PASS, current app DDL/ACL/RLS/RPC совпали; provider-owned supabase_admin future-default ACL — явное исключение, runtime прав оно не меняет. M36/M37 на восстановленной Test-копии PASS: beta сохранён, ретро-Trial0, 43 исходные Auth/app таблицы неизменны. После удаления реальных копий сохранён фактический M32 контракт source и заново пройдены **427 интеграционных проверок**, build/typecheck/lint/migration checks PASS.

Все реальные Test-копии, synthetic users и временный archive/key/DPAPI удалены. 29 пользовательских/Auth counters=0. Test M1–M37, signup включён, Confirm email оставлен OFF; нужна новая Test регистрация. Source остаётся M1–M35 без Trial, temporary password expired, active backup connections0; source данные/RLS/app schema не менялись. Vercel/OTA/APK/production migrations/commit/push/deployment не выполнялись. **Release всё ещё NO-GO:** legacy APK upgrade/signing, старый SELECT*403, production OTA readiness; перед окном нужен свежий удерживаемый backup. Предыдущие разделы ниже исторические.

[Результаты, ограничения, evidence и дальнейший порядок](backup-restore-results-20261020.md).

## 20 октября — временный read-only доступ работает, полный backup пока заблокирован

После общего разрешения «Делай всё что необходимо» auto-review отклонил создание cli_login_postgres/read_only=false: потребовал отдельное явное согласие именно на привилегированную временную роль. Команда не выполнена; точный запрос отправлен через async input. Полный backup/restore ещё не начат. Независимая read-only подготовка: **11 metadata checks PASS**, production ledger точно M1–M35, оба PG17.6, Auth column shapes/extension versions совпадают, Storage/Vault/pgsodium encryption отсутствуют. Test ledger отсутствует; managed Storage trigger definitions различаются, их нельзя вслепую заменять. Test не очищен и не изолирован, production rows не копировались. Новые evidence: restore-readiness.json и restore-readiness-checks.json.

Владелец разрешил служебный доступ для чтения и использование существующего DELETE-ME-CoachFlow. Повторная проверка exact refs/name/health PASS: production coachFlow / hcmkxgdavtxeeekvucis и Test DELETE-ME-CoachFlow / njoazsdgeehxvaieyodw существуют и ACTIVE_HEALTHY. **Создание новых проектов запрещено владельцем; прежнее предложение coachflow-ota отменено.** Для backup/restore используется существующий Delete, третий Supabase-проект не нужен.

Реальное TLS PostgreSQL подключение PASS, source PG17.6; временная read-only роль не имеет Auth/ledger USAGE, поэтому full backup/restore/M36/M37 не выполнены и Test не очищен. PG17.6 portable clients подготовлены, без Docker/BIOS/служб. Запрошено отдельное разрешение на более привилегированный пятиминутный cli_login_postgres только для read-only backup; он не создан. Vercel device login подтверждён. Внутри trainer-app проверены Production и существующие Preview release/pwa-save-safety; это не доказательство подключения Preview к Test. URL Supabase настроен общей sensitive-переменной для production/preview, значение API не раскрывает; Preview требует входа Vercel. Блокировки доступа не отключались. Никакие проекты/каналы/deployments не создавались. Production DML/schema/RLS/migrations и рабочий сайт/APK/OTA не менялись; только ранее разрешённая временная read-only login-role. NO-GO сохраняется.

[Результаты и действия владельца](backup-restore-ota-progress-20261020.md). Evidence: supabase/attestation/evidence/backup_restore_20261020/.


## 16 октября — разрешён restore в существующий Test, доступ пока заблокирован

Владелец разрешил удалить Test-данные и использовать строго njoazsdgeehxvaieyodw для production read-only backup/restore, M36/M37 rehearsal и очистки реальных копий после проверки. Третий проект больше не нужен. Exact refs/name/health PASS; synthetic Windows DPAPI/ACL PASS. Production dump и очистка Test НЕ начаты: нет известного существующего DB-пароля source и PG dump/restore tools. Passwordless CLI login-role на production не вызывался, потому что он может изменять роль/пароль. Нужен существующий DB-доступ безопасным локальным способом, без сброса production password. NO-GO сохраняется.

[Результаты, безопасный ввод паролей и дальнейший порядок](backup-restore-results-20261016.md). Evidence: supabase/attestation/evidence/backup_restore_20261016/preflight.json. Production/Test/OTA/Vercel/APK не менялись; commit/push/deployment нет.


## 15 октября — Samsung и backup, уточнение двух блокеров

**NO-GO сохраняется.** Samsung разрешён для проверки только с отдельным согласием перед установкой/удалением. Read-only установлено: исходный com.coachflow.app v1 → production; отдельный Test v3 → Test. Подписи совпадают. Test v4 проверен статически; отдельное согласие на установку получено. Установка ещё не выполнена: Test в фоне, WebView baseline не отвечает; владельцу отправлена просьба оставить Test открытым со всем сохранённым. Test v3 → v4 не заменяет проверку оригинального v1. Профиль Android не гарантирует независимую версию APK. BIOS/эмулятор по последнему указанию владельца не готовить.

Backup inventory PASS, но backup/restore NOT RUN. Provider API не вернул доступной копии; PG17 local Supabase config и 14 config checks подготовлены. Docker отсутствует; фактический restore-стенд/его изоляция и восстановление не проверены. Production dump не создавался. Владелец выбрал новый пустой cloud Supabase; [инструкция создания и план](supabase-restore-new-project-20261015.md) подготовлены. Ref ещё не получен; production-копия до отдельного согласия запрещена. Существующий DELETE-ME-CoachFlow не перезаписывать.

[Результаты, безопасный Samsung-сценарий и действия владельца](android-backup-blockers-20261015.md). Evidence: supabase/attestation/evidence/android_backup_blockers_20261015/. Production/телефонные данные/каналы не изменены, установки/удаления/commit/push/deploy не было.


## Финальная подготовка production — 15 октября

**NO-GO, публикации не было.** Владелец подтвердил 4 ручных PASS Samsung 31bf5f4d. Read-only production: exact M1–M35, 0 catalog differences, beta UUID/email совпадают, public RLS включена; M36/M37 pending. Backup API не предоставил копий, PITR off — restore не подтверждён. Legacy APK upgrade заблокирован отсутствием рабочего emulator/hypervisor. Домен OTA не выбран, release-keystore нет.

Исправлен воспроизведённый пробел PWA reload при прямых pending SDK запросах. 25 regression suites, 11 PWA guards, 10 actual browser/Auth/history handover и 18 production isolation assertions PASS. Собраны неопубликованные production web и отдельный Test APK v4. **Ни один из них на Samsung/в каналы не отправлен:** там остаётся принятая 31bf5f4d, Test channel sequence=9. Подготовлен и изолированно проверен pending-only transactional M36/M37 cutover wrapper; в production не исполнялся.

[Отчёт, артефакты, блокеры и действия владельца](production-release-readiness-20261015.md) · [точный порядок и аварийные действия](android-production-upgrade.md). Evidence: supabase/attestation/evidence/release_preflight_20261015/. Production SQL только READ ONLY; Vercel/OTA/пользовательские данные/секреты/рабочая установка не менялись, commit/push/deploy не было.

## 15 октября — исправления после ручной проверки Samsung

**Три участка исправлены; Test OTA sequence=9 реально применена на Samsung.** Отметка сверху: **CoachFlow Test · 31bf5f4d**. APK v3 не переустанавливался. Исправлены ложные статусы автосохранения при переключении/завершении участников, перекрытие списка хвата/ног и потеря формы при просмотре политики. Теперь статус сохранения требует полного свежего серверного подтверждения; policy сохраняет origin только в памяти.

**102 целевые проверки PASS**: 17 autosave React, 19 policy/auth React, 33 headless layout/hit, 12 real Test Supabase, 9 Test HTTPS, 12 real Samsung OTA/Back. Typecheck, build и профильные регрессии PASS. В текущем device-прогоне проверены actual native download/apply, сохранность сессии и всех 6 recovery-записей, policy и настоящий Android Back. Ручной повтор групп/регистрации после исправлений остаётся владельцу; не выходили из его аккаунта и не меняли его тренировки ради теста.

Synthetic fixture удалён; существующие ручные Test-данные сохранены (Auth 1, clients 5, workouts 4, sets 9 до/после hosted-проверок). Исторические сведения ниже о нулевых счётчиках и старом bundle относятся к 14 октября. Production, секреты, миграции и рабочий APK не менялись; commit/push/deployment нет. Production-блокеры предыдущего этапа сохраняются.

[Причины, файлы, результаты и шаги проверки Samsung](samsung-manual-fixes-20261015.md). Evidence: supabase/attestation/evidence/samsung_fixes_20261015/summary.json.


## Android Pro Trial + OTA: физический телефон проверен

14 октября 2026. **Основной Test Android цикл PASS; production пока не публиковать.**

На Samsung S20 FE установлен отдельный com.coachflow.app.test / CoachFlow Test. Проверены реальная UI-регистрация, серверный Trial14, Test APK v2 → v3, подписанное HTTPS OTA, native readiness и rollback после реально сломанного JS, invalid RSA rejection, защита active workout/dirty form/pending save, серверный Trial → Free с первыми тремя, grace-финиш групповой тренировки, local recovery после истечения 3h, восстановление Pro/Olive. **37 native device checks PASS**, плюс 69 controller/React/hosted SDK/TLS checks. Native adapter в device tests настоящий; старые 427 backend checks полностью заново сейчас не запускались.

Найден и исправлен finish/unmount race: успешная запись теперь синхронно сохраняет подтверждённую revision recovery перед навигацией. Реальные несохранённые изменения остаются dirty и блокируют OTA. Исправление есть в Test v3 и текущей healthy OTA. TypeScript/ESLint/workout-state/parallel/session regressions PASS.

APK: output/android-ota/CoachFlow-Test-baseline-v3.apk. SHA256 f6242cafcedd7277a33cd2ad4fb98080e79ea081ee85b12e24cf5eacdd2cdaa5. На телефоне healthy OTA d5cd3ed7…, sequence=8, failed bundle blocklisted. Test оставлен на экране входа для ручной проверки. Автоматический аккаунт штатно вышел и удалён вместе с данными, все 26 Auth/user-data счётчиков тестовой базы =0. Локальный fixture password/JSON удалён; Test HTTPS server остановлен, test reverse/DevTools forwards сняты. USB можно отключить; для обычной работы Test он не нужен.

Confirm email OFF проверен реальной регистрацией. После ручных регистраций можно вернуть ON только в DELETE-ME-CoachFlow; production не менять. Повторный вход не продлевает Trial.

Рабочий com.coachflow.app не заменялся и его storage не читался/не менялся. Только APK read-only проверен: установлен versionCode=1, файл и certificate совпадают с локальным старым debug APK. Это подтверждает signer совместимость, но **полный старый production APK → новая оболочка со storage не проверен**: владелец запретил заменять рабочее приложение. Нужен изолированный стенд/эмулятор либо другой Android для этого отдельного сценария. На ПК SVM/hypervisor по-прежнему не подготовлены.

Production APK ещё не собран: для безопасного выпуска остаются isolated legacy-upgrade rehearsal, production OTA HTTPS origin/долговечный signing key и release pipeline. Два физических устройства/полный process-death matrix не проверены; одновременная отдельная SDK session проверена. Нельзя применять M37 без обновления старых APK/PWA.

Production Supabase/Vercel, .env, M1–M35, хэши M36/M37 и рабочие данные сохранены. В этом этапе миграций, commit/push/deployment не было.

[Результаты](android-pro-trial-ota-results.md) · [Ручной Test / установка](android-pro-trial-ota-install.md) · [Production-переход](android-production-upgrade.md). Evidence: supabase/attestation/evidence/android_ota_20261014/summary.json.

## Предыдущий этап: legacy-совместимость


Обновлено 14 октября 2026, 10:47 UTC после отдельного исследования legacy-совместимости.

**Production NO-GO. Прозрачная полноценная совместимость старого APK без его обновления не обеспечивается при текущих требованиях.** Не добавлять read-only маску и не объявлять HTTP 200 решением всей задачи.

В локальном debug APK проверено: встроенный JS, отсутствие server.url, нет get_my_entitlement/list_my_clients/begin_workouts; Pro определяется beta UUID. Запрос clients.select('*') получает 403 из-за закрытой колонки color_label. Дополнительно реальные старые функции не распознают Trial/восстановленный Pro, не создают receipt при открытии тренировки и могут успешно завершить Promise сохранения при HTTP 204/нуле изменённых строк. Прямое старое архивирование и DELETE также несовместимы с новой защитой.

Новые фактические проверки только в DELETE-ME-CoachFlow / njoazsdgeehxvaieyodw: **42 diagnostic PASS + 6 view-probe PASS; legacy compatibility BLOCKED.** Новый контракт выполняет реальные сохранения, фиксирует первые три, закрывает приватные данные, завершает две parallel/group тренировки с receipt после реального expiry, распознаёт zero-row failure и восстанавливает сохранённые данные при Pro. Моделирование основано на закреплённом старом исходнике и статической проверке локального APK; device/browser E2E не выполнен, все выпущенные варианты APK неизвестны.

security_invoker-view не устраняет 42501. Owner-backed маскирующее view может читать данные, но CASE color_label нельзя автоматически записывать; отдельные INSTEAD OF операции не исправят локальные права, receipts и UI старой сборки. Все view-эксперименты выполнены временно в ROLLBACK; постоянного compatibility слоя и M38 нет.

Очистка PASS: 26 пользовательских/Auth счётчиков = 0; системные каталоги сохранены. Public-схема соответствует M1–M37, 0 различий. M1–M35, хэши M36/M37 и APK не изменены. Raw color SELECT, прямой DELETE и entitlement UPDATE по-прежнему закрыты; RLS включена. Production, .env, Android/PWA-update, commit/push/deployment не затрагивались.

Предыдущий этап: 427 PASS — 19 публичная регистрация/Trial, 239 HTTP, 155 hosted SQL, 14 React/JSDOM; эти наборы полностью повторно сейчас не запускались. Confirm email после предыдущих тестов можно вернуть ON только в тестовом проекте; в текущем запуске настройка не менялась.

Рекомендуется отдельно согласованное окно обслуживания с сохранением текущей работы и фактическим обновлением APK/PWA. Текущая новая сборка требует новых RPC и не подходит для слепой публикации перед M36/M37. Для перехода без окна нужна отдельная промежуточная сборка с проверенным двойным контрактом; она не реализована. Нельзя просто обновить сайт и считать встроенный APK обновлённым.

Перед публикацией: определить реально выпущенные APK/подпись/versionCode; проверить обновление поверх установленного приложения и PWA без удаления storage/черновиков; пройти полный UI/grace/recovery/two-device E2E и email confirmation flow; затем отдельно разрешить production preflight, backup/PITR, согласованный apply только pending миграций и публикацию. Если старые APK нельзя обновлять, M37 не включать.

Подробный анализ, сравнение вариантов и порядок внедрения: [pro-trial-old-build-compatibility.md](pro-trial-old-build-compatibility.md). Предыдущий отчёт Trial: [pro-trial-hosted-results.md](pro-trial-hosted-results.md). Evidence нового этапа: supabase/attestation/evidence/pro_trial_compatibility_20261014/summary.json.
