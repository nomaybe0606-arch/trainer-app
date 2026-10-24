# CoachFlow — готовность Android, OTA и Pro Trial к production

15 октября 2026. **NO-GO: публикацию и M36/M37 пока не выполнять.** Подготовка локальная; production проверен только чтением. Четыре ручных сценария Samsung `31bf5f4d` приняты по прямому сообщению владельца, не выданы за новый автоматический прогон.

## PASS / FAIL по запросу

FAIL здесь означает, что критерий допуска к публикации ещё не выполнен, в том числе из-за отсутствующего стенда или решения владельца.

| № | Пункт | Результат |
| --- | --- | --- |
| 1 | Старый `com.coachflow.app` → новый APK с сохранением данных | **FAIL / BLOCKED**. SVM выключена, emulator acceleration недоступен. Отдельный headless AVD без ускорения завершился до подключения ADB. Совпадение сертификатов не заменяет тест установки |
| 2 | Текущие исправления, Trial и OTA в Android / production-конфигурация | **FAIL / частично готово**. Новый Test APK v4 собран; production web-кандидат собран. Production APK не создан: нет production HTTPS/key/signing решения |
| 3 | Production OTA | **FAIL / BLOCKED**. Подготовлены отдельная конфигурация, локальный packager, HTTPS-шаблон и 18 проверок изоляции. Реального production endpoint/ключа/проверенной доставки нет |
| 4 | Обновление PWA без потери данных | **PASS в Chromium**. Настоящий reload двух Vite-сборок с реальными Test Auth/PostgREST и сохранением history/recovery/sessionStorage; отдельные 11 React guards. Установленная PWA на iPhone/Android в этом этапе не проверялась |
| 5 | M36/M37, production ledger, beta, RLS/RPC | **PASS в разрешённом объёме**. Read-only production соответствует M1–M35, 0 различий catalog; права beta сохраняются. M36/M37 проверены изолированно, в production не применены |
| 6 | Backup и восстановление | **FAIL / BLOCKED**. API не предоставил доступных backup artifacts, PITR false. Фактического восстановления production-копии не было; backup пригодным не объявляется |
| 7 | Безопасный порядок внедрения | **PASS — план подготовлен**. Есть порядок, зависимости, критерии остановки и восстановления. Само окно/переключение не выполнялись |
| 8 | RuStore | **FAIL / BLOCKED**. Нет release-keystore/решения о сохранении сертификата и его резервировании. Одобрение JS OTA магазином не получено; публичная privacy-информация пока описывает закрытый тест |
| 9 | Финальные локальные проверки | **PASS**. 25 наборов регрессий, typecheck, полный lint, Test Gradle/Vite, production Vite; новые PWA и production isolation проверки |

Evidence: [summary.json](../supabase/attestation/evidence/release_preflight_20261015/summary.json).

## Фактическое состояние production

Проверки SQL выполнялись с `BEGIN READ ONLY` / `ROLLBACK`. Мутационные RPC не вызывались. Веб-сайт и Auth settings проверены только GET, без production-входа и регистрации.

- PostgreSQL 17.6; ledger содержит ровно **35** ожидаемых миграций M1–M35. Pending только `20261010120000_pro_trial_entitlements.sql` и `20261010130000_enforce_pro_trial_access.sql`.
- Columns, constraints, indexes, policies, public function definitions/SECURITY DEFINER/search_path/EXECUTE ACL и triggers совпадают с локальной M35-моделью: **0 различий**. Все public-таблицы с RLS.
- Реальные read-only запросы под `anon` и `authenticated` с посторонним UUID видят 0 клиентов и 0 тренировок.
- Entitlement-таблицы/новый RPC пока отсутствуют, что ожидаемо до M36/M37.
- Beta UUID `2e4e401d-e804-438e-ad89-40d616e3dda4` существует и соответствует email владельца. M36 переносит его в `source=beta`, без Trial. Остальные существующие аккаунты остаются legacy; задним числом Trial не выдаётся.
- Агрегаты на момент чтения: 8 Auth, 27 клиентов, 152 тренировки, 1932 подхода. Более 3 активных клиентов только у beta; у остальных таких аккаунтов 0. Личные записи в evidence не выгружались.
- Storage: 0 buckets / 0 objects на момент чтения. Это не гарантия состояния к будущему окну: проверить повторно.
- Текущий Vercel HTML и 2 JS-актива прочитаны без изменения: есть web release detection, но нет `get_my_entitlement` и `begin_workouts`. Текущий frontend нельзя считать совместимым с M37. `app-version.json` и manifest отвечают 200; service-worker registration в прочитанном JS не обнаружена. Это не проверка Service Worker на каждом ранее установленном устройстве.

Read-only SQL для повторения: `supabase/preflight/20261015120000_pro_trial_release_readonly.sql`. Запуск SQL в этой задаче уже выполнен; повторный preflight нужен непосредственно перед будущим окном.

## Изменение, найденное при финальной проверке PWA

Настоящий `AppUpdateNotice` позволял reload на безопасном на вид экране, когда оставался прямой запрос SDK вне React Query. Это воспроизведено до исправления: два FAIL в `pwa-guard-before.json`.

Добавлен существующий общий `updateSafety`-реестр: прямые pending-запросы, активность тренировки, retained dirty recovery и синхронный lock перед reload. Проверка формы повторяется в момент нажатия. Черновик не очищается ради обновления; новая запись не может начаться после захвата lock. Исправление локальное, на Vercel/телефон/OTA-канал не отправлялось.

Изменённые продуктовые файлы этого этапа: `src/components/AppUpdateNotice.tsx`. Проверка `scripts/check-android-pwa.mjs` теперь разрешает чтение recovery, сохраняя запрет записи/очистки storage. `eslint.config.js` исключает сгенерированные output/native assets/build-файлы: первоначальный полный lint падал на директиве стороннего `native-bridge.js`, а не на исходниках приложения. После корректного исключения generated-кода полный lint PASS, без ослабления правил исходников.

Добавлены release-конфигурация, build/package helpers, read-only SQL, PWA/browser/config checks и отчёты. Все прежние миграции, включая M36/M37, сохранены.

## Артефакты

- **Production web-кандидат, не опубликован:** `C:\Dev\project\output\release-preflight-20261015\production\web`, build `cd8ca011-76b5-40c1-abc3-15f2fa906ba0`. Только production Supabase URL/public browser key. В браузере с production-аккаунтом не запускался.
- **Test APK для изолированного стенда:** `C:\Dev\project\output\android-ota\CoachFlow-Test-release-preflight-20261015-v4.apk`, SHA256 `f758100b85b0a99fbaac0ea2323ab6bc68016bb9e25a780e8f4879bbe11580f7`. `com.coachflow.app.test`, versionCode=4, SDK 24/36, debuggable, тот же существующий debug signer. Это не production/RuStore APK. На Samsung не устанавливался; текущая установленная `31bf5f4d` не заменена. Test OTA sequence=9 совместима с native v3, а не с этим v4.
- **Production APK и подписанного production OTA ZIP нет.** Не подставлялись фиктивные hostname/key и не генерировалась новая постоянная подпись.
- `release/coachflow-production.example.json` — закреплённые production ID/ref/channel/runtime/API, предлагаемый versionCode=4 и незаполненные обязательные host/key/signing поля.
- `scripts/prepare-coachflow-production.mjs` — локальная web-сборка; `--check` перечисляет блокеры; `--apk` отказывает при незаполненной конфигурации/подписи. Проверяет browser key, сертификат старой установки, отдельно собирает release и подписывает через environment credentials. **Ветвь production signing/assemble не выполнена из-за блокеров; end-to-end этой ветви не подтверждён.**
- `scripts/package-coachflow-production-ota.mjs` — локальный staging подписанных metadata/ZIP, не публикация канала. Требует отдельную production RSA пару, явный sequence и совместимую native version. Не изменяет Test channel и не генерирует ключи. **Полная упаковка настоящим production-ключом ещё не проверена.**
- `release/production-ota-hosting.example.conf` — пример HTTPS/CORS/no-store metadata/immutable ZIP/закрытия остальных путей. На сервер не применялся; hostname/TLS paths отсутствуют, `nginx -t` на выбранном хосте не выполнялся.
- `supabase/attestation/evidence/release_preflight_20261015/` — sanitized результаты. Логи сборок/проверок и временный стенд находятся в игнорируемом `output/release-preflight-20261015/`.

- `supabase/cutover/20261015120000_pro_trial_pending_apply.sql` — pending-only M36/M37 + обе ledger строки + schema notification в одной транзакции, с exact-M35/beta/drift/timeout guard. Проверен только изолированно; production запуск запрещён до отдельного согласования. Generator: `scripts/prepare-pro-trial-production-cutover.mjs --check`.

Build/package helpers не загружают файлы в хостинг и не выполняют SQL migration/deploy. Не считать будущий запуск `--apk` разрешением на публикацию.

## Проверки и ограничения

Все **25** наборов в `regressions.json` PASS: app/node typecheck, полный lint, bundle/catalog/RLS/baseline checks, session isolation, Pro personalization, M32, exercise-groups, parallel-workouts, workout-state, usage fixes, gestures, native OTA controller/React, PWA HTTP/React, Samsung autosave/privacy/picker, native PostgreSQL Trial и UI model.

В отдельном PostgreSQL выполнены 37 миграций на синтетической базе, 144 Trial/RLS assertions, 15 настоящих гонок двух соединений и существующие SQL regression suites M32, exercise groups/M33, IDOR и global RLS. Это не production SQL и не проверка восстановления production backup.

Новые отдельные результаты: **11 PWA React guards**, **10 настоящих Chromium release/Auth/history/recovery checks**, **18 production OTA isolation assertions**. Последние используют эфемерный ключ только в памяти и mock native boundary; настоящие production TLS/download/rollback этим не подтверждаются. Старые физические OTA/rollback tests 14 октября остаются историческими, заново не выполнялись.

PWA browser fixtures удалены строго по UUID и run tag. Baseline Test до/после последнего прогона совпал: Auth 2, clients 5, workouts 6, sets 18. Это текущее состояние ручного Test; неизвестные аккаунты/данные не очищались. Пароли/tokens в отчёты не записывались. Headless Chrome использовал отдельный профиль, видимых/свёрнутых окон на ПК не открывали.

Обычный Vite warning о chunk >500kB остаётся. Test Gradle BUILD SUCCESSFUL. Старый рабочий APK SHA256 `5026340b…` и Test baseline v3 SHA256 `f6242caf…` сохранены. Test channel остался sequence=9 / `cf-31bf5f4d…`.

Не проверены: реальная установка старого production package поверх на новом стенде; production signing path; настоящий production OTA host; restore реальной копии; установленная iPhone PWA; полный process-death matrix на разных Android. Подтверждение owner Samsung четырёх сценариев сохранено отдельно как manual acceptance.

## Backup: почему сейчас FAIL

Management API вернул `backups:null`, `physical_backup_data:{}`, `pitr_enabled:false`, при `walg_enabled:true`. Последний флаг не доказывает наличие доступной пригодной копии. Проверенного backup artifact и фактического restore нет. CLI dump только исследован в dry-run, дамп не получен; Docker/pg_dump client здесь отсутствуют. Временный dry-run файл соединения удалён, credentials в evidence не попадали.

До выпуска нужны: выбранный защищённый backup способ, полная согласованная копия БД с Auth/roles/grants/ledger, отдельное хранение вне репозитория, SHA256, измеренный restore на изолированный совместимый Supabase, сравнение данных/истории/ACL и проверка Auth/RLS. Если нужен новый платный проект, PITR или изменение production-настроек — сначала отдельное согласование владельца. Restore на production ради испытания запрещён. Обычный rollback миграции не заменяет backup.

Supabase отдельно указывает, что database backup не включает Storage-файлы; сейчас Storage пуст, но перед окном это следует перепроверить. [Официальная документация backup](https://supabase.com/docs/guides/platform/backups).

## Android signing / RuStore

Старый APK имеет `com.coachflow.app`, versionCode=1, сертификат `b994befd4df16fccf5ca0fd3092a3ed6e703a4409b2c6011bf41fc9f79cfe8ed` / Android Debug. Отдельного release-keystore у владельца нет. Новый произвольный сертификат нельзя считать бесшовным обновлением старой установки.

Минимальный путь для исследования: сохранить исходный signing identity, организовать надёжное закрытое хранение и резервирование ключа, собрать недебажный release с тем же сертификатом и проверить установку. Решение о дальнейшей ротации — отдельно, с проверкой всех поддерживаемых Android. Перенос ключа в защищённый keystore не должен менять сертификат. Автоматического экспорта/смены пароля/создания нового ключа в этой задаче нет.

RuStore описывает необходимость совместимой подписи для обновлений; это подтверждает риск смены ключа, но не означает одобрение нашего Debug-сертификата или OTA-сценария. [Подписи](https://www.rustore.ru/help/developers/publishing-and-verifying-apps/app-publication/apk-signature), [обновление версии](https://www.rustore.ru/help/developers/publishing-and-verifying-apps/app-publication/new-version-app).

Текущие правила RuStore просмотрены. Прямого разрешения именно CoachFlow self-hosted JS OTA не получено: [правила](https://www.rustore.ru/help/developers/publishing-and-verifying-apps/requirement-apps). Не добавлять native executable code/permissions/plugins через OTA и не использовать её для обхода модерации. При необходимости запросить разъяснение владельцу; сообщений магазину от его имени не отправляли. PrivacyPolicyScreen всё ещё говорит о закрытом тесте и обещает добавить реквизиты/контакт перед публичным выпуском — владелец должен предоставить актуальные сведения, затем документ необходимо обновить отдельно.

## Что нужно от владельца

1. Подготовить отдельный Android для стенда либо включить SVM/AMD-V в BIOS и после перезагрузки дать проверить поддерживаемый hypervisor. BIOS/Windows security настройки автоматически не менялись. Samsung с рабочим приложением для legacy-upgrade не использовать.
2. Выбрать отдельный production OTA hostname/HTTPS hosting; вы подтвердили, что сейчас домена нет. Не переносить Test CA/key/localhost в production. После выбора отдельно согласовать настройку/публикацию канала.
3. Согласовать сохранение исходного Android сертификата, защищённый keystore и резервирование; определить владельца APK и OTA ключей. Пароли/приватные ключи в чат не присылать.
4. Выбрать backup/restore стенд и предоставить доступ к безопасной копии/процедуре. До реального restore этот блокер не снимается.
5. Перед публичным RuStore предоставить реквизиты/контакт privacy и закрыть вопрос OTA moderation; определить список реально разданных APK и пользователей.
6. После закрытия блокеров согласовать окно обслуживания и отдельно разрешить production-изменения. Сейчас такое разрешение не запрашивается: кандидат и восстановление ещё не квалифицированы.

Точный порядок и аварийные действия: [android-production-upgrade.md](android-production-upgrade.md).
