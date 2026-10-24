# CoachFlow — реальный локальный переход M35→M37 и подготовка релиза, 24 октября 2026

Локальная API/UI репетиция завершена PASS. Подготовлены защищённые ключи и подписанный OTA пакет только для локального просмотра. Production-релиз по-прежнему NO-GO до согласования адреса, независимой копии ключей и отдельной проверки исходного APK.

| Проверка | Результат |
|---|---|
| M35→M37 через настоящий PostgREST, PostgreSQL и React UI | 36 PASS |
| Production OTA: подписи, границы окружений, native/API, fail-closed сборщик | 26 PASS |
| Восстановление локального key-kit и реальное подписание контрольного JAR | 9 PASS; независимая копия ещё NOT RUN |
| Typecheck app/node, lint | PASS |
| Vite production web build | PASS; существующее предупреждение о main chunk ≈805 kB |
| Самостоятельные подписи staging ZIP/manifest и SHA256 | PASS; публикации/HTTPS проверки нет |
| Установка исходного com.coachflow.app v1→production APK | NOT RUN; отдельное согласие перед установкой |
| Production OTA доставка/активация/rollback | NOT RUN |

36 проверок относятся к одному расширенному прогону. Ранее сохранённый initial-transition-16-pass.json входит в эти сценарии, его не суммировать с 36. Предыдущие 427 hosted проверок и Samsung Testv4→v5 — отдельные исторические доказательства, заново здесь не запускались.

## Что именно проверено

Стенд: PostgreSQL18.4 и официальный portable PostgREST14.18 на 127.0.0.1; новый отдельный headless Chrome, без существующих вкладок или окон. Архив PostgREST проверен по SHA256 из официальных GitHub release assets: f24ca175b34d1ec0f3fc6d4c778f279f70577f6b3784b19aaa321e22bc3959b9. Службы Windows не устанавливались.

Применены неизменённые M1–M35 и шесть фактических функций M32 из очищенного Test. Их нормализованные определения совпали с attestation реального production-контракта от20октября; личные production-данные не переносились. Затем на этой же временной базе применены M36/M37. Исторические SQL файлы не редактировались.

Авторизация: настоящий Supabase Test Auth, вход специально созданного помеченного аккаунта. Узкий loopback relay проверяет его через Test /auth/v1/user и выдаёт только для него временный локальный JWT. Облачный JWT signing secret не копировался. Все REST/RPC ответы поступают от настоящего PostgREST/PostgreSQL; ответы не подменяются. PostgREST работает через NOINHERIT/NOSUPERUSER/NOBYPASSRLS authenticator с ролью authenticated. Auth provider scaffolding локальный; это не отдельный hosted Supabase M35 и не Android original-package E2E. Beta и дополнительные temporal fixtures — исключительно локальные синтетические личности. Production PostgreSQL ранее был17.6: новая локальная проверка18.4 не заменяет hosted17 проверки.

Фактический React UI на M35 открыл клиентский профиль и группу из двух упражнений/четырёх подходов, сохранил вес67 с отдельным SQL readback и подтверждением «Сохранено», завершил тренировку. Две параллельные тренировки сохранили уникальные ID/значения восьми подходов; завершение A не повредило B. После перехода эта же frontend-сессия получила Free без ретро-Trial, закрепила trial-v1, прочитала клиентов RPC и создала/начала/сохранила/завершила новую тренировку через M37. Reload сохранил Auth и pin.

HTTP проверки дополнительно подтвердили permanent beta-Pro, новый14-дневный Trial по Auth-row trigger, естественное истечение по серверным часам, точные первые три клиента и замок четвёртого. Проверены все Pro-привилегии, один notice при конкурентных запросах, две отдельные start receipts, сохранение/завершение только разрешённой тренировки в grace, запрет нового locked workout, истёкшие3часа, конкурентное занятие свободного слота, отсутствие разблокировки четвёртого после архивации, межаккаунтный RLS и восстановление данных при Pro.

clients.select('*') после M37 действительно получает403/42501 даже для beta. Защита color_label не ослаблена. Старая неизменённая сборка с SELECT* остаётся несовместимой; переход обеспечивает предварительно установленная новая bridge-сборка. Сам bridge не добавляет серверных Free/Pro прав в старую M35.

Временный Test Auth аккаунт удалён. До/после: Auth1/profile1/client0/workout0/set0. Аккаунт владельца не изменялся. Браузерная сессия удалена, собственные процессы остановлены, семь остановленных синтетических PG каталогов предыдущих попыток удалены после проверки путей/версии/отсутствия postmaster.pid. Production запросов от браузера0, production metadata в этом этапе не обновлялись. Последнее подтверждение production ledgerM35 —20октября.

Ранние прогоны исправляли стенд: PATH для libpq, watcher Chrome cookies, уникальные group IDs на workout, обновление React кэша после API fixture и return=representation. Приложение/RLS ради прохождения этих попыток не менялись. После watcher crash отдельно удалён один оставшийся точно помеченный synthetic Auth user. Ошибочные попытки сохранены отдельно и не объявляются PASS.

## Изменения подготовки сборки

Production builder теперь явно устанавливает VITE_ENABLE_M35_BRIDGE из boolean enableM35Bridge, а не наследует случайное окружение. Пример и proposed config включают этот переходный режим. Builder и packager принимают --out-dir только внутри project/output, чтобы не перезаписывать старые артефакты. APK builder отдельно требует выбранный OTA origin и независимую копию ключей; его реальный отказ проверен, Test native assets не перезаписываются.

Новые scripts/check-m35-api-rehearsal-20261024.mjs и m35-http-rights-rehearsal-20261024.mjs воспроизводят API/UI проверку. scripts/check-production-release-gates-20261024.mjs проверяет release guards. scripts/prepare-production-key-kit-20261024.mjs готовит и проверяет защищённые ключи. M1–M37, .env, приложение, действующие APK, корневой vercel.json и опубликованные каналы в этом этапе не менялись.

## Ключи и артефакты

Существующий Android private key скопирован keytool-import в защищённый PKCS12 с новым случайным паролем и alias coachflow. Сертификат остался прежним: b994befd4df16fccf5ca0fd3092a3ed6e703a4409b2c6011bf41fc9f79cfe8ed. Исходный debug.keystore побайтово не менялся. Это сохранение сертификата AndroidDebugKey, а не создание нового release-сертификата. Будущий APK должен быть release/non-debuggable; фактическое принятие RuStore ещё не проверено. Смена сертификата без отдельного плана запрещена из-за обновления поверх старого приложения.

Создан отдельный production OTA RSA3072, отличающийся от Test. Private PEM зашифрован, локальные пароли защищены Windows DPAPI CurrentUser; private-каталог доступен только текущему Windows пользователю и SYSTEM. output директории добавлены в gitignore до создания секретов. В public/web/private keys и паролей нет. Отдельный переносимый AES256-GCM backup защищён случайной recovery-фразой и восстановлен локально: неправильная фраза/подмена отвергаются, OTA подпись проверяется, восстановленный Android private key реально подписал JAR, сертификат совпал. Временные восстановленные файлы удалены.

Локальный restore proof не означает наличие независимого backup. Recovery-фразу нужно сохранить отдельно, например в менеджере паролей; её нельзя отправлять в чат. Не копировать целиком private в Vercel, git или public.

- Инструкция владельцу: C:/Dev/project/output/release-preparation-20261024/KEY-BACKUP-README.txt.
- Зашифрованный переносимый backup: output/release-preparation-20261024/private/keys/CoachFlow-release-keys.cfbackup.
- Открытый OTA ключ: release/ota-existing-trainer-app/coachflow-production-ota-public.pem.
- Production web build: output/release-preparation-20261024/production/web, build62e57e25-41d9-4b0d-8175-4fc8aa9c1200.
- Подписанный ZIP: output/release-preparation-20261024/production/ota-staging/cf-62e57e25-41d9-4b0d-8175-4fc8aa9c1200.zip.
- Подписанный manifest: та же папка/envelope-1.json; release-1.json — читаемые метаданные. Sequence1 пока только локальный staging, не опубликованный номер канала.
- Future native bounds: production/com.coachflow.app/versionCode4, runtime coachflow-cap8-ota1, API trial-v1. APK4 ещё не собран и на устройство не устанавливался.

Proposed URL: https://trainer-app-umber.vercel.app/ota/channels/coachflow-production.json. Это существующий trainer-app, новый проект/домен не создаётся. Адрес ещё ожидает выбора владельца. ZIP/manifest проверены локально; реальная HTTPS доставка, cache/CORS/MIME/404 и защита Vercel Preview ещё NOT RUN. Production/Test каналы, ключи и пакеты не смешиваются.

## Что требуется от владельца

1. Указать путь к флешке/внешнему диску или своему защищённому облаку для отдельного зашифрованного backup файла. Только путь, без паролей. После копирования повторить восстановление именно с этой копии; наличие локальной копии на том же диске не закрывает независимость. Для облака отдельно подтвердить завершённую синхронизацию.
2. Сохранить recovery-фразу из защищённого локального файла отдельно, например в менеджере паролей. Не прикладывать её к backup и не отправлять в чат.
3. Подтвердить proposed OTA URL либо выбрать другой стабильный HTTPS origin до сборки APK.
4. После закрытия этих условий подготовить production APK. Перед установкой именно com.coachflow.app на Samsung необходимо отдельное подтверждение и fresh backup/baseline. Сейчас такой установки не было.

signingStrategyApproved, independentKeyBackupVerified и otaOriginApproved остаются false. Signing passwords уже доступны локально через DPAPI, просить их в чат не требуется. Эти флаги не поднимать ради прохождения сборки.

## Безопасный порядок дальнейшего внедрения

1. Проверить независимую копию ключей/фразы, выбрать адрес. Подготовить original production bridge APK с тем же сертификатом/applicationId и versionCode>1. Проверить release/non-debuggable и содержимое пакета. Ничего не публиковать автоматически.
2. По отдельному согласованию проверить originalv1→candidate на Samsung без удаления/очистки, с baseline Auth/local drafts и запретом неподтверждённых production writes. Testv4→v5 не заменяет эту проверку. Запуск существующего приложения может сам синхронизировать профиль/refresh Auth; план изоляции нужно завершить до установки.
3. Проверить HTTPS маршруты на отдельно согласованном изолированном Preview существующего trainer-app. Preview сейчас нельзя считать Test: Supabase env ранее были общими sensitive значениями. Production Vercel не менять в рамках этой проверки. Native5/production OTA полный цикл и rollback считать NOT RUN до фактического испытания.
4. До M36/M37 обновить все используемые старые APK на bridge, а PWA — безопасным обновлением после сохранения работы. Старый SELECT* невозможно сохранить с текущей column ACL без смены его контракта. Не выполнять миграции, пока известные старые сборки или M35-started тренировки продолжают работать; receipts задним числом не выдаются.
5. Перед отдельно утверждённым окном снять свежий защищённый удерживаемый backup и проверить состояние ledger/RLS/RPC read-only. Restore proof20октября PASS, но тот временный archive был удалён по требованиям владельца; актуального удерживаемого production backup сейчас нет.
6. Согласовать остановку работы/регистраций. Применить проверенный M36/M37 bundle атомарно с правильным ledger, сохранением beta и без retro-Trial; перезагрузить schema cache. Не менять M32/M33 и исторические SQL. Здесь миграции в production не выполнялись.
7. Postflight: Beta/Free/RPC/RLS/границы прав и данные; только отдельно согласованные production операции. При ошибках остановить rollout. Новый frontend/OTA должен сохранять trial-v1; не откатывать frontend на старый SELECT* и не откатывать схему M35 под уже закреплённым pin. Предпочесть исправление вперёд, а restore — отдельное согласованное окно с оценкой записей после snapshot.
8. Только после acceptance отдельно разрешить production APK/Vercel/OTA публикацию. ZIP публиковать первым и сверять скачиванием, signed manifest с новым sequence — последним. До этого staging не является рабочим production каналом.

Официальные основания: [PostgREST14.18 assets](https://github.com/PostgREST/postgrest/releases/expanded_assets/v14.18), [Capawesome self-host/signature/rollback API](https://github.com/capawesome-team/capacitor-plugins/blob/main/packages/live-update/README.md), [RuStore о сохранении подписи](https://www.rustore.ru/help/developers/publishing-and-verifying-apps/app-publication/apk-signature). Наличие документации не заменяет проверку принятия конкретного APK магазином.

Evidence: supabase/attestation/evidence/m35_api_rehearsal_20261024/ — summary.json, production-gates.json, keys-local-verification.json, production-staging.json, production-web.json, release-blockers.json, validation.json и сохранённые предыдущие попытки. Секретов/персональных данных в отчётах нет. Commit/push/deployment/production migrations не выполнялись.
