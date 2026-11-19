# CoachFlow — подготовка релиза пяти этапов и M44

Работа ведётся только в `C:\Dev\project`. Production migration/deployment, commit/push и Android APK запрещены на этом шаге и не выполнялись. Пользовательская версия v1.0 сохранена.

## Состояние подготовки

Базовый HEAD и GitHub main: `05704fd731681a4e70215bce52aef6add13ec1e4`; ветка `main`, remote `https://github.com/nomaybe0606-arch/trainer-app.git`. Рабочая копия содержит пять этапов и независимые изменения мониторинга/SMTP/старого релизного tooling. Независимые изменения сохраняются локально и исключаются из выбранного release patch.

Production Supabase `hcmkxgdavtxeeekvucis` (`coachFlow`) — ACTIVE_HEALTHY, подтверждён точный ledger M1–M43. Публичный frontend `https://trainer-app-umber.vercel.app` имеет build ID `0acf2132-db0a-4c91-a43c-3d22e308acdc`, использует production Supabase и M43 RPC, поддержки M44 в опубликованном bundle нет.

Test `njoazsdgeehxvaieyodw` (`DELETE-ME-CoachFlow`) — **INACTIVE**. Его текущая схема не подтверждена, backup Test и hosted миграция M44 не выполнялись. Среда не возобновлялась автоматически. Сначала нужно активировать Test, затем заново проверить имя/ref/health, ledger, определения функций, резервную копию и только после этого применять M44 к Test.

Read-only Vercel API с имеющимися credentials возвращает **HTTP403**. Текущий облачный target и значения environment variables таким способом не подтверждены. Дополнительная попытка browser fallback также остановилась: browser access host недоступен. Репозиторий `vercel.json` сохраняет отключённый automatic deployment для main; этот файл не менялся. Перед release нужно восстановить доступ к проекту `prj_BhQKEUaYGOYau3H3GHG4uXuD5lZE` (`trainer-app`) и проверить target/environment. Локальный candidate собирается из явных проверенных production public env и не полагается на недоступные remote env.

## M44 и совместимость

Канонический файл: `supabase/migrations/20261119120000_exercise_measurements.sql`. Его версия — 20261119120000, порядковый номер — M44. Предложение `supabase/proposals/exercise-measurements-20261119/M44.sql` сохраняется для standalone local rehearsal. Они генерируются одним скриптом; канонический файл без внутреннего BEGIN/COMMIT, чтобы SQL и ledger можно было зафиксировать общей транзакцией. В production следует применять только одну каноническую M44, никогда весь manual bundle поверх существующей базы.

При release review воспроизведён дефект исходного кандидата: M43 writer мог заменить новый `NULL`-вес на ноль в kg/reps-тренировке. Новый регрессионный тест упал на исходном SQL. Исправление касается только локального кандидата: защита старых writers включает NULL-load и destination; legacy создание без назначенного веса сохраняет старое значение 0, а measurement-aware клиент сохраняет настоящее NULL. Старые записи не переписываются. Существующий запрет слияния в заполненный слот сохраняется.

Вес остаётся numeric в кг; смена kg/lb изменяет единицу экземпляра. Seconds — отдельное numeric поле, reps/time не конвертируются. M43 defaults kg/reps сохраняют старые шаблоны и историю. Используется существующий mutate_workout_atomic, M43 grace, parent locks, version CAS и operation nonce. ACL/RLS не ослабляются, private helper недоступен клиенту. Все **66** текущих production application-функций сопоставлены с локальной канонической цепочкой M43: совпали тела, effective EXECUTE для anon/authenticated, SECURITY DEFINER и search_path. В Supabase public RPC дополнительно имеют явный EXECUTE для доверенного service_role; CREATE OR REPLACE сохраняет этот ACL, ключ service_role в frontend не используется.

Текущие production-агрегаты: 203 тренировки, 920 упражнений, 2595 подходов, 184 строки шаблонов. Нечисловых/бесконечных весов — 0; признаков частично добавленных measurement-колонок — 0. Исторические результаты не преобразуются. SQL-кандидат до review, доказательство падения NULL/0-регрессии и исправленный SQL сохранены локально в `output/m44-release-20261119`.

После исправления M44 допускает порядок **схема → frontend**, пока в промежутке не созданы новые lb/time/NULL-load записи. На обычных старых тренировках M43 wire-контракт продолжает работать. Новые значения старый frontend отображать корректно не умеет; запись старым writer в них блокируется. Нельзя обещать полную совместимость произвольно долго открытой старой PWA или старой APK с новыми измерениями. Нужна согласованная приёмка обновления активными клиентами; если это нельзя обеспечить, включение новых измерений следует отложить до отдельного механизма контроля версии. Принудительно перезагружать несохранённые тренировки нельзя.

Защита старых writers сохраняет исходные новые данные, но не обучает старый интерфейс читать/копировать seconds и единицы. После появления расширенных записей старый frontend не является безопасной целью rollback; обновление активных клиентов — реальный release gate, а не обещание полной обратной совместимости.

## Набор Git и изолированный candidate

Точный список **74 файлов** записан в `release/coachflow-five-stage-20261119.json` (`releaseFiles`) и машинный `output/m44-release-20261119/candidate.json` (SHA256 каждого выбранного файла). `scripts/prepare-five-stage-release.mjs` создал новый source внутри output из HEAD и выбранных изменений, не переключая worktree и не изменяя основной index.

Исключены Sentry/package-lock/package изменения, startup/Auth/referrals/feedback monitoring, SMTP-документы, старые APK/release-скрипты и сгенерированные attestation-файлы. В двух смешанных файлах (`workoutService.ts`, `exerciseHistoryService.ts`) в candidate удалены только независимые импорты/вызовы diagnostics; сами рабочие файлы не перезаписывались. Пять этапов и их тесты сохранены. Подготовлен применимый к HEAD `reviewed-release.patch`; commit/push не выполнялись. Для будущего staging нужен именно этот patch/выбор hunks, а не `git add .` и не копирование целых смешанных файлов из dirty workspace.

Предлагаемое сообщение коммита:

```text
feat: ship five CoachFlow workout improvements with M44 measurements

Reuse client quick-create, improve editor scrolling and numeric input,
add per-exercise weight units and timed sets through the existing CAS RPC,
and preview calendar days without extra per-hold requests.
Preserve M43 compatibility and guard legacy writers on advanced values.
```

## Проверки

**33 набора проверок PASS** на выбранном изолированном source; FAIL0. Результаты и точные asset hashes записаны в `output/m44-release-20261119/verification.json` и `candidate.json`. Source: `output/m44-release-20261119/candidate-1795118617759/source`, build ID `b5fc5648-fb81-4eab-a24b-2a981863cfcf`. Результаты отделены от полного dirty workspace: независимый monitoring не входит в этот bundle. Native configuration идентична HEAD; APK не собирался.

| Проверка на release source | Итог |
|---|---|
| Typecheck app/node, lint, build | PASS |
| Канонический каталог, manual bundle, RLS conventions, M44 generator | PASS, 44 миграции; M1–M43 не изменены |
| Новая локальная PostgreSQL: M1–M43 → M44 | **126 PASS**: SQL+ledger atomic commit/rollback, старые данные/шаблоны/RLS/ACL, canonical kg, seconds, CAS/replay, snapshot, копирование, nullable load, legacy writers, Free/Trial/Pro/grace |
| Quick create | 16 PASS |
| Viewport / ввод / input layout / длинная прокрутка | 20 / 27 / 216 / 128 PASS |
| Measurements model / реальные редакторы | 24 / 25 PASS |
| Calendar model / Dashboard / Chromium | 52 / 45 / 509 PASS |
| Session / autosave / copy / conflict / builder draft | 38 / 29 / 12 / 9 PASS, builder draft PASS |
| История / параллельные тренировки / тарифы / рефералы | PASS |
| PWA build info / resume / safe restart | PASS, v1.0 сохранена, Auth/drafts не очищаются |
| Native OTA/controller/React guards | PASS на mocks/локальном runtime; реальная APK не собиралась |
| Exact source hashes, release credential-pattern scan | PASS: 74 файла, 0 credential-pattern matches |
| Production public key | Publishable key принят production Auth GET200; приватных ключей в сборке нет |

Статическая production-сборка содержит только ref `hcmkxgdavtxeeekvucis`, не содержит Test ref `njoazsdgeehxvaieyodw`, sb_secret/sbp credentials, privileged JWT или Sentry SDK. Из окружения перед сборкой удалены все унаследованные VITE-переменные, затем заданы только проверенные production public URL/key/profile/provider и bridge=false. `.env`, output, signing keys, APK и временные артефакты в Git-набор не включаются.

Главный JS chunk — **950923 байта**, gzip **264214 байт**. Дополнительные JS: 11448, 1613, 842 байта. Всего 13 статических файлов; Vite предупреждает о чанке >500kB. Сборка успешна, это не ошибка release; масштабный code splitting в задачу не добавлялся. Отдельный Sentry-chunk dirty workspace исключён.

Во время проверки исправлены тестовые предпосылки чистой копии: mkdir собственного output для builder-fixture, ожидание отсутствия reload-кнопки на progression вместо disabled-кнопки, проверка нового последнего номера M44 при сохранении M43 на позиции 43. Для двух Chromium fixtures ограничено ожидание Browser.close: ранее все 509 проверок прошли, но Node завершался с unsettled top-level await после закрытия socket. Ни одна продуктовая проверка не была отключена.

Hosted Test-миграция и реальные Auth/PostgREST measurement-тесты **НЕ ВЫПОЛНЕНЫ** из-за INACTIVE Test. Локальный PostgreSQL использует synthetic Auth и loopback, не production credentials. Локальные процессы остановлены, файлы сохранены. Физический iPhone/Android не проверялся; это остаётся обязательной ручной приёмкой, а не заявленным PASS.

## Порядок будущего production-релиза

До подтверждения все действия ниже — план, не исполнение.

1. Возобновить Test и подтвердить именно ref `njoazsdgeehxvaieyodw`, ACTIVE_HEALTHY, точные M1–M43 и ожидаемые функции/ACL/RLS. Если есть drift/частично применённая M44 — остановиться. Сделать зашифрованный backup важных Test-данных и определений, проверить расшифровку/restore. Применить каноническую M44 и ledger 20261119120000 в одной транзакции; проверить сохранность прежних строк и выполнить реальные Auth/PostgREST integration/recovery/concurrency тесты. До этого production NO-GO.
2. Восстановить read access Vercel, проверить project/team/current target, main auto-deploy disabled, production URL/key/profile, public routes/cache. Для поведенческой проверки Test подготовить отдельную Test-сборку с Test public key/ref; production credentials для этого не использовать. Production candidate проверять как отдельный pinned prebuilt artifact, не переназначая production-домен. Сам push не должен запускать production.
3. После отдельного подтверждения подготовленного exact patch выполнить commit/push. Проверить итоговый SHA и что в нём нет исключённых изменений/секретов. Без отдельного подтверждения эти действия не выполняются.
4. Перед production-окном согласовать сохранение/завершение активных тренировок, отсутствие pending writes. Создать свежий зашифрованный production backup (public/private/Auth/ledger/catalog/ACL; Storage отдельно, если есть объекты), проверить readback/checksum и восстановление на отдельной изолированной базе. Сохранить текущий Vercel target/assets и конфигурацию. Старый архив от октября не считать свежей резервной копией этого выпуска.
5. В коротком согласованном окне приостановить новые записи штатным проверенным maintenance-механизмом, дождаться завершения in-flight операций; не удалять local drafts/сессии. Повторить production identity, точный ledger43, baseline functions/policies, отсутствие M44/частичных колонок, activity и хеш согласованного SQL.
6. Применить **только** каноническую M44 через закреплённое production-подключение с отдельным подтверждением. В общей транзакции: lock_timeout 5s, statement_timeout 60s, SQL M44, INSERT ledger 20261119120000, COMMIT. При timeout/error — rollback; неизвестный исход сначала проверить по ledger/catalog, не повторять вслепую.
7. Проверить ledger44, schema/defaults, capability RPC, mutate signature/security/search_path/ACL, неизменность M43 grace/RLS, исторические строки и шаблоны. Raw set writes и private helper должны оставаться закрыты. На production не создавать чужие/массовые тестовые записи; поведенческие тесты предварительно выполнить на Test.
8. Переназначить production-domain только на заранее проверенный совместимый frontend того же согласованного source/asset digest. Проверить app-version/build ID, Supabase ref, Auth routes, кэш и отсутствие Test URLs/privileged keys. Убедиться, что активные PWA приняли безопасное обновление перед новыми измерениями. Снять окно только после smoke; отдельно проверить реальный iPhone PWA.
9. Проверить все пять сценариев после обновления: quick create с NULL time, низ редактора/клавиатура, Enter, lb/kg, seconds/reps с cancel/confirm, autosave/reopen/copy/history, calendar hold, тарифы. Android APK/OTA не публиковать: production-конфигурация и совместимость установленной оболочки требуют отдельного допуска.

## Восстановление

При ошибке до COMMIT миграция и ledger откатываются общей транзакцией. Если M44 уже committed, а новые значения ещё не создавались, оставить расширение схемы и временно сохранять прежний frontend/maintenance до исправления совместимого frontend. После появления time/lb/NULL-load не откатывать на старый интерфейс как будто он совместим; предпочтителен forward fix с M44. Не удалять duration/unit колонки и не конвертировать секунды в reps. Полное восстановление backup требует отдельного подтверждения, остановки writes, сохранения данных после cutover и плана их переноса: слепой restore теряет новые тренировки.

## Что остаётся согласовать

Production остаётся NO-GO до hosted Test-проверки, восстановления Vercel-доступа, свежего проверенного backup и ручной приёмки/плана обновления старых клиентов. Требуются отдельные подтверждения возобновления Test (если нужно менять его состояние), exact Git commit/push и production-окна с M44/deployment. Этот шаг не даёт разрешения на production или Android release.
