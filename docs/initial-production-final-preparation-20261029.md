> **Git-разрешение 29 октября:** владелец разрешил commit/push релизной подготовки после проверки секретов и main auto-deploy. Это не разрешение production-переключения. Актуальные 10 контрольных точек: [GO/NO-GO сценарий](production-switch-checkpoints-20261029.md). Ниже сохранён отчёт подготовки до этого разрешения.

# CoachFlow — финальная подготовка первого релиза, 29 октября 2026

Подготовка PASS. Переключение production пока NO-GO: разрешения на него нет; нужны согласованное окно старых PWA и подтверждение отдельного хранения recovery-фразы. Production не менялся. Существующие 315 интеграционных проверок приняты и повторно не запускались.

## Фактическое состояние

- Local main и remote main: 7f551216128e961bfbc01bf0763538664861a584. Подготовка первого release и M41 остаётся незакоммиченной. Нельзя считать, что она уже присутствует в remote main.
- Vercel trainer-app: опубликован 5d68937bbaf9773835d08b314f364303997a49d7; buildId 6ddf1d04-193c-4e0c-a6fd-a145ac2c1cb8. Старый frontend без нового entitlement/referral/atomic replacement API. Главная HTTP200, app-version.json HTTP200/no-store. Auto-deploy main в локальном vercel.json отключён.
- Production hcmkxgdavtxeeekvucis: ACTIVE_HEALTHY, точный ledger M35, активных серверных тренировок и долгих Data API запросов при проверке 0. Это не доказательство отсутствия офлайн/несохранённых форм.
- DELETE-ME njoazsdgeehxvaieyodw: ACTIVE_HEALTHY, M41. После репетиции исходные данные сохранены, временный gate удалён, регистрация и Confirm email восстановлены точно. Production Confirm email остаётся включённым, Test — выключенным; настройка не переносилась между проектами.

## Релизный комплект

- Pending M36–M41: supabase/cutover/20261028140000_initial_production_m41_pending_apply.sql; SHA256 2c2b8cf4d0e66356abe15f6d5ff1fc51ebefaf89bb20f26aaafd9c8b161bf18b. Все шесть исходников и ledger входят в проверенный транзакционный комплект; M1–M40 не изменялись. Полный manual_apply_all_migrations.sql на production не применять.
- Дополнительные изменения приложения ради M41 не нужны. Ошибка PT409 обработана существующим SDK/UI; контракты RPC/RLS/ACL прежние. Пакет требует M41 до открытия актуального frontend.
- Локальный production web: C:\Dev\project\output\final-release-preparation-20261028/web-deploy. BuildId 6dacdab2-daff-4f0f-a717-3ecdf4a92bb8; digest списка статических файлов a2037e4fc822a8cbc6c9c7b10fb11b8dbf54cbb64e71610d2584820de4496b3b; source hash db3bac00494f2e69cc0122fe53bcd039a28cc4ecae55ea338b95a492550efe5e. Сборка содержит Trial, Free/Pro, рефералы и атомарную замену, использует production backend, публичный ключ проверен GET Auth settings. Test URL/секреты/source maps/OTA-пакеты не включены.
- Build Output API v3 подготовлен локально; Vercel CLI 65.5.0 deploy --prebuilt --prod --skip-domain --dry --json завершился PASS: 14 файлов, без загрузки/создания deployment/смены alias. Статические cache/SPA routes входят в пакет. Развёртывать только этот изолированный каталог, не корень output с ключами.
- Значения будущей облачной Vercel-сборки через текущий API не подтверждены: ответы не дали пригодных непустых значений. Это не утверждение о неправильной конфигурации уже опубликованного сайта. Первый релиз подготовлен как проверенный prebuilt с явным окружением и не зависит от удалённых build ENV. Если выбирать cloud build вместо этого пакета — STOP до проверки/согласованного исправления ENV. Удалённые ENV сейчас не менялись.
- Проверка существующего кандидата: node scripts/prepare-initial-web-candidate-20261029.mjs --check. При изменении исходников/пакета — STOP и новый кандидат; существующий не перезаписывать молча.

## APK и ключи

APK: output/initial-production-20261028/CoachFlow-production-1.0.0-v10.apk, 4 112 953 байта; com.coachflow.app, 1.0.0, versionCode10.

SHA256: 508817ad45d4203e4c7249e3b13607097873ffff0ffbaa8ec5cd47552c2bcb7c.

Release certificate SHA256: ccf1c098e6b0baf7fff1a4439276bb548d5a7f602521f7614764c0910f54259b.

Публичный ключ фактического APK дополнительно принят live production через GET Auth settings без аккаунта/записей. 14 проверок фактического APK/459 ZIP entries PASS: v2/v3 подпись, постоянный release key, production pin, Auth key/origin, permissions/debug/cleartext, отсутствие Test backend/приватных материалов. M41 не требует пересборки APK. Первоначальная build-attestation честно отражает проверявшуюся тогда M40; контрактная квалификация впоследствии расширена до M41, бинарный файл не менялся. OTA отключён; ручные следующие APK — с тем же ключом и увеличенным versionCode. Единственная старая debug-установка владельца поверх новым release-сертификатом не обновится; её переустановка позже возможна только после сохранения локальных данных и отдельного решения.

Независимая копия D:/prod/CoachFlow-release-20261028 PASS: checksums всех файлов, AES-GCM decryption в памяти, равенство Android keystore, OTA signing, неверная фраза отвергается. Новые plaintext-файлы не создавались. Ранее подтверждённое standalone-восстановление с USB без DPAPI остаётся PASS. Фраза не записана на USB; владелец ещё не подтвердил хранение отдельно от ПК/этой флешки. Фразу в чат не отправлять.

## Репетиция временной остановки

23 целевых проверок на DELETE-ME PASS. Не повторяют 315 функциональных интеграций.

Подготовлены supabase/cutover/initial-production-maintenance/close.sql, open.sql, cleanup.sql и хэши в manifest.json. Это временные операторские операции, не M42 и не часть исторических миграций. Production-исполнение не разрешено и не выполнялось.

- Pre-request hook останавливает обычный Data API HTTP503/PT503 с Retry-After; срабатывает до валидных table/RPC запросов и SECURITY DEFINER RPC. Проверены anon, два Auth-сеанса, прямые INSERT/PATCH/DELETE, валидные RPC, поддельные client-version headers и конкурентные запросы. Нет частичных записей.
- service_role сохраняет существующий операторский доступ. Опциональный canary допускается только по auth.uid(), проверенной JWT-сервером, а не по клиентскому заголовку. По умолчанию список пуст. На Test один canary допускался и отзывался; второй пользователь оставался заблокированным.
- Auth disable_signup — отдельная настройка. Реальная новая регистрация при закрытии отклонена, Auth/profile/Trial запись не создана. Существующий sign-in продолжал работать, токены не отзывались. Confirm email не переключается.
- При открытии сначала тело hook становится безопасным no-op, затем сбрасывается config и проверяются обычные запросы; после сходимости cache — cleanup функции. Это исключает удаление функции, на которую ещё ссылается cache, в момент открытия. Если cleanup не проходит, оставить проверенный no-op и разбирать; не удалять вслепую.
- После открытия обычное сохранение подтверждено повторным чтением; SELECT-star снова403, защита color_label не ослаблена. Исходные application/Auth identity digests совпали.

Ошибки первого прогона относились к стенду: разбор массива projects и отсутствующие обязательные параметры тестового RPC. Невалидный RPC может отвергаться dispatcher до pre-request с404; это не успешный обход записи. Финальный прогон использовал валидную сигнатуру и прошёл.

Gate защищает Data API, а не весь Supabase. Storage, privileged SQL, внешние workers и managed Auth session/audit writes требуют отдельного учёта. На source Storage0. До backup нужно отдельно исключить/остановить иных application writers и дождаться завершения уже выполнявшихся запросов; включение hook само их не отменяет. Existing pre-request config нельзя перезаписывать: guard требует его отсутствия. Ни ACL, ни RLS для обслуживания открывать не нужно.

Основание: [Supabase — pre-request ограничен Data API](https://supabase.com/docs/guides/api/securing-your-api), [Auth signup config](https://supabase.com/docs/reference/api/v1-update-auth-service-config).

## Старые PWA: обязательные условия

Опубликованный старый код проверен отдельно: 10 static checks PASS. Он уже требует явного нажатия Обновить и блокирует его на экране тренировки, при dirty/pending/failed сохранении, форме и draft. Production Auth storage key coachflowAuthSession сохранён. Новый guard дополнительно проверен actual React: 11 PASS, включая direct pending, parallel workout, local recovery и синхронный restart lock; общий focused PWA update suite PASS.

Однако в старой опубликованной версии нет нового workoutRecovery-модуля и синхронного restart lock. Сервер не видит её память/офлайн формы. Безусловно обещать сохранность неизвестного memory-only черновика нельзя. Обновление не переносит RAM-состояние между версиями.

1. До закрытия API согласовать окно со всеми действующими тренерами/вкладками. Завершить старые M35 тренировки, дождаться подтверждённого Saved и серверной проверки, закрыть формы; оставить приложение idle. Даже 0 in_progress в БД не заменяет это подтверждение.
2. Пока формы не сохранены, пользователь недоступен или есть неизвестный офлайн черновик — STOP/перенос окна либо отдельный согласованный план восстановления черновика. Не форсировать reload/logout, не чистить Safari/PWA storage, не нажимать Продолжить без изменений ради выпуска.
3. Во время окна не начинать работу в старой вкладке. Gate может показать ошибку, но не обновляет её самостоятельно. Новое изменение/failed save в этот момент — снова STOP для этой вкладки и разбор с сохранением открытой формы.
4. После M37 старый SELECT-star закономерно403. Решение — обновить idle вкладку на совместимый bundle по явному нажатию Обновить на том же origin. Не возвращать column ACL/RLS ради HTTP200. У старых M35 тренировок нельзя задним числом выдавать server start receipt/3h grace.
5. Проверить buildId, сохранение Auth в том же tab/storage mode, историю и настройки, затем новое сохранение с server readback. iPhone — без переустановки PWA и удаления данных. На возвратившемся офлайн старом клиенте — сначала проверить несохранённое состояние; при нём не предлагать безусловный reload.

Если невозможно собрать подтверждение старых сессий, технический gate не закрывает риск: нужно отдельно согласовать переходный frontend/процедуру извлечения черновиков. Такие изменения не выполнены и APK ради них сейчас не менялся.

## Проверенная копия базы

Snapshot 2026-10-28T17:33:55.946Z; свежая READ ONLY сверка 2026-10-29T11:02:11.5547577Z: 44 Auth/public/ledger таблицы совпали с исходным защищённым манифестом. AES-GCM расшифровка и хэш pg_dump в памяти подтверждены; plaintext на диск не записывался. Зашифрованный файл SHA256 396f0b125dbc1029a32c8e668189ce475ea496742036d8bb2359adfabd9c1992; хэш содержимого pg_dump 596c091bf4c14f82d0d28cf5e8f5ea6cc791402c7a6308fa8de199d55d598f7f — это разные величины.

Реальное изолированное восстановление M35→M41 ранее прошло 11 проверок. Повторно не запускалось без необходимости. Это SQL/Auth data/schema восстановление, не квалификация всего managed GoTrue/SMTP/OAuth/root signing secrets. Dashboard backup count0/PITR false: не рассчитывать на несуществующий мгновенный managed rollback. Перед cutover нужен свежий snapshot, даже если сегодняшние digests ещё совпадают.

После M41 baseline/restore scope обязательно включает coachflow_private вместе с Auth/public/ledger, права, функции, RLS и связи. Не использовать для M41 старый M35 restore-allowlist только из трёх схем: иначе потеряются кошельки/награды/receipt state. Полный M41 baseline создаётся и проверяется до открытия реальных writes; его полное восстановление после будущих пользовательских записей этим этапом не объявляется проверенным.

## Согласованное окно: точный порядок

Время начала T0 владелец выбирает после сохранения текущей работы. Ориентир — резервировать 60 минут и возможность продления; это не гарантия длительности. Контрольные точки важнее таймера. Если к T+40 нет PASS server/canary — остановить дальнейший выпуск, оценить состояние и продлить обслуживание/откатить до COMMIT; не открывать автоматически.

1. **До T0 — фиксация.** После отдельного разрешения проверить состав Git/секреты и сделать commit/push подготовленного release; main auto-deploy оставить выключенным. Зафиксировать revision, pending SHA, source/artifact hash, APK SHA/certificate. Повторный candidate --check обязателен. Подтвердить независимое хранение recovery-фразы и возможность доступа к backup. Все старые сессии Saved/finished/idle; получить согласие на окно и проверить отсутствие других writers.
2. **T0 — закрытие.** Снять исходный безопасный snapshot настроек, проверить project ref/ledger/M32/beta identity/RLS. Отключить только новые signup, установить проверенный gate. Дождаться HTTP503 на обычных Data API probes и завершения in-flight операций; операторский доступ сохранить. Все ошибки входа/форм или неизвестный writer — STOP. Не публиковать принудительный перезапуск.
3. **Backup.** Создать свежий согласованный READ ONLY pg_dump с Auth/public/всеми application schemas/ledger/functions/RLS и encrypted manifest. Если для него нужен новый временный SQL login — отдельное включённое в разрешение действие, все dump соединения READ ONLY/TLS, затем закрыть/удалить доступ. Проверить hash/TOC/decrypt и доступность отрепетированного restore. Source secrets/Auth root keys не выводить и не переносить автоматически. Не подменять этот шаг SQL Editor экспортом отдельных таблиц.
4. **M36–M41.** Выполнить ровно pending SHA 2c2b8cf4d0e66356abe15f6d5ff1fc51ebefaf89bb20f26aaafd9c8b161bf18b, одной транзакцией с ledger/cache NOTIFY. Требуется exact M35 и отсутствие drift. Error/timeout/неоднозначный ответ — прочитать фактический ledger/состояние, не повторять вслепую. До COMMIT rollback должен оставить M35 и старый web.
5. **Server/canary.** Проверить ledger41, функции/ACL/RLS/beta/no-retro-Trial/исходные данные, быстрый409, отсутствие long retry loops. По отдельному разрешению создать ровно один синтетический production canary после M41, ограниченно допустить его auth.uid() через gate и проверить Trial, roster, 1 client/workout save/readback/replacement/conflict/finish, referral contract. Не менять реального владельца/клиентов и не повторять 315 тестов на production. Canary создан после M41, поэтому подтверждает выдачу Trial; email delivery/confirmation flow требует отдельной реальной проверки, admin-confirmed fixture её не заменяет. Старые чужие активные sessions не завершать массово.
6. **Vercel без alias.** Создать готовый production deployment из проверенного prebuilt каталога с --prebuilt --prod --skip-domain, без --verify (эта опция CLI может создать bypass secret). Это будущее действие, сейчас выполнялся только --dry. Проверить preview/deployment URL и canary без смены основного адреса; HTTPS/cache/assets/referral/privacy/recovery routes. Если кандидат не прошёл — держать gate, исправить/выбрать совместимый M41 bundle.
7. **Основной адрес/PWA.** После server/candidate PASS отдельным promote назначить существующий production alias. Canary и согласованные idle PWA обновляются явно на том же origin. Проверить buildId 6dacdab2-daff-4f0f-a717-3ecdf4a92bb8, Auth/историю/черновики/новое сохранение. Ошибка или обнаруженный старый dirty tab — STOP, без storage clear/force update.
8. **Baseline и открытие.** Удалить только свои canary записи/аккаунт, отозвать canary допуск. Сделать пригодный encrypted M41 baseline включая coachflow_private и сверить manifest/TOC/decryption. Открыть API через no-op/reset/проверки; после обычного успешного сохранения/чтения восстановить ровно прежний signup flag и Confirm email. Проверить settings, monitor errors/409/403/locks. Очистить временный gate только после cache convergence; при сомнении оставить no-op.
9. **APK/Telegram.** Повторно проверить v10 hash/certificate и live41 API; передать пользователям только APK/инструкцию/SHA. OTA не публиковать. Telegram — отдельное разрешение после postflight. Физический Android не объявлять проверенным.

## Ошибка и восстановление

- До COMMIT: подтвердить полный rollback M35, оставить старый Vercel, восстановить точные signup/gate настройки только после проверки. Не менять main alias на новый frontend, зависящий от M41.
- После backend COMMIT: удерживать gate и signup off. Выбирать совместимый M41 frontend/forward fix, не возвращать старый SELECT-star web и не ослаблять права. Не повторять миграции или начисления вслепую.
- При повреждении данных: отдельное решение по restore целого согласованного Auth/public/coachflow_private/ledger snapshot с оценкой RPO. Предпочитать M41 baseline. Не восстанавливать wallet отдельно от reward ledger, не replay signup/referral hooks.
- M35 downgrade после закрепления нового server contract — не квалифицированный автоматический rollback; нужен отдельный согласованный compatible-client план. Не удалять browser storage для обхода pin.
- При сбое PWA с dirty state оставить вкладку/локальные данные, не принимать исчезновение формы за успешный save. Восстановление/экспорт конкретного старого memory-only draft — отдельная процедура до перезапуска.

## Короткий GO/NO-GO и подтверждения владельца

GO для переключения только когда одновременно выполнено:

- [ ] Фраза восстановления сохранена отдельно от ПК и USB; подтверждение без самой фразы.
- [ ] Выбраны дата/время окна, все известные старые PWA Saved/finished/idle; нет неразобранных офлайн черновиков.
- [ ] Разрешён commit/push выбранного комплекта, затем exact revision/hash повторно зафиксирован; auto-deploy выключен.
- [ ] Разрешены временные production signup/API gate, свежий READ ONLY backup (и при необходимости краткий служебный SQL доступ), M36–M41 и один canary с адресной очисткой.
- [ ] Разрешены Vercel staged deployment и последующий promote после PASS. Выбран проверенный prebuilt либо отдельно квалифицированы cloud ENV.
- [ ] После server/PWA postflight отдельно разрешено размещение APK в Telegram. OTA остаётся выключенным.

Сейчас эти подтверждения не получены. Никакие production изменения данным этапом не выполнены.

Без физического Android остаются installation/first launch, реальный WebView/Auth persistence, клавиатура/back, OEM background/process killing и работа на устройстве. Криптографическая подпись, static compatibility и серверные проверки этих рисков не заменяют. Это не препятствует выполненной локальной подготовке; для широкого распространения разумен сначала ограниченный круг с честным статусом device smoke NOT RUN. Физический iPhone PWA также не проверен; удалять установленную PWA для проверки нельзя.

Финальные node syntax checks, git diff --check и целевая проверка 48 Git-кандидатов на приватные файлы/литеральные ключи PASS. Это не исчерпывающий security audit; commit/push не выполнялись.

Полные машинные результаты: output/final-release-preparation-20261028/summary.json. Production, Vercel alias, APK/OTA distribution и Git не менялись.
