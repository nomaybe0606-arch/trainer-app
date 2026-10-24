# CoachFlow Test — Samsung v3 → v4, 22 октября 2026

> Позднее22октября: свежий native4 OTA-цикл завершён PASS. Сейчас на Samsung **CoachFlow Test · 167ebc9e**, локальный Test sequence12/native4; verified fault rollback+return, авторизация/8 исходных recovery сохранены. [Новый отчёт](samsung-test-v4-ota-20261022.md). Сведения о встроенном ab03a800 ниже относятся к моменту сразу после APK upgrade.


**PASS: 23 проверки реального обновления отдельного CoachFlow Test без удаления и очистки данных.** Новый аккаунт владельца сохранён; старые логины/пароли не потребовались и не запрашивались. Рабочий CoachFlow не обновлялся.

| Проверка | Результат |
|---|---|
| Устройство | Samsung SM-G781B, Android13, USB debugging авторизована |
| ApplicationId | com.coachflow.app.test до/после; production package не устанавливался |
| Native versionCode | 3 → 4, настоящее adb install -r / Success |
| Подпись | Совпала; установленный v4 повторно проверен apksigner |
| APK SHA256 | f758100b85b0a99fbaac0ea2323ab6bc68016bb9e25a780e8f4879bbe11580f7 — совпал с reviewed кандидатом |
| Backend | Только DELETE-ME-CoachFlow / njoazsdgeehxvaieyodw, native pin и web assets проверены |
| Авторизация | Тот же новый Test аккаунт до/после и после настоящего force-stop/relaunch; повторного входа не было |
| Trial | До проверки Pro Trial14; server entitlement table fingerprint после update/restart не изменился |
| Сохранённые данные | Клиент, завершённая история, план и6 подходов совпали; fingerprint всех22 Test таблиц одинаков до/после update/restart |
| Local storage | Все9 контрольных saved recovery records byte-identical через update/restart; preferences сохранены |
| Реальное сохранение | PATCH и независимый GET/readback из Android WebView v4; fixture значения восстановлены с compare-and-swap |
| Watchdog/restart | v4 работает после30s readiness deadline и реального перезапуска |
| Собственные примеры | Удалены только помеченные служебные клиент/тренировки/1 local record; server fingerprints вернулись к исходным |
| Данные владельца после cleanup | Новый аккаунт сохранён, все исходные8 recovery records сохранились побайтово |
| Рабочий com.coachflow.app | Остался versionCode1; публичный APK hash и сертификат до/после одинаковы; private storage не читался |
| Production Supabase / Vercel / OTA | Не изменялись; commit/push/deployment отсутствуют |

## Что сейчас на телефоне

CoachFlow Test — native v4, versionName1.1-trial-ota. Отметка React: **CoachFlow Test · ab03a800**. Это встроенная React-сборка APK v4. До установки v3 использовал OTA31bf5f4d; после native update current/next bundle = null, запускается встроенная версия. Новая отметка сама по себе не означает потерю исправлений: установлен точный ранее подготовленный preflight-v4 APK, включающий Trial, Samsung fixes и OTA protocol. Статический APK isolation check повторён.

Старые Test аккаунты были удалены в ходе разрешённого restore20октября. Новый аккаунт, созданный владельцем22октября, не удалялся и не заменялся. Старые пароли не нужны. В процессе использовалась текущая Test session только в памяти; пароли/токены не сохранялись в evidence и не выводились. Временный локальный файл с own fixture IDs удалён после cleanup.

Для содержательной проверки пустого нового аккаунта созданы помеченный клиент, завершённая тренировка и план по3 подхода; один clean local snapshot. Все примеры принадлежали текущему Test пользователю, идентичность проверена real Auth /user. Перед удалением сверялись owner/tag/неизменность данных; existing delete-workout implementation не менялась. После cleanup public/private Test snapshots совпадают с первоначальными, профиль нового пользователя сохранён. Предыдущие8 локальных saved records не редактировались.

Перед install проверены отсутствие активной тренировки, dirty recovery, видимых форм, сохранений и in-flight Supabase запросов; повторно проверены cert/hash/package/version и свежесть baseline. Установка с несохранёнными изменениями не выполнялась и этим результатом не квалифицируется. Не было uninstall, pm clear, downgrade, sign-out или изменения production-account storage.

Локальная первая попытка остановилась до install из-за отсутствия Get-FileHash у системного powershell.exe. Для ZIP/hash preflight использован уже проверенный bundled pwsh; все защитные проверки сохранены. Следующая попытка install-r завершилась Success. Обходов подписи, очистки данных или переустановки не было.

## Границы результата

**Это Test v3→v4, а не проверка исходного com.coachflow.app v1→новый production APK.** Совпадение сертификата необходимо, но отдельный namespace Test не доказывает сохранность legacy production Auth/local storage. Рабочую установку на Samsung не заменяли. Эмулятор/BIOS не настраивали.

Свежий signed OTA download/apply/rollback на native v4 в этом этапе **не выполнялся**. Ранее Test v3 OTA цикл прошёл; это исторический результат. Существующий локальный Test channel sequence9 ограничен native v3 и **не менялся**. Для нового цикла нужен совместимый с v4 пакет/metadata и отдельное разрешённое применение только в Test; production channel/host/key custody остаются релизными блокерами.

Network checks фиксируют0 production-запросов и0 Test API failures в окнах наблюдения; это не непрерывная запись всего трафика. Дополнительно APK web assets не содержат production ref, runtime жестко закреплён на Test. Серверные запросы операционных scripts адресованы только exact Test ref.

Новая APK не собиралась: установлен ранее reviewed artifact15октября с известным SHA256. Build/typecheck/lint из20октября относятся к предыдущему этапу; сегодня application source не изменялся. Новые операционные scripts выполнены на устройстве и проверены node --check.

## Артефакты и дальнейшее

- Итог: supabase/attestation/evidence/android_upgrade_20261022/summary.json —23 PASS.
- Обезличенные native-upgrade-initial-before-fixture/before/preinstall/after/restart/final.json; install.json и webview-write-readback.json в том же evidence directory.
- Package/cert inspection: output/android-backup-blockers-20261022/device-packages-before.json и device-packages.json. Копировался только публичный APK code, не working app private data.
- Установленный кандидат: output/android-ota/CoachFlow-Test-release-preflight-20261015-v4.apk.
- Новые scripts: inspect-samsung-upgrade-readonly-20261022.mjs, check-samsung-test-native-upgrade-20261022.mjs, samsung-test-upgrade-fixture-20261022.mjs. Старые датированные отчёты и application code не перезаписывались.
- ADB CDP forward tcp48762, созданный для проверки, удалён; остальные процессы/forward/reverse не останавливались. Test оставлен открытым и авторизованным.

От владельца для завершённого Test native upgrade ничего больше не требуется. Можно продолжать пользоваться новым Test аккаунтом. Перед production остаются isolated original-package upgrade rehearsal, signing strategy, постоянный HTTPS OTA origin и проверенный native-v4 OTA cycle, затем свежий удерживаемый backup и отдельно разрешённое согласованное включение M36/M37/клиентов. Production publish по-прежнему NO-GO.
