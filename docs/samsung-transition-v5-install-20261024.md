# CoachFlow Test v4→v5 — Samsung, 24 октября 2026

**PASS: разрешённое обновление отдельного CoachFlow Test выполнено через adb install-r, без удаления приложения, очистки данных и повторного входа.** На Samsung теперь native5, встроенный React84c4a797. Рабочий CoachFlow/production не изменялись. Production release остаётся NO-GO.

| Проверка | Результат |
|---|---|
| Устройство | Samsung SM-G781B / Android13, USB authorised |
| Установка | Только com.coachflow.app.test, versionCode4→5, install-r / Success |
| Подпись/файл | Same signer; actual installed APK SHA256a3e5cf90cade6d544625f024aa6d0cdfb7a4806777b3c298d2bccf03a9cd2ed3 совпал с проверенным кандидатом |
| Native runtime | Test ref njoazsdgeehxvaieyodw, native5, badge CoachFlow Test ·84c4a797, current/next bundle=null: запускается встроенный baseline |
| Авторизация | Тот же новый Test аккаунт, без sign-out/sign-in; сохранён после реального перезапуска |
| Данные через install | Fingerprints всех22 Test public/private таблиц одинаковы до/после install;9 контрольных recovery records и preferences сохранены точно |
| Обычная история | Подтверждённая история видна в настоящем v5 client profile |
| Группа упражнений | Через настоящий Samsung WebView открыт собственный план:2 связанных упражнения,4 подхода; UI weight53 → независимый API readback + «Сохранено»; исходный вес возвращён через UI с подтверждением |
| Finish | Настоящая кнопка завершения и подтверждение; server status=completed, completed_at заполнен, все7 IDs/значения подходов обычной истории+группы и group-slot связи сохранены |
| M37 режим | В настоящем v5 закреплён server contract trial-v1; в наблюдаемом UI трафике нет raw Pro color SELECT/production requests/API failures |
| Restart/readiness | Настоящий force-stop/relaunch только Test; same Auth и9 точных post-finish recovery; стабильность за30s watchdog deadline |
| Собственные примеры | Удалены только помеченные клиент,2 тренировки,7 подходов,1 recovery; временный файл synthetic IDs удалён |
| Итоговая сохранность | Все22 Test table fingerprints вернулись к первоначальным; исходные8 recovery records побайтово равны исходным; preferences и аккаунт сохранены |
| Working app | com.coachflow.app остался native1, те же публичные APK bytes/cert; private storage не читался, приложение не останавливалось и не обновлялось |
| Внешние изменения | Production Supabase/Vercel/OTA и Test channel не менялись; нет commit/push/deployment/миграций/.env edits |

## Границы результата

Это actual Test native4→5 upgrade на реальном Test M37 backend. Это **не** original com.coachflow.app native1→production candidate и **не** полноценный M35 Supabase/PostgREST/UI device E2E. Для M35 по-прежнему есть19 изолированных PostgreSQL и18 adapter checks с mock transport из22октября; они не выдаются за real M35 device evidence. Реальный M37 hosted suite18 и React/OTA regressions22октября относятся к подготовке кода.

В этом этапе не запускался новый native5 OTA download/apply/rollback. Полный native4 цикл22октября прошёл; существующий локальный Test manifest остаётсяsequence12/native4 и не рекламируется как релиз для native5. APK включает OTA adapter/plugin, но новые native5 releases ещё не публиковались. Работа установленного Test не требует запущенного локального OTA-сервера или USB.

DOM events/handlers применялись в настоящем native WebView и записывали реальные Test данные; SDK/save в device-проверке не подменялись. Новый ручной touch/layout аудит Samsung/iPhone не проводился. Наблюдение network относится к CDP окнам, не к непрерывной записи всех пакетов. Дополнительная изоляция обеспечена native Test pin и проверенным Test-only APK.

App source/build сегодня не менялся: установлен точный кандидат22октября. Новый build/typecheck/lint24октября не объявляются выполненными;22октября они PASS. Новые dated operational scripts выполнены и проверены syntax/runtime. Вначале тестовый raw group payload был отклонён RPC22023: в fixture добавлены штатные group rest/continuation поля, продолжение разрешалось только по собственным owner/tag; M32/M33 не менялись. Все частичные synthetic данные затем вошли в контрольную fixture и полностью удалены.

Trial не перезапускался: до/после install и после cleanup таблица прав имеет исходный fingerprint. При подготовке видны13 оставшихся дней; дата не вычислялась/не менялась frontend. Текущая Test session использовалась только в памяти, пароли/токены в evidence не сохранялись. Исходные8 recovery не редактировались; собственный9-й изменялся только настоящим подтверждённым save/finish, затем удалён.

## Артефакт и evidence

APK: C:/Dev/project/output/android-ota/CoachFlow-Test-transition-auth-20261022-v5.apk.

Embedded build84c4a797-bdfe-46d9-80e9-45f5f5142124; certificate SHA256b994befd4df16fccf5ca0fd3092a3ed6e703a4409b2c6011bf41fc9f79cfe8ed.

Evidence: supabase/attestation/evidence/m35_transition_install_20261024/summary.json, install-preservation.json, device-ui.json, restart.json, native-upgrade-initial-before-fixture/before/preinstall/after/restart/final.json, native-upgrade-install.json.8 install assertions,8 actual UI assertions,16 final assertions; часть итоговых assertions повторно агрегирует уже проверенные факты.

Public package/cert metadata до/после: output/m35-transition-install-20261024/device-packages-before.json и device-packages.json. DevTools forward48762 снят; другие USB порты/ADB server не останавливались, постоянные device settings не менялись.

Scripts: check-samsung-transition-install-20261024.mjs, inspect-transition-install-readonly-20261024.mjs, transition-v5-device-fixture-20261024.mjs, check-transition-v5-ui-20261024.mjs. Исторические evidence22октября не перезаписаны.

## Что дальше

От владельца для законченной Test-установки действий не требуется. Можно открыть CoachFlow Test с отметкой84c4a797 и пользоваться тем же аккаунтом; новый логин/пароль не нужен. Рабочий CoachFlow остаётся прежним.

До production: полный M35 API/UI rehearsal, original-package upgrade и план защиты локальных данных на Samsung с отдельным подтверждением перед original install; независимый backup/custody исходного Android key и отдельного production OTA key; утверждённый постоянный HTTPS origin и реальная доставка/headers на согласованном хостинге. Локальный draft внутри existing trainer-app уже есть; новых проектов не создавать. Перед окном нужны свежий удерживаемый backup и повторный read-only ledger/RLS/RPC preflight. Само применение M36/M37 и публикация требуют отдельного разрешения.
