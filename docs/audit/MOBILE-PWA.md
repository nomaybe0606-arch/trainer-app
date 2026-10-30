> Обновление M42, 29.10.2026: актуальные результаты — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Ниже сохранены исходные результаты глубокого аудита до реализации M42; прежние формулировки «proposal» / «APK не пересобран» относятся к тому этапу. Production не изменён.

# Mobile / PWA / Android

PWA: manifest.webmanifest и HTTP cache hashed assets. App-owned Service Worker/Cache Storage протокола в исходниках нет. app-version.json no-store, explicit reload с блокировками active workout/forms/dirty/pending/retained recovery. Forced storage clear/logout/SW activation не выполнялись.

Cold offline launch не заявляется поддержанным: без SW нельзя гарантировать запуск выгруженной PWA без сети. Открытый редактор сохраняет recovery; локальный builder persistence переживает fresh component mount в том же trainer/context, хранит original server version. При quota показывается предупреждение. OS/browser storage purge не предотвращается программно.

Privacy/Auth: 19 React checks UI/Android Back/browser Back, reset deep link; пароли остаются RAM формы, не попадают в URL/history/localStorage. JSDOM fixture получил отсутствовавшие RAF и anchor geometry. Layout дополнительно проверен настоящим Chromium 320/390/568 px. Back в React mocked, не испытание физического Android.

Android config: com.coachflow.app; test flavor com.coachflow.app.test; HTTPS local origin, cleartext=false, allowBackup=false, INTERNET-only permission, FileProvider not exported. Runtime/Gradle проверяют profile/applicationId/Supabase ref/runtime и запрещают их смешивание. Native SDK исправлен только локально; v10 старый.

Android App Links для внешних HTTPS ссылок не зарегистрированы. Ссылка открывает браузер; автоматический перенос referral из браузера в APK не обещан, доступен ручной код. OTA production выключена; manifests/bundles не публиковались. Подписанный/runtime/hash/rollback/update-safety контракт проверен unit/React; реального native применения в этом аудите нет.

## Что проверить на iPhone

1. Открыть существующую PWA по иконке: вход, Pro, клиенты, прежняя история/измерения. Не удалять PWA и не очищать Safari storage.
2. Штатное Обновить нажимать после подтверждённого сохранения и закрытия форм. При Не сохранено/пустом recovery не выбирать discard и не повторять copy; прислать экран. Дополнительная локальная recovery кнопка требует разрешённой публикации.
3. В отдельной проверочной тренировке повторить прошлую: упражнения появляются, Saved только после readback. Проверить 12.5/60/100, подход, смену клиента, возврат/finish и историю после обычного перезапуска.
4. Referral link открыть в отдельной Safari-сессии. Published CF-AUD-002 может показать login; нажать Создать аккаунт, код должен сохраниться. Локальный fix этого лишнего шага не опубликован.
5. После SMTP signup новым контролируемым email, подтвердить письмо, вернуться в PWA и вручную войти теми же данными, увидеть 14 дней Trial. Confirmation URL/пароль не присылать в чат.

Физические iPhone standalone/eviction/нестабильная радиосеть и Android first launch/upgrade/deep links/OTA — NOT RUN. Chromium mobile viewport не подменяет устройство. Новая APK должна иметь тот же сертификат и applicationId, versionCode>10; готового нового APK в этом аудите нет.
