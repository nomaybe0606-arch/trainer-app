# CoachFlow Test — установленная версия и проверка

24 октября2026: Samsung уже обновлён **Testv4→v5**, без удаления/очистки. Same account и исходные8 local recovery records сохранены; actual grouped UI save/finish/restart PASS. [Результаты](samsung-transition-v5-install-20261024.md).

На телефоне открыть **CoachFlow Test**, отметка **84c4a797**. Рабочий CoachFlow — отдельное приложение, оно не обновлялось. Новый аккаунт создавать и повторно входить не требуется. Можно пользоваться текущим Test; USB для обычной работы не нужен.

Точный установленный APK: C:/Dev/project/output/android-ota/CoachFlow-Test-transition-auth-20261022-v5.apk.
ApplicationId com.coachflow.app.test, versionCode5; SHA256a3e5cf90cade6d544625f024aa6d0cdfb7a4806777b3c298d2bccf03a9cd2ed3. Другой candidate transition-20261022-v5 superseded. Старые baselinev2/v3/v4 и их installer-команды не являются текущей инструкцией установки.

Test подключён только к DELETE-ME-CoachFlow/njoazsdgeehxvaieyodw. Не создавать тестовые записи в рабочем CoachFlow/production. Оплата не подключена; кнопки не создают покупки.

APK содержит переходный M35 adapter и актуальный Trial M37. Телефон проверен с настоящим Test M37; M35 real API/UI/device E2E и original package upgrade ещё не подтверждены. Trial на существующем аккаунте не перезапускался.

OTA плагин включён, применение требует сохранённой работы/завершённой тренировки/отсутствия pending saves. Последний локальный подписанный Test manifest sequence12 ограничен native4; новая native5 OTA пока не публиковалась. Full native4 OTA/rollback22октября PASS не выдаётся за native5 цикл. Локальный HTTPS сервер сейчас не запущен, production channel не менялся.

При дальнейшей установке на Samsung использовать только заранее проверенный конкретный APK и install-r после сохранения работы, same cert/appId, больший versionCode. Разрешение на выполненный Test4→5 не разрешает установку на working com.coachflow.app.

История: [v3→v4](samsung-test-native-upgrade-20261022.md), [native4 OTA](samsung-test-v4-ota-20261022.md), [переходный план](m35-compatible-transition-20261022.md).
