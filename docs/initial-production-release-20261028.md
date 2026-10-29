> Обновление M41: Test ledger41, server/API regressions PASS; APKv10 пересобирать не требуется. Production остаётся M35. [Актуальный отчёт](hosted-m41-results-20261028.md). Ниже — исторические результаты первичной подготовки APK.

> Обновление после hosted-проверки28октября: DELETE-ME уже M40, production M35. Найден PostgREST14.5/SQLSTATE40001 retry-loop blocker; регрессия остановлена, выпуск NO-GO. Требуется отдельно согласованный forward fix M41 и повторные проверки. См. [актуальный отчёт](hosted-m40-results-20261028.md).

# CoachFlow — первый production APK, 28 октября 2026

Локальная подготовка PASS. APK не публиковался и пока не готов к распространению: production M35, необходим M40. Наличие Samsung не требовалось и не считается блокером локальной подготовки. Старый com.coachflow.app есть только у владельца, сохранение его debug-подписи больше не требуется.

## Артефакт

- Файл: C:\Dev\project\output\initial-production-20261028/CoachFlow-production-1.0.0-v10.apk
- Размер: 4112953 байт (около 3.92 MiB).
- SHA-256: 508817ad45d4203e4c7249e3b13607097873ffff0ffbaa8ec5cd47552c2bcb7c
- applicationId: com.coachflow.app; имя CoachFlow; versionName 1.0.0; versionCode 10.
- Сертификат SHA-256: ccf1c098e6b0baf7fff1a4439276bb548d5a7f602521f7614764c0910f54259b. Новый постоянный RSA3072/SHA256withRSA, срок100лет; не AndroidDebugKey.
- Кодовая база main 7f551216128e961bfbc01bf0763538664861a584 плюс незакоммиченные минимальные release-изменения этого этапа. Commit/push не выполнялись.
- Будущая контрольная APKv11 собрана и проверена тем же сертификатом. Это криптографическая/статическая проверка обновляемости, не фактическая установка или доказательство сохранности данных на Android. Контрольную v11 не распространять.

## Серверы — фактическое чтение 2026-10-28T18:17:26.8779475Z

| Среда | Ledger | M36–M39 | M40 |
|---|---:|---|---|
| Production hcmkxgdavtxeeekvucis |35|Нет|Нет|
| DELETE-ME njoazsdgeehxvaieyodw |39|Применены|Нет|
| Локальная восстановленная production-копия |40|Проверены|Проверена|

В hosted-базах RLS включён на всех public tables. Таблица прав/RPC есть только в Test; новый atomic replacement RPC в обеих hosted-базах отсутствует. Текущим этапом удалённые миграции не применялись. Канонический pending-only пакет: supabase/cutover/20261028120000_initial_production_pending_apply.sql; генератор scripts/prepare-coachflow-initial-cutover.mjs --check, хэши release/initial-production-pending-manifest.json. Полный M36–M40 пакет ранее сегодня применён только к закрытой локальной копии. 11 проверок подтверждают точные Auth/app digests, сохранность реальных M32 definitions, beta-Pro и отсутствие ретро-Trial; локальная plaintext-БД после проверки удалена.

## Проверки

- PASS: Vite build, TypeScript app/node, ESLint, Gradle productionRelease и release lintVital.
- PASS: 14 проверок реального APK, 459 ZIP-записей; подписи v2/v3, zipalign16KiB, package/version/debug flags, права Android, отсутствие Test refs/служебных credentials/private keys/source maps, только public production anon JWT, точное соответствие web assets.
- PASS: runtime без OTA 10, прежние OTA controller31/UI20, PWA safety.
- PASS: редактор/числовой ввод/конкурентные ответы/история/замена/группы/параллельные тренировки/picker visual/session isolation; native SQL M40/Trial/Free/Pro/referral suites.
- PASS: referral/auth/privacy React33. Старый JSDOM-стенд дополнен requestAnimationFrame/cancelAnimationFrame/getComputedStyle и видимой геометрией picker после последних изменений; продуктовая логика ради теста не менялась.
- NOT RUN: физический Android, реальные WebView/клавиатура/Android Back/сохранность Auth после фактической установки; физический iPhone Safari/PWA; hosted Auth/PostgREST M40, так как ни в одной hosted-базе M40 нет и разрешения на миграции сейчас нет.
- Инструмент сборки использует отдельный Android workspace и локальную ASCII temp-папку JVM. Одна ранняя попытка Gradle остановилась на Unix-domain loopback в Windows; системная защита и общие Java/Windows настройки не менялись.

## Ключи и USB

- Подтверждённая флешка D:, ESD-USB, USB DISK2.0, физический диск1, FAT32; до копии свободно около26ГБ.
- Независимая копия: D:\prod\CoachFlow-release-20261028\CoachFlow-production-release.cfbackup. AES-256-GCM +scrypt N32768/r8/p1, случайная256-битная recovery-фраза. Внутри новый release PKCS12, production OTA encrypted private/public keys, credentials и release config. Старый debug-keystore и старый kit не менялись.
- PASS: исходный/USB SHA-256 c65ae24b5e37a1f4e9536c7f65d9af2a4c32a636366e19763ef3564fa8188e90, неверная фраза/подмена отвергаются, восстановленный Android ключ реально подписывает контрольный файл; OTA RSA3072 подписывает и проверяет. Автономный recovery-tool реально запущен с флешки без DPAPI для расшифровки; ACL восстановленного каталога проверен current user+SYSTEM. Временные восстановленные файлы удалены.
- На USB только encrypted archive, публичный recovery .mjs, инструкция и SHA256SUMS. Не копировались открытые пароли, приватные PEM/PKCS12, DPAPI или recovery-фраза. Чужие файлы не изменялись; правился только собственный созданный recovery-tool после обнаружения наследуемого PSModulePath.
- Фраза пока только в защищённом файле C:\Dev\project\output\initial-production-20261028\private\keys\RECOVERY-PHRASE.txt. Владелец должен сохранить её отдельно, например в менеджере паролей. Не присылать в чат и не класть рядом с USB-архивом. Независимое хранение фразы ещё НЕ подтверждено.

## OTA и авторизация

Утверждённый адрес https://trainer-app-umber.vercel.app/ota/channels/coachflow-production.json сохранён как будущая конфигурация. В первом APK otaEnabled=false, autoUpdateStrategy=none, readyTimeout=0; нет фоновых manifest-запросов, OTA UI/таймеров/ready-ожидания, прямые download/apply отвергаются до любых операций. Канал/manifest не публиковались, Test-канал не используется. OTA можно включить отдельным будущим подписанным APK после квалификации доставки; публикация manifest сама по себе этот первый APK не активирует. До того обновления — вручную новым APK с тем же сертификатом и большим versionCode.

Native origin https://localhost сохранён; Auth production key coachflowAuthSession и механизмы persistent/session storage не менялись. Release WebView debugging/logging отключены, cleartext и mixed HTTP запрещены, live-reload URL отсутствует. Реальное сохранение Auth при установке не объявляется проверенным без устройства.

Новая подпись не совпадает со старым debug APK на Samsung: установка поверх него невозможна. Позже владелец сможет отдельно закончить и сохранить тренировки/черновики, проверить облачную синхронизацию, удалить старую установку и поставить новую. Этого сейчас не делали и это не блокирует подготовленный первоначальный выпуск. Будущие production APK должны сохранять именно новый сертификат. [Android signing](https://developer.android.com/studio/publish/app-signing).

## Осталось и подтверждения

1. Владелец отдельно сохраняет recovery-фразу и подтверждает её хранение.
2. До production отдельно разрешить M40 на DELETE-ME и hosted-проверку актуального клиента/Auth/PostgREST/RLS; не смешивать Test ключи/пользователей с production.
3. Отдельно подтвердить конкретные pending M36–M40, окно обслуживания и deployment Vercel; последнее поручение это запрещает. Старый Android один, но старые web/PWA сессии также несовместимы с M37 SELECT-star ACL. Условия окна обязательны.
4. Провести приёмку iPhone PWA и по возможности Android, не выдавая локальные тесты за проверку устройства. Без неё APK технически собран, аппаратная совместимость остаётся непроверенной.
5. Commit/push release-изменений и размещение APK в Telegram — только отдельными согласованиями.

[Пошаговый выпуск и восстановление](initial-production-rollout-20261028.md). Отчёты/логи: C:\Dev\project\output\initial-production-20261028\.
