# M42 — итог локальной стабилизации, 29.10.2026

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
| M1–M42 на одноразовой native PostgreSQL | PASS: 63 SQL-проверок, воспроизведение обеих причин на M41 перед исправлением |
| Реальный Test Auth/PostgREST/RLS + актуальный workoutService | PASS: 33 проверок |
| Anonymous /auth/v1/signup в Test | PASS HTTP200, серверные 14 дней Trial, собственный аккаунт удалён; email delivery NOT RUN |
| Протокол nonce/revision/recovery/storage | PASS: 25 проверок |
| React автосохранение/группы/finish при pending | PASS 27, включая двойной finish и readback failure после atomic completion |
| React копирование | PASS 12 |
| React конфликт/потерянный ответ | PASS 9 |
| Локальные профильные наборы | PASS 18/18: PWA/update guards, auth/privacy, referrals, session isolation, builder baseline/restart/late response, Android/OTA configuration |
| Остальные аудит-fixes | PASS: cache A/B + late response, история-error, auth diagnostics, anonymous referral navigation, builder storage/quota |
| Историческая M41 регрессия | PASS отдельно: Trial/RLS144, SQL fixtures/15 двухсессионных гонок, referral73 и HTTP; old DML fixtures намеренно закреплены на M41 |
| typecheck/lint/Vite production build/SQL bundle-RLS-baseline | PASS |
| npm audit | 0 известных уязвимостей |
| Физический Android/iPhone Safari, OS kill и реальный радиосетевой handover | NOT RUN |

На итоговой M42 отдельно проверены все команды, сохранность set IDs, группа/continuation/микроистория, клиентская/тренерская изоляция, точные первые 3 клиента, запрет разблокировать четвёртого архивацией, все Pro-привилегии, 3-часовое окно и его окончание, Pro restoration. Hosted: поздняя ошибка откатывает значения+notes+finish+revision; потерянный ответ после commit и cold retry не дублируют подход; две настоящие Auth-сессии дают ровно один успех и один быстрый409; 2 клиента/5 тренировок/3 серверных дня дают одну награду10 дней, которая ждёт окончания Trial.

## Android / зависимости

Capacitor android/ios/core/cli закреплены на 8.4.3. Официальный advisory GHSA-rvm3-566m-v7fv относит её к исправленным версиям; выключить CapacitorHttp на уязвимом SDK недостаточно, требуется пересборка native APK. Gradle release, apksigner v2/v3 и ZIP-inspection пройдены; физический WebView не испытывался.

APK: C:\Dev\project\output\m42-release-20261029/CoachFlow-production-1.0.1-v11.apk

- Версия 1.0.1, versionCode 11; applicationId com.coachflow.app.
- Размер 4125241 байт; SHA-256 7ab025998ad250f569494d9e6a55900f1cc9cad140df74f5a5201e48866dd644.
- Сертификат SHA-256 ccf1c098e6b0baf7fff1a4439276bb548d5a7f602521f7614764c0910f54259b; тот же постоянный сертификат, что у release v10. Повышенная версия v12 подписана тем же ключом для криптографической проверки будущего обновления; НЕ устанавливалась.
- OTA выключен; Test backend/канал, приватные ключи, credentials, .env, DB backup, service-role JWT и отладочные флаги в APK не найдены. Проверены все459 ZIP-записей и точное совпадение web-ресурсов с isolated build.
- APK требует M42 для записи. Не распространять на текущую production M41; v10 также не распространять из-за старого SDK. Исходный v10 не изменялся.
- Состав исходников закреплён source-manifest.json; fingerprint 1b9c3c5d0e78aa81b7c7bfc57ad04db43fbaa216c820fb7bd030bff131b9fc63. Файлы не менялись во время финальной сборки.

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
