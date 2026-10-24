# CoachFlow Test — Android Pro Trial + OTA: результаты

> 15 октября: исправления Samsung применены через Test OTA sequence=9, текущая отметка **31bf5f4d**. APK v3 остаётся прежним. Новые результаты и ручные шаги: [samsung-manual-fixes-20261015.md](samsung-manual-fixes-20261015.md). Ниже сохранены сведения предыдущего этапа.

14 октября 2026. **Основной интеграционный цикл на физическом Android — PASS. Production пока не готов к публикации.**

Актуальный APK: `C:\Dev\project\output\android-ota\CoachFlow-Test-baseline-v3.apk`.
`com.coachflow.app.test`, **CoachFlow Test**, versionCode=3, versionName=1.1-trial-ota.
SHA256: `f6242cafcedd7277a33cd2ad4fb98080e79ea081ee85b12e24cf5eacdd2cdaa5`.
Встроенный build ID: `91f8efbd-a4b1-42cf-992a-3111f936d7cc`.

## Что проверено на телефоне

Samsung SM-G781B / S20 FE, реальный native плагин, без mock adapter. **37 device checks PASS**. Отдельно сохранены 69 controller/React/hosted SDK/HTTPS checks предыдущего прогона; широкие backend 427 checks относятся к предыдущему этапу и полностью заново сейчас не запускались.

- Установка отдельного Test package и его обновление v2 → v3 с сохранением сессии, local recovery и серверной истории. Только тестовый Supabase `njoazsdgeehxvaieyodw`; отдельный Auth storage key и Android data directory.
- Реальная публичная регистрация через React UI в установленном WebView, автоматический серверный Trial14; в настройках показаны 14 дней. Confirm email OFF подтверждён; Admin create вместо public signup в этом native сценарии не использовался.
- Реальная загрузка подписанного OTA ZIP с локального HTTPS через USB reverse; ручное применение и readiness. Native candidate `cf-d5cd3ed7-3b6a-4b07-be1c-0bf9ede67437` действительно исполняется, сессия и сохранённые значения остаются.
- Групповая тренировка: два упражнения, четыре подхода; значение веса 54 реально сохранено в PostgreSQL, история пережила APK update и OTA.
- Active workout и несохранённая клиентская форма блокируют Apply, введённый текст не теряется. Реальный ответ Supabase POST удержан через CDP на Response stage: после перехода в idle Settings Apply остаётся заблокирован до чтения ответа SDK.
- Trial истёк по реальным серверным часам после настройки срока только у disposable fixture. Зафиксированы первые три; четвёртый/пятый видны с замками, raw color API 403, тема Standard, сохранённая Olive не удалена.
- Конкретная тренировка четвёртого клиента начата до реального test expiry, получила серверный receipt с окном 3 часа; после expiry через native UI сохранён вес 63 и завершена групповая тренировка.
- Истёкшее трёхчасовое окно смоделировано изменением времён **только tagged fixture/его receipt**, не ожиданием трёх часов: новый вес 88 сохранён локально как dirty, сервер сохранил ранее подтверждённые 77, OTA заблокировано. После восстановления Pro UI поднял черновик 88, сохранил и завершил тренировку.
- Ended notice отложен до завершения активной работы, показан один раз; повторный claim из независимой одновременной password session вернул null, после WebView reload повторного уведомления не было.
- Восстановление Pro вернуло доступ ко всем исходным клиентам и Olive без пересоздания данных.
- Подписанный, но намеренно сломанный JS bundle реально применён и не подтвердил ready. Native watchdog вернул встроенную v3 и заблокировал плохой bundle. Сессия и история сохранены. Затем здоровая OTA повторно применена с новым подписанным sequence=8.
- Native Android downloadBundle отверг неверную RSA-подпись (`Signature verification failed.`), не установил пакет и не изменил current/next.

## Найденное и исправленное

Device test выявил, что после успешного finish компонент мог размонтироваться до effect с saving=false: recovery оставался dirty и бессрочно блокировал OTA. Завершение теперь синхронно фиксирует подтверждённую сохранённую revision перед навигацией. Если revision изменилась или очередь ещё занята, recovery остаётся dirty. Исправление проверено повторным успешным finish, отказом по expired window и продолжением сохранённого черновика после Pro. Ничего не обходили удалением dirty flag вручную.

После исправления PASS: TypeScript, ESLint изменённых компонентов, workout stale-state, parallel-workout groups, session isolation, 29 controller и 17 React checks; реальная Vite/Gradle сборка v3. Остаются advisory предупреждения Vite о размере chunk и Android SDK XML/flatDir; ошибок сборки нет.

## Очистка и состояние телефона

Синтетический аккаунт штатно вышел через Test UI, затем удалён строго по UUID + fixture tag. Все 26 Auth/user-data счётчиков тестовой БД = 0. Пароль disposable fixture удалён вместе с локальным fixture JSON. Test приложение оставлено установленным, на экране входа, чтобы владелец мог проверить его вручную. Рабочий CoachFlow не переустанавливался, его storage/сессии не читались и не менялись.

Установленный рабочий APK только read-only извлечён для проверки package/version/signature: `com.coachflow.app`, versionCode=1, SHA256 файла `5026340b0e5583238ad8c5db4afbde4f807b6f82e262e493a26dec209282ddc7`, сертификат `b994befd4df16fccf5ca0fd3092a3ed6e703a4409b2c6011bf41fc9f79cfe8ed`. Он совпадает с локальным старым APK и текущим debug signer. Это подтверждает совместимость signing identity, но не заменяет проверку перехода со старой версии с локальными данными.

M1–M35 и хэши M36/M37 сохранены. В этом этапе миграции не применялись. Production Supabase/Vercel, .env и пользовательские данные не изменялись; commit/push/deployment отсутствуют.

## Границы и блокеры production

- Подмена настоящего рабочего `com.coachflow.app` запрещена владельцем и не выполнялась. Проверен Test v2 → Test v3; полный old-production APK → новая оболочка на изолированном устройстве с контролируемым storage ещё нужен. Эмулятор на этом ПК по-прежнему требует SVM/hypervisor; второй отдельный Android также подходит.
- Физическое устройство одно; независимая одновременная SDK session проверена, второй физический телефон не использован.
- Трёхчасовой отказ проверен time-warp fixture. Полный process-death/power-loss matrix и native UI предупреждения three_days/one_day в этом новом прогоне не повторены; для последних есть прежние SQL/React/HTTP проверки. OTA не должна считаться исчерпывающе проверенной на всех версиях Android/прошивках.
- Production OTA origin, долговечный production signing key и порядок его резервирования ещё нужно закрепить. Test key/CA/localhost не переносить в production. Release signing сейчас не настроен; произвольная смена APK certificate сломает обновление поверх старого APK.
- Старый APK без OTA остаётся несовместимым с M37, пока не установлен новый APK. Нужен согласованный переход M36/M37 + APK/PWA, а не включение M37 заранее.

Production APK не собран: общий безопасный переход со старой оболочки ещё не подтверждён, производственный OTA-канал и release signing не завершены. Это отдельный оставшийся участок, не заявление о неуспехе уже пройденного Test OTA.

## Capawesome и лицензия

Закреплён MIT `@capawesome/capacitor-live-update@8.7.0`, совместимый с Capacitor 8. MIT notice включён в APK/OTA. Используются manual self-hosted download/setNext/reload, без Cloud account/appId/subscription. Требуется HTTPS. Envelope и ZIP подписываются RSA-SHA256, compatibility привязан к native runtime/API/environment/ref/version; automatic apply отключён. Native rollback возвращает встроенную сборку, не произвольную последнюю OTA. Для возвращения cached healthy OTA требуется новый подписанный sequence и safe Apply.

[Плагин](https://capawesome.io/docs/sdks/capacitor/live-update/) · [MIT](https://github.com/capawesome-team/capacitor-plugins/blob/main/packages/live-update/LICENSE) · [Правила RuStore](https://www.rustore.ru/help/developers/publishing-and-verifying-apps/requirement-apps). Прямого запрета выбранного JS OTA в прочитанном тексте не найдено; это интерпретация, не одобрение модерации.

[Установка / ручной тест](android-pro-trial-ota-install.md) · [План production](android-production-upgrade.md).
Evidence: `supabase/attestation/evidence/android_ota_20261014/summary.json`, `device-tests.json`, `native-cleanup.json`, `installed-working-apk.json`.
