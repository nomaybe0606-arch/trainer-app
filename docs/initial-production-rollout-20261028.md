> **Обновление 29 октября:** актуальный план, проверенная репетиция gate и финальный чек-лист — [здесь](initial-production-final-preparation-20261029.md). Ниже сохранена предыдущая версия плана; требование отдельно проверить gate теперь выполнено на Test.

# CoachFlow — production M35→M41: согласованное переключение и восстановление

28октября2026. Test DELETE-ME уже M41, production только read-only проверен как M35. M41/редактор/Trial/рефералы прошли; это не разрешение production-миграций или публикации. Старый debug APK установлен только у владельца и не блокирует первоначальное распространение нового release APK. Samsung для дальнейшей подготовки backend/web не нужен.

## Зафиксированные артефакты

- Миграция M41: supabase/migrations/20261028130000_editor_conflict_http409.sql, SHA256 4bc55f8bafbf983ff28acc3b574126f4f3ba95909164a15c88118491aa155a69.
- Канонический pending-only M36–M41: supabase/cutover/20261028140000_initial_production_m41_pending_apply.sql, SHA256 2c2b8cf4d0e66356abe15f6d5ff1fc51ebefaf89bb20f26aaafd9c8b161bf18b. Проверка: node scripts/prepare-coachflow-initial-cutover.mjs --check. Manifest release/initial-production-pending-manifest.json.
- Полный manual_apply_all_migrations.sql предназначен только для пустой базы: на production его не выполнять. Старые M36/M37,M39,M40 wrappers не являются текущим release-пакетом.
- Готовый APK v10/1.0.0: output/initial-production-20261028/CoachFlow-production-1.0.0-v10.apk; SHA256 508817ad45d4203e4c7249e3b13607097873ffff0ffbaa8ec5cd47552c2bcb7c. Новый постоянный release-сертификат, com.coachflow.app, OTA disabled. Пересборка для M41 не нужна: сигнатуры/права RPC сохранены, HTTP409/actual SDK/UI проверены; физический Android не проверялся.
- Незакоммиченные release/M41 изменения сохраняются локально. Перед фиксацией ревизии нужен согласованный commit/push с проверкой секретов; main Git auto-deploy остаётся false.
- USB D:\prod\CoachFlow-release-20261028 содержит проверенную encrypted key backup. Независимое хранение recovery-фразы владельцем отдельно ещё не подтверждено. Версия release-config внутри прежнего key backup историческая: после восстановления использовать актуальный проверенный config/manifest; ключи не менять.

## До окна

1. Владелец отдельно подтверждает exact revision/package hashes, окно, production M36–M41 и последующий Vercel deployment. Разрешение Test-only этого не включает. Telegram/OTA — отдельное согласование.
2. Повторить live production read-only preflight: exact M1–M35 ledger/actual M32 wrappers и bases/RLS/RPC/beta identity/Auth/storage/Vault. При любом drift — STOP, новый pending-plan; не repair/replay history.
3. Подготовить совместимый Vercel web-кандидат без смены production alias: production Supabase hcmkxgdavtxeeekvucis, production profile, выбранный public URL https://trainer-app-umber.vercel.app. Проверить ENV/публичный anon key/buildID и отсутствие Test ref/секретов. Первый APK не требует опубликованного OTA-канала; никакие прежние staging manifest/ZIP не публиковать.
4. Отдельным техническим шагом отрепетировать на Test механизм временной остановки API writers/регистраций и его снятие. В этой задаче maintenance gate не устанавливался и не объявляется проверенным. Без этого/согласованной остановки всех старых сессий production-переключение не начинать.

## Активные старые web/PWA

После M37 старый clients.select('*') отвергается403 из-за column ACL. Один старый Android не является массовой проблемой обновления, но старые web/PWA могут иметь формы и фоновые запросы.

- До окна пользователи завершают M35-тренировки, сохраняют формы и подтверждают серверный Saved. У M35 не было start receipts: 3h нельзя выдавать задним числом. Не форсировать reload/logout и не стирать recovery/Auth.
- Временная страница обслуживания Vercel сама по себе не блокирует прямые Supabase запросы. Планируемый серверный gate должен останавливать пользовательские записи и новые регистрации, оставляя оператору SQL/postflight доступ; его область/rollback нужно испытать в Test отдельно.
- Если известны активные dirty/pending формы или остановка старых API writers не обеспечена — STOP. Не превращать такую ситуацию в успешное переключение только сменой сайта.
- После появления совместимого frontend старые PWA обновляются только в idle/после server-ack. Контрактный старый403 не устранять открытием color_label/RLS. У офлайн старых сессий остаётся отдельная проверка безопасного обновления при возвращении в сеть.

## Выпуск: точный порядок

1. **Backup.** После остановки writes/регистраций создать свежий согласованный READ ONLY snapshot и удерживаемую encrypted копию. Сегодняшний backup snapshot 2026-10-28T17:33:55.946Z реально восстановлен локально, актуальность row-digests проверена 2026-10-28T19:17:33.3606747Z; это не замена свежей проверке во время cutover. Скопировать/защитить также необходимые managed Auth/SMTP/OAuth/storage настройки по отдельной процедуре, не печатая secrets. SQL archive не равен полному managed Supabase restore. Проверить TOC/hash/decrypt и отрепетированный restore.
2. **Migrations.** Выполнить только утверждённый pending M36–M41 одной транзакцией. Он требует exact M35 и beta identity, включает ledger, 5s lock/120s statement timeout и transactional schema NOTIFY. M41 изменяет только9 reviewed literal business codes в6functions, сохраняет остальные тела/OID/ACL/metadata; неизвестный inventory откатывает всё. При error/timeout — STOP/проверить rollback, frontend не публиковать.
3. **Server postflight.** Проверить ledger41/hashes/cache, соответствие9 PT409, быстрое HTTP409 и неизменность signature/ACL/RLS. Сверить старые Auth/client/history/set/FK данные и beta/no-retro-Trial. Только заранее согласованный canary; production synthetic регистрации без отдельного решения не делать. Проверить часы сервера/14days/Free3/Pro settings/referral idempotency/receipt grace/M40 replacement. Убедиться в отсутствии старых зацикленных запросов: изменение функции не останавливает уже начатые PostgREST loops. Завершать только точно идентифицированные свои backends, не массово убивать пользователей.
4. **M41 baseline.** До открытия пользовательских записей сделать дополнительный пригодный encrypted snapshot уже M41. Это предпочтительная точка data recovery для нового клиента.
5. **Vercel.** После server PASS опубликовать утверждённый совместимый frontend в существующем trainer-app. Проверить production alias, HTTPS, app-version.json no-store, immutable assets, privacy/referral/recovery routes, production ENV. Не копировать output/private,keystores или Test config. OTA оставить отключённым/непубликованным.
6. **PWA/iPhone.** Обновлять установленную PWA без удаления, Safari data clear и session reset. Перед обновлением Saved/idle; проверить Позже/dirty/pending запреты, Auth/history/измерения/recovery после перезапуска, privacy Back и picker/клавиатуру. Физический iPhone пока NOT RUN; если новый bundle/Auth/черновик не подтверждены — держать окно и разбирать с сохранением данных.
7. **APK.** Повторно сверить v10 SHA/сертификат и live backend41 API после cutover. Контракт/статические проверки без Samsung разрешены и выполнены; аппаратную квалификацию не обещать. Владелец позже переустановит единственный старый debug APK после сохранения его локальных данных: новый release-сертификат поверх debug не установится. Будущие production обновления — тем же новым ключом и большим versionCode.
8. **Открытие и Telegram.** После canary/PWA/server PASS снять maintenance в отрепетированном порядке и проверить сохранения. Размещать только APKv10+пользовательскую инструкцию/SHA256, без keys/backup/proof-v11. Самостоятельно канал не публиковался. Для Telegram требуется отдельное подтверждение владельца.

## При ошибке

- До COMMIT: убедиться, что весь M36–M41 apply откатился и ledger35 остался; оставить прежний web, публикацию не продолжать.
- После COMMIT backend41: держать обслуживание и writers off. Ошибка UI — M41-совместимый предыдущий bundle/forward fix; не возвращать старый SELECT-star клиент и не ослаблять ACL.
- Данные повреждены: оценить RPO/операции после snapshot и отдельно согласовать restore полного согласованного Auth/public/private/ledger M41 baseline. Не восстанавливать wallet/award отдельно, не переигрывать signup/award hooks.
- Возврат M35 из pre-cutover backup — крайний случай: M41-подтверждённые клиенты pin не снимут автоматически. Нужна отдельная проверенная compatible-client процедура, не массовая очистка storage/Auth. Такой downgrade не квалифицирован.
- Первый APK не активирует OTA. Нативные исправления — новый APK с тем же release key/versionCode выше; не другой сертификат/не uninstall у пользователей.

## Текущие оставшиеся блокеры

- Нет разрешения production migration/deployment/Telegram/commit/push.
- Требуется согласованное окно старых PWA и отдельно отрепетированный writer/signup stop/reopen.
- Перед фактическим cutover нужен fresh preflight/retained backup.
- Recovery-фразу нужно подтвердить сохранённой отдельно от ПК/USB.
- Физический iPhone PWA/Android smoke пока не выполнен; это честная граница испытаний, не блокер дальнейшей локальной подготовки.
