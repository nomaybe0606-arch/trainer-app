> Обновление M42, 29.10.2026: актуальные результаты — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Ниже сохранены исходные результаты глубокого аудита до реализации M42; прежние формулировки «proposal» / «APK не пересобран» относятся к тому этапу. Production не изменён.

# Безопасность

RLS/ACL и search_path исследованы по всем M1–M41 и live metadata. Анонимные production запросы clients/workouts/exercises/sets/measurements/profiles возвращают пустой массив или отказ, не персональные строки; normal 401/403 не заменяются HTTP200 ради совместимости. Maintenance 503 снят. Raw clients SELECT* остаётся запрещён authenticated из-за color_label; новый frontend использует roster RPC.

Anonymous executable SECURITY DEFINER: validate_referral_code и две trigger functions. Trigger function нельзя вызывать как обычную SQL/RPC функцию; это не произвольный privileged endpoint. Private schema защищена ACL и не выдаётся как public API. Проверены JWT, IDOR, referral cursor, raw balance grants, уникальность reward operations и запрет перепривязки.

В src не выявлены dangerouslySetInnerHTML/eval/new Function или выдача service_role. Timeweb server — каркас контрактов, не запущенный backend; наличие файлов не доказывает реализованный JWT сервер.

CF-AUD-004: local fix исключает query/hash и raw error object из reset diagnostics, feedback содержит origin+pathname. Старые feedback rows не менялись; возможный ранее отправленный recovery URL требует отдельного адресного разбора. Токены/пароли/recovery phrase в отчётах отсутствуют.

Проверены 1030 tracked файлов плюс новые рабочие исходники/документы: приватные ключи, APK, RECOVERY-PHRASE.txt, credentials.json, DB dumps не добавлены; actual secret patterns 0. Это не математическая гарантия для неизвестного формата секрета. .env, USB/key backup и исходная фраза не изменялись.

[Официальный Ionic advisory](https://github.com/ionic-team/capacitor/security/advisories/GHSA-rvm3-566m-v7fv): native internal HTTP proxy допускает remote content с правами app origin. 8.4.1 affected, 8.4.3 patched. Эксплуатация требует опасной ссылки внутри WebView и не была воспроизведена на CoachFlow. Отключение CapacitorHttp само по себе не исправляет affected native слой. Поэтому существующий APK v10 не распространять.

Локально core/cli/android/ios=8.4.3, Vite=6.4.5, React plugin=4.7.0 и совместимые transitives. Install scripts отключены. npm audit было 13 packages: 2 critical/9 high/2 moderate; стало 0 известных advisory. Это относится к локальному lockfile. APK не пересобран, production frontend после initial copy fix не перепубликовался. Vite dev-server не обслуживает production статический сайт.

Auth остаётся в существующем origin-scoped browser storage. Это требует защиты от same-origin XSS. Scoped draft recovery сохраняется раздельно по тренеру; не записывает пароли или Auth session поля.
