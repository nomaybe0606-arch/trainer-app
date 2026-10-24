# CoachFlow — подготовка без телефона, 24 октября 2026

Доступная локальная подготовка выполнена. Исходный код приложения: integration commit d7bf67a (main/PWA согласован с Samsung autosave/Trial/OTA). Изменения этого этапа касаются сборочных инструментов, проверок и отчётов. Production остаётся NO-GO. Ни телефон, ни production Supabase/Vercel/OTA, ни активный тестовый канал не изменялись.

## Подготовлено и проверено

- CoachFlow Test v6: output/android-ota/CoachFlow-Test-integration-20261024-v6.apk, build 2fffe7b5-5fac-46ee-967d-efe2c2c5f91a, SHA256 b985d3f7441025269f3c22b5a1c0ff598fb8386ed324b29aeed06d87af64d997. Только com.coachflow.app.test и Supabase njoazsdgeehxvaieyodw. Debug APK предназначен для испытания, не для RuStore. Проверены фактические подписи v5/v6 и одинаковый сертификат, versionCode 5→6, app label, native runtime/ключи/канал/30s ready watchdog. Все 13 web-ресурсов совпали с APK побайтово. Это статическая проверка предпосылок обновления, а не доказательство установки или сохранности private storage на устройстве.
- Отдельный подписанный Test OTA staging: output/phone-free-preparation-20261024/test-ota-staging, build e788a3f9-e6bb-4351-a0a8-d253ae1e9706, nativeVersion 6, proposed sequence 13. Он не активирован и не заменяет существующий channel sequence12/native4. Проверены реальные RSA ZIP/metadata подписи, SHA256, ZIP root, актуальный runtime verifier, отказ native5, cross-environment и tampering. Test ZIP не является production ZIP. Sequence нужно заново сверить перед любой активацией, не назначать его вслепую.
- Production web-кандидат: output/phone-free-preparation-20261024/production/web, build 744a24ff-1547-4df2-9477-b2e51f36b844. Явно включён M35 bridge. Соответствующий ZIP и подписанный envelope1 находятся в соседнем ota-staging. Это локальный staging с предложенным, ещё не выбранным URL; есть NOT-READY-TO-PUBLISH.txt. Нельзя публиковать этот пакет или считать sequence1 занятым production-каналом. После выбора origin/nativeVersion проверить или пересобрать все связанные артефакты.
- Уже существующий зашифрованный key-kit заново восстановлен во временную закрытую папку: 9 PASS, включая неправильную фразу/подмену, настоящую подпись восстановленным Android ключом и OTA RSA3072. Android certificate, OTA public fingerprint и байты зашифрованного backup совпали с предыдущим proof. Временные восстановленные файлы удалены. Независимая копия этим не подтверждается.
- 19 artifact checks, 6 production signing/verifier checks, 26 release guards, 31 controller и 20 React native checks PASS. Нативный плагин в controller/React замокан. Typecheck app/node, lint и Vite/Gradle builds PASS. Существующие предупреждения о размере JS chunk, flatDir/SDK XML не являются ошибками сборки.

Группы проверок пересекаются; их нельзя суммировать как независимые device E2E. Полные Trial/M35→M37/API/PWA прогоны из интеграционного этапа повторно не выполнялись, исходный код приложения не менялся. [Их гарантии и ограничения](pwa-autosave-integration-20261024.md).

## Исправления инструментов

- build-android-ota-test.mjs: дочерние Node/Java/Gradle процессы запускаются с windowsHide, чтобы не открывать окна.
- prepare-production-key-kit-20261024.mjs: повторная проверка уже защищённой папки проверяет точные ACL current user+SYSTEM вместо повторного создания. Исходная команда остановилась на доступе до чтения ключей; последующий реальный restore/signing proof PASS. Ослабления прав/ротации ключей нет.
- check-phone-free-artifacts-20261024.mjs: воспроизводит подписи APK, сверку всех архивных ресурсов и подготовку неактивного Test staging. Две ранние ошибки стенда (Unicode pipe и пропущенный SVG при сравнении) исправлены; они не объявляются ошибками приложения. Передача архивных данных между PowerShell и Node теперь ASCII/base64, byte hashes учитывают бинарные файлы.

Evidence: supabase/attestation/evidence/phone_free_preparation_20261024/summary.json и соседние отчёты. Локальная диагностика/артефакты только в игнорируемом output. Секреты и recovery-фраза не включаются в Git или отчёт.

## Что ещё нужно от владельца, без телефона

1. Выбрать стабильный OTA URL. Уже предложен https://trainer-app-umber.vercel.app/ota/channels/coachflow-production.json в существующем trainer-app. Выбор адреса не означает разрешение на публикацию, изменение Vercel или новый проект. Сейчас otaOriginApproved=false.
2. Указать путь к флешке/внешнему диску или своему защищённому облаку. Копировать только output/release-preparation-20261024/private/keys/CoachFlow-release-keys.cfbackup. Recovery-фразу из RECOVERY-PHRASE.txt сохранить отдельно, например в менеджере паролей; не отправлять её в чат. Проверять восстановление именно из внешней копии и отдельно подтвердить хранение фразы. Для облака требуется подтверждение завершённой синхронизации. Копия в другой папке того же диска не подтверждает независимость.
3. Сохранить исходный Android certificate для обновления существующих установок; отдельный произвольный release key их не обновит. Ключ уже перенесён в защищённый PKCS12, но сертификат остаётся историческим AndroidDebugKey. Не выдавать это за новый сертификат или подтверждённое принятие RuStore. signingStrategyApproved/independentKeyBackupVerified остаются false до подтверждения custody/backup.

До этих ответов production APK намеренно не собирается в обход блокировок. Пароли/содержимое ключей в чат не нужны. Подробная локальная инструкция: output/release-preparation-20261024/KEY-BACKUP-README.txt.

## Позже: телефон и выпуск

Для Samsung сначала свежая baseline/backup авторизации и локальных черновиков. Test v6 может обновить только com.coachflow.app.test; без uninstall/clear data и после действующего разрешения на конкретную установку. Фактические install-r/auth/storage/save/finish/OTA/rollback ещё NOT RUN. Разрешение на прежние Testv3→v4/v4→v5 установки не считать согласием на v6.

Исходный com.coachflow.app v1 не трогать этим Test APK. Его отдельная bridge-сборка, квалификация сертификата/versionCode, защищённая проверка обновления без production writes и новая приёмка остаются обязательны. Старый APK SELECT* после M37 получает403; новый frontend нельзя откатывать к нему.

Перед реальным production окном дополнительно нужны свежий удерживаемый DB backup/restore readiness, read-only ledger/RLS/RPC preflight, реальная проверка production HTTPS OTA/routes/CORS/cache и safe activation/rollback, остановка старых клиентов и отдельное подтверждение конкретных миграций/артефактов/deployment. Текущая подготовка не применяет M36/M37 и не разрешает выпуск.
