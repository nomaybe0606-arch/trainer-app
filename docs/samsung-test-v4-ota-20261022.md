# CoachFlow Test v4 — полный OTA-цикл, 22 октября 2026

**PASS. На Samsung SM-G781B / Android 13 проверен реальный OTA-цикл отдельного com.coachflow.app.test, без установки APK, очистки данных и выхода из аккаунта.** Рабочий CoachFlow и production не изменялись. Всё выполнялось фоном через существующий USB/локальный Test HTTPS-канал.

| Проверка | Результат |
|---|---|
| Изоляция | Native versionCode 4, Test applicationId/channel/runtime, exact Supabase ref njoazsdgeehxvaieyodw; встроенный ключ совпал с Test signing key |
| Новый React-пакет | Vite build PASS; Test-only environment; production ref в JS/JSON/HTML отсутствует |
| Доставка | HTTPS с проверкой доверенного Test CA; подписанный манифест, SHA256 ZIP и RSA-подпись проверены; ключи не раздаются, HTTP-запись запрещена |
| Загрузка | Настоящий Capawesome Android downloadBundle; до явного применения встроенная версия оставалась активной |
| Неверная подпись | Реальный native download отверг изменённую RSA-подпись, current/next не изменились |
| Несохранённая форма | Настоящая форма нового клиента, введённый текст сохранён; Apply disabled и нажатие не переключает bundle |
| Локальный dirty recovery | Только собственный синтетический recovery временно помечен dirty; Apply заблокирован даже в Settings; исходные пользовательские recovery не редактировались |
| Активная тренировка | Открыта служебная тренировка через UI, подтверждён server start receipt; Apply disabled, тренировка и версия остались на месте |
| Незавершённое сохранение | Настоящий POST clients получил HTTP201; ответ удержан CDP до обработки приложением. После ухода в Settings Apply оставался disabled; продолжение ответа снимало блокировку. Созданный помеченный клиент удалён |
| Применение | Healthy пакет реально запущен, badge167ebc9e, readiness подтверждена; текущий bundle сохранился после deadline30s |
| Сохранение | В настоящей обновлённой Android WebView выполнены compare-and-swap PATCH, независимый GET/readback и возврат исходных значений служебного подхода; повторено после restart |
| Аварийный откат | Правильно подписанный пакет с намеренно сломанным JS реально активировался. За30558ms native watchdog вернул интерактивный встроенный v4/ab03a800, bad bundle попал в blocklist и повторно не предлагался |
| Возврат исправной OTA | Новый подписанный sequence12 применил healthy bundle167ebc9e; readiness и состояние устойчивы после deadline |
| Настоящий перезапуск | Force-stop/relaunch только Test; healthy OTA, текущий аккаунт и точные local recovery сохранены |
| Итоговая очистка | Только собственные помеченные клиент/2 тренировки/6 подходов/1 recovery удалены, файл с fixture IDs удалён; новый аккаунт сохранён |
| Данные после очистки | Fingerprints всех22 public/private Test-таблиц равны исходным; все8 прежних local recovery побайтово равны исходным, preferences сохранены |
| Рабочий APK | com.coachflow.app остался v1, тот же публичный APK SHA256/certificate; его private storage не читался |
| Production/Vercel | Никаких операций изменения, deployment, commit/push, production migrations или production OTA публикации |

## Что сейчас установлено

- CoachFlow Test native4, исходный APK не переустанавливался в этом этапе.
- Current/next OTA: cf-167ebc9e-5ebd-4cab-8592-74cd87b47c0c, badge **CoachFlow Test · 167ebc9e**.
- Изолированный локальный Test-канал sequence12, min/maxVersionCode4, runtime coachflow-cap8-ota1, API trial-v1.
- ZIP SHA256: 0e02a3ffffd0b0c54f9c9a3bca0982fff0dcd5ff6d81dbb32437d8ba5332feed.
- Локальный HTTPS-сервер и только созданные для теста USB reverse/DevTools forward остановлены/сняты после проверки. Для уже установленной версии USB и работающий Test OTA server не нужны.
- Учётная запись владельца остаётся авторизована; пароль не запрашивался. Test Auth session использовалась только в памяти процесса, токены/пароли в evidence не сохранялись.

## Границы подтверждения

Rollback Capawesome возвращает **встроенный совместимый v4**, а не произвольную предыдущую OTA. После отката проверенный healthy OTA возвращён отдельным более высоким подписанным sequence. Встроенный baseline необходимо поддерживать совместимым с сервером при будущем выпуске.

Это подтверждение свежего native4 цикла, а не повторное использование результатов native3. Старый исходный com.coachflow.app v1 → новая production оболочка по-прежнему не проверен на изолированном стенде; рабочий телефон для такого обновления не использовался. Release keystore/преемственность сертификата и production HTTPS origin/key custody остаются блокерами. M36/M37 в production не применялись; несовместимость старого SELECT * и receipt-контракта не обходилась ослаблением RLS.

46 профильных локальных регрессий PASS (29 controller/security +17 React); build, app/node typecheck и lint PASS. Device evidence содержит61 записанную assertion,52 уникальных названия, плюс12 итоговых проверок. Счётчики не заменяют описание фактически проверенных сценариев. 427 backend checks20октября в этом OTA-only этапе полностью не повторялись; ручные четыре сценария владельца15октября тоже заново за него не объявляются пройденными.

В проверяющем сценарии исправлены ожидание React render и quoting селектора. Они остановили проверки без переключения версии/утраты данных; последующие фактические проверки PASS. Application source не менялся. Состояние «Сохранено» отдельно не переопределялось: сохранение подтверждалось API/readback, прежние autosave исправления включены текущей сборкой.

Network assertions относятся к наблюдаемым CDP окнам, не к непрерывной полной записи всего трафика. В дополнение проверены native Test pin, assets без production ref и Test-only SQL/HTTP allowlist.

## Артефакты

- Новый отчёт: docs/samsung-test-v4-ota-20261022.md.
- Итог и подробные обезличенные evidence: supabase/attestation/evidence/android_ota_v4_20261022/summary.json, device-tests.json, controller-tests.json, react-guard-tests.json, native-upgrade-before/with-fixture/healthy/rollback/final.json, restart.json, webview-write-readback.json.
- Healthy web: output/android-ota/v4-20261022/healthy/.
- Healthy ZIP: output/android-ota/channel/bundles/cf-167ebc9e-5ebd-4cab-8592-74cd87b47c0c.zip.
- Подписанный действующий локальный Test manifest: output/android-ota/channel/channels/coachflow-test.json; sequence12 copy: output/android-ota/v4-20261022/activated-12.json.
- Отдельный fault пакет cf-a06e1b6b-fe7f-4d3f-bacf-7fe56f681f41 сохраняется только как отрицательный Test artifact, blocklisted на Samsung. Production не использовать.
- Native4 APK прежний: output/android-ota/CoachFlow-Test-release-preflight-20261015-v4.apk.

## Добавленные файлы проверки

scripts/prepare-test-v4-ota-20261022.mjs, capture-test-v4-ota-20261022.mjs, test-v4-ota-fixture-20261022.mjs, test-v4-ota-device-20261022.mjs, check-native-ota-20261022.mjs, check-native-ota-react-20261022.mjs. Обновлены только status/install docs и этот отчёт; исходники приложения, миграции, .env и нативная конфигурация не менялись.

Артефакты fixtures содержали только собственные синтетические IDs и удалены; evidence содержит хэши/счётчики. Ранее созданные Test signing/TLS ключи не регенерировались и не переносились в production.

## Что дальше

От владельца для завершённой проверки действий не требуется. При желании открыть **CoachFlow Test** и проверить badge167ebc9e, одну обычную и групповую тренировку; использовать тестовые данные. Рабочий CoachFlow не удалять и не переустанавливать.

Production остаётся NO-GO до отдельного безопасного испытания исходного APK, решения преемственности signing key и постоянного production OTA HTTPS/ключей в согласованной инфраструктуре. Перед согласованным окном M36/M37 нужен свежий защищённый backup с удержанием на период отката и координация обновления старых APK/PWA. Новые проекты для этого не создавались.
