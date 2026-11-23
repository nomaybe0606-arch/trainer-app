import fs from'node:fs';import assert from'node:assert/strict';import{m42ReleaseSources}from'./lib/m42ReleaseSources.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')),root='output/m42-20261029',apk=read('output/m42-release-20261029/apk-build.json'),sql=read(root+'/database.json'),hosted=read(root+'/hosted.json'),session=read(root+'/session.json'),suites=read(root+'/checks/summary.json');assert.equal(m42ReleaseSources().sha256,apk.sourceFilesSha256);assert(suites.results.every(r=>r.status==='PASS'));assert.equal(hosted.status,'PASS');
const report=`# M42 — итог локальной стабилизации, 29.10.2026

P1 частичного сохранения и перезаписи устаревшей вкладкой устранены в новой реализации и проверены на Test. В production исправления ещё НЕ внедрены: production не менялся, его опубликованный M41-клиент сохраняет прежние риски. Никаких commit/push, frontend deployment, распространения APK или включения OTA.

## Первопричины и исправления

- CF-AUD-006/007: на M41 отдельные INSERT/UPDATE подходов, комментариев, prescribed_sets и завершения фиксировались разными транзакциями. M42 объединяет их в mutate_workout_atomic; ошибка на последнем подходе откатывает весь snapshot, комментарии, completion, revision и журнал операции. Append/delete/reorder/replace/plan/reschedule также проходят единый серверный барьер.
- CF-AUD-008: старый экран не передавал версию агрегата. Теперь редактор хранит подтверждённую edit_revision UUID; любой родительский/дочерний write меняет её. CAS проверяется под блокировкой. Чужой commit вызывает PT409/HTTP409 без частичной записи. Фоновые fetch не меняют исходную версию редактора.
- Неизвестный исход после обрыва/таймаута — отдельное состояние, а не подтверждённый отказ: до отправки сохраняются полный draft и неизменяемый operation UUID. Повтор того же запроса возвращает квитанцию вместо повторного INSERT. Новый payload блокируется до разрешения исхода. Потеря Auth identity после отправки также считается неизвестным исходом.
- Операции аккаунта используют существующий порядок блокировок entitlement → parent → children. Прямой DML таблиц агрегата и execute прежних mutation RPC закрыты для PUBLIC/anon/authenticated. RLS/Free/Pro и M32/M33/M40 внутри новых RPC сохранены. Настоящий SQLSTATE40001 не подменяется.
- Конфликт сохраняет локальный ввод. Есть явная сверка, трёхстороннее слияние изменённых полей для одинаковой структуры, архив перед сменой версии, просмотр и скачивание копий. Различающиеся структуры автоматически не сливаются.
- Завершение дожидается очередей, блокирует новые правки и двойное нажатие; значения и completed коммитятся вместе. Если контрольный readback потерян после commit, UI оставляет ошибку и даёт «Проверить сохранение» без второй записи. Saved требует полного readback. Отказ localStorage не маскируется обещанием сохранённого draft: отправка блокируется, показано «Не закрывайте экран» и доступно скачивание.
- Конструктор сохраняет revision/nonce; привязывает полученные IDs даже при новых правках во время запроса; поздний ответ после ухода с экрана не очищает другой draft и не навигирует назад.
- Draft-слоты разделены по тренеру/контексту/документу. Клонированная вкладка получает отдельную копию. При потере sessionStorage единственный оставшийся dirty draft восстанавливается; несколько не выбираются произвольно, остаются доступны для просмотра/скачивания. Чистые подтверждённые snapshots заменяются коротким маркером, чтобы не размножать серверные данные в localStorage.

## Миграция и среды

- Канонический файл: ../../supabase/migrations/20261029200000_versioned_atomic_workout_writes.sql. Manual bundle обновлён; M1–M41 не изменены.
- Test DELETE-ME-CoachFlow, njoazsdgeehxvaieyodw: перед применением проверены имя/health и ledger M41; после отдельного разрешения M42 и ledger записаны одной транзакцией. Сейчас Test M42.
- До применения создан зашифрованный DPAPI логический safety snapshot данных public/private/ledger, определений функций и RLS; чтение после расшифровки проверено. Это НЕ полный Auth/roles backup и НЕ новый production restore drill. Auth passwords/sessions не копировались. Временный файл удалён после успешной квалификации; release keys не менялись.
- Production hcmkxgdavtxeeekvucis: M42 не применялась, пользовательские данные/настройки не менялись. Опубликованный frontend остаётся прежним.
- Все созданные нами hosted Auth-аккаунты, тренировочные фикстуры и fault-injection trigger удалены; чужие данные Test не очищались.

## Реально выполненные проверки

| Проверка | Результат |
|---|---|
| M1–M42 на одноразовой native PostgreSQL | PASS: ${sql.checks.length} SQL-проверок, воспроизведение обеих причин на M41 перед исправлением |
| Реальный Test Auth/PostgREST/RLS + актуальный workoutService | PASS: ${hosted.checks.length} проверок |
| Anonymous /auth/v1/signup в Test | PASS HTTP200, серверные 14 дней Trial, собственный аккаунт удалён; email delivery NOT RUN |
| Протокол nonce/revision/recovery/storage | PASS: ${session.checks.length} проверок |
| React автосохранение/группы/finish при pending | PASS 27, включая двойной finish и readback failure после atomic completion |
| React копирование | PASS 12 |
| React конфликт/потерянный ответ | PASS 9 |
| Локальные профильные наборы | PASS ${suites.results.length}/${suites.results.length}: PWA/update guards, auth/privacy, referrals, session isolation, builder baseline/restart/late response, Android/OTA configuration |
| Остальные аудит-fixes | PASS: cache A/B + late response, история-error, auth diagnostics, anonymous referral navigation, builder storage/quota |
| Историческая M41 регрессия | PASS отдельно: Trial/RLS144, SQL fixtures/15 двухсессионных гонок, referral73 и HTTP; old DML fixtures намеренно закреплены на M41 |
| typecheck/lint/Vite production build/SQL bundle-RLS-baseline | PASS |
| npm audit | 0 известных уязвимостей |
| Физический Android/iPhone Safari, OS kill и реальный радиосетевой handover | NOT RUN |

На итоговой M42 отдельно проверены все команды, сохранность set IDs, группа/continuation/микроистория, клиентская/тренерская изоляция, точные первые 3 клиента, запрет разблокировать четвёртого архивацией, все Pro-привилегии, 3-часовое окно и его окончание, Pro restoration. Hosted: поздняя ошибка откатывает значения+notes+finish+revision; потерянный ответ после commit и cold retry не дублируют подход; две настоящие Auth-сессии дают ровно один успех и один быстрый409; 2 клиента/5 тренировок/3 серверных дня дают одну награду10 дней, которая ждёт окончания Trial.

## Android / зависимости

Capacitor android/ios/core/cli закреплены на 8.4.3. Официальный advisory GHSA-rvm3-566m-v7fv относит её к исправленным версиям; выключить CapacitorHttp на уязвимом SDK недостаточно, требуется пересборка native APK. Gradle release, apksigner v2/v3 и ZIP-inspection пройдены; физический WebView не испытывался.

APK: ${apk.file}

- Версия ${apk.versionName}, versionCode ${apk.versionCode}; applicationId ${apk.applicationId}.
- Размер ${apk.sizeBytes} байт; SHA-256 ${apk.sha256}.
- Сертификат SHA-256 ${apk.certificateSha256}; тот же постоянный сертификат, что у release v10. Повышенная версия v12 подписана тем же ключом для криптографической проверки будущего обновления; НЕ устанавливалась.
- OTA выключен; Test backend/канал, приватные ключи, credentials, .env, DB backup, service-role JWT и отладочные флаги в APK не найдены. Проверены все459 ZIP-записей и точное совпадение web-ресурсов с isolated build.
- APK требует M42 для записи. Не распространять на текущую production M41; v10 также не распространять из-за старого SDK. Исходный v10 не изменялся.
- Состав исходников закреплён source-manifest.json; fingerprint ${apk.sourceFilesSha256}. Файлы не менялись во время финальной сборки.

## Готовые frontend-изменения после аудита

Реферальная анонимная навигация, trainer/generation cache и защита поздних ответов, удаление auth URL из диагностики/feedback, truthful SMTP errors, durable builder/workout drafts, baseline/recovery/explicit conflict UI, ошибка истории с retry, исправленный SDK. Всё локально; новые изменения не публиковались.

## Блокеры и безопасный выпуск

1. Отдельно согласовать production M42 + одновременный выпуск M42 frontend. Старые PWA/APK пишут через отозванные DML/RPC и получат403: поддерживать этот bypass нельзя. Новая сборка не делает небезопасного fallback на M41.
2. До окна подтвердить сохранение/экспорт старых PWA draft у пользователей. Подготовить M42-кандидат отдельно; не перезагружать активные тренировки принудительно. Заморозить записи только в отдельно разрешённое окно, дождаться in-flight запросов, сделать свежий полный защищённый production backup с Auth/public/coachflow_private/ledger/RLS/RPC/ролями и подтвердить восстановление. Сегодня такой backup/restore не выполнялся.
3. Проверить ledger M41 и источник миграции; применить M42 одной транзакцией с lock/statement timeout, остановиться при любой ошибке. Никакого слепого повтора и автоматического возврата старых write-grants.
4. Контрольные серверные запросы, candidate smoke, переключение основного Vercel адреса; затем iPhone-проверка регистрации/referral/копии/автосохранения/конфликта/обычного безопасного PWA update без очистки storage/Auth. Открытие и публикация только после согласованной приёмки. Production сейчас не закрывается ради подготовки.
5. Ошибка до commit → rollback. Ошибка после commit → удержать записи безопасно закрытыми только при подтверждённой несовместимости/риске данных, сохранить сведения и выпустить совместимый M42 hotfix по разрешению. Старый M41 frontend нельзя считать безопасным rollback. Restore backup — отдельное решение с учётом новых записей.
6. SMTP: выбрать сервис/подтверждённого отправителя, получить Host/Port/Username/SMTP Password, настроить DNS у своего домена и ввести секреты непосредственно в Supabase Dashboard. Confirm email в production не отключать. Инструкция SMTP-SETUP.md; SMTP/реальная доставка/восстановление пароля всё ещё блокируют публичную регистрацию.
7. Физические Android/PWA испытания, отдельное хранение recovery phrase и отдельное согласование распространения v11 остаются. APK/OTA не публиковались.

Остаточные ограничения: большой общий JS (~900КБ raw; profiling/lazy split отложены), localStorage может быть очищен ОС/пользователем и имеет quota — при отказе хранения запрос не отправляется, архивы можно экспортировать. Приватный журнал операций растёт; перед масштабированием нужен контроль объёма и безопасная политика хранения без потери идемпотентности create-запросов. Несколько восстановленных вкладок и структурные расхождения требуют явной ручной сверки, автоматической перезаписи нет. Переносимость Windows native harness в чистый CI не проверялась.

## Доказательства и повторение

- output/m42-20261029/{database,hosted,signup,session,test-migration}.json; checks/summary.json; react-* results; npm-audit.json; git-secret-scan.json.
- output/m42-release-20261029/{apk-build,apk-inspection,source-manifest}.json; apk-signature.txt, apk-manifest.txt.
- Локально: node scripts/run-m42-db.mjs; node scripts/run-m42-local-checks.mjs; npm run check:db; npm run typecheck; npm run lint.
- Hosted только Test M42: node scripts/check-hosted-m42.mjs. Скрипт проверяет ref/ledger, создаёт только tagged fixtures и удаляет их. Не направлять на production.
`;
fs.writeFileSync('docs/audit/M42-IMPLEMENTATION.md',report);
for(const name of ['FINDINGS','SECURITY','SUPABASE','MOBILE-PWA','PERFORMANCE','UX-AUDIT','FIXES-APPLIED','DATA-INTEGRITY']){const p='docs/audit/'+name+'.md';let s=fs.readFileSync(p,'utf8');if(!s.startsWith('> Обновление M42'))s='> Обновление M42, 29.10.2026: актуальные результаты — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Ниже сохранены исходные результаты глубокого аудита до реализации M42; прежние формулировки «proposal» / «APK не пересобран» относятся к тому этапу. Production не изменён.\n\n'+s;fs.writeFileSync(p,s);}
fs.writeFileSync('docs/audit/EXECUTIVE-SUMMARY.md',`# Итог стабилизации M42\n\nP1 частичного сохранения и stale-tab overwrite исправлены локально, проверены на одноразовой PostgreSQL и разрешённом Test Supabase. Test ledger M42; production не менялся и остаётся на прежнем M41-контракте.\n\n${sql.checks.length} локальных SQL, ${hosted.checks.length} hosted, ${session.checks.length} protocol checks и ${suites.results.length} локальных наборов PASS. Anonymous Test signup HTTP200 с Trial14. Физические Android/iPhone и доставка email не проверялись.\n\nAPK ${apk.versionName} v${apk.versionCode} собран с прежним release-сертификатом и SDK8.4.3; OTA выключен. Нужна production M42 до распространения.\n\nБлокеры: согласованный M42/frontend cutover старых PWA, свежий полный backup/restore, SMTP и мобильная приёмка. Commit/push/deployment/распространение не выполнялись. Подробности и пути — [отчёт](M42-IMPLEMENTATION.md), [SMTP](SMTP-SETUP.md).\n`);
fs.writeFileSync('docs/audit/RELEASE-READINESS.md',`# Готовность после M42\n\nЛокальная и тестовая квалификация PASS; production release NO-GO до отдельного согласования и контрольных точек.\n\n| Направление | Состояние |\n|---|---|\n| Production | Не изменён, M41; новые аудиторские fixes не опубликованы |\n| Test Supabase | M42, реальные Auth/PostgREST/RLS tests PASS; свои fixtures удалены |\n| Атомарность/CAS/nonce | PASS SQL/HTTP/React; M41 write bypass закрыт только в Test |\n| APK | ${apk.versionName} v${apk.versionCode}, release cert прежний, OTAoff; физический Android NOT RUN |\n| Email signup production | SMTP ещё нужен; Test anonymous signup PASS не подтверждает доставку production email |\n| Внешняя публикация | Не выполнялась; нужны отдельные разрешения |\n\nПолный план GO/NO-GO, rollback и точные реквизиты APK — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Не откатывать на M41 frontend после M42 и не возвращать raw write-grants для совместимости старых PWA. Нужны сохранённые/экспортированные старые draft, новое окно и свежий полный backup с проверкой восстановления.\n`);
console.log('Current M42 audit reports generated from actual PASS evidence and final source-pinned APK.');
