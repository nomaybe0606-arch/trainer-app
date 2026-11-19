# CoachFlow: рабочая директория и создание тренировки из карточки клиента

Проверено 19 ноября 2026 года. Единственная директория для дальнейших изменений: **`C:\Dev\project`**, продуктовый код — **`src/`**.

| Директория | Назначение | Git HEAD |
|---|---|---|
| `C:\Dev\coachflow-pwa-production` | Старый связанный worktree, кандидат безопасного обновления PWA от 09.10.2026 | `release/pwa-production-candidate`, `5d68937` |
| `C:\Dev\coachflow-pwa-release` | Старый связанный worktree, проверка сохранений и Preview-диагностики PWA от 09.10.2026 | `release/pwa-save-safety`, `343bab7` |
| `C:\Dev\project` | Основной репозиторий, общий React/Vite-код веба/PWA и Android Capacitor, актуальная история M43 | `main`, `05704fd731681a4e70215bce52aef6add13ec1e4` |

Все три директории относятся к одному репозиторию `https://github.com/nomaybe0606-arch/trainer-app.git`. Это подтверждено `git worktree list`, ссылками `.git` и remote. Прямой read-only `git ls-remote origin refs/heads/main` подтвердил точное совпадение GitHub main с локальным HEAD. Fetch, checkout, commit, staging и push не выполнялись. Обнаруженные до начала работы локальные изменения сохранены; особенно в `workoutService.ts` оставлена существующая локальная диагностика.

`package.json` собирает `src/` через Vite в `dist/`. Корневой Capacitor-конфиг использует этот же `dist/` по умолчанию; `COACHFLOW_ANDROID_WEB_DIR` может выбрать отдельный релизный каталог. Android-код и Gradle находятся в `project/android/`; в двух старых PWA worktree Android-проекта нет. Корневой production application ID — `com.coachflow.app`.

В `.env` выбран Supabase `hcmkxgdavtxeeekvucis`; итоговый локальный `dist` также содержит только этот Supabase origin. Ключи в отчёт не включены. История M43 и связь Vercel production с этим репозиторием/main подтверждены локальными релизными материалами: `docs/audit/M43-PRODUCTION-RESULT-20261030.md` и `docs/production-switch-checkpoints-20261029.md`. Последний отчёт M43 фиксирует frontend `c350e29f-e465-4fd3-9202-38883cf29dad`, исходный release commit `fdf27a8c39cb0c73cc81bb586ecb077a23349a16` и deployment `dpl_CkJ7gJWPTwAgpGutCd6c1k4ZbMh3`. Это исторические сведения: свежую сверку Vercel API/build ID выполнить не удалось из-за сетевой ошибки публичного GET. Живая схема Supabase повторно не читалась и не изменялась.

В `vercel.json` **`git.deploymentEnabled.main=false`**. Изменения из `project` становятся доступными в вебе и установленной PWA после отдельной публикации веб-сборки и штатного обновления PWA. Для новой APK нужен отдельный production build/sync/package из того же исходника. Уже установленный APK не меняется от изменения `src/` или push.

Текущие сгенерированные Android assets относятся к **Test**: `com.coachflow.app.test`, `coachflow-test`, Supabase `njoazsdgeehxvaieyodw`, webDir `output/android-ota/web/referrals-final-20261025`. Они не пересобирались и не синхронизировались. Перед будущим согласованным выпуском APK необходимо выбрать production-профиль и свежую сборку из `project`; упаковывать существующие Test assets как production нельзя. `check:android-pwa` проверил этот существующий Test bundle, а `npm run build` — новый production web bundle.

Большая кнопка «Новая тренировка» теперь создаёт обычную незавершённую тренировку текущего клиента на его текущий локальный календарный день. Клиент повторно не выбирается. После подтверждения открывается существующий `ProgressionView` с возвратом в карточку клиента. Обновляются существующие query-кэши тренировок клиента, дня/месяца дашборда и записей расписания. Кнопка «Создать» в пустом блоке «Следующая тренировка» по-прежнему только открывает `WorkoutBuilder`.

Переиспользованы `scheduleEmptyWorkout` из сценария записи на дашборде, `saveWorkoutPlan`, `mutate_workout_atomic`, `WorkoutEditSession`, журнал операций M42, штатные hooks/React Query, существующий редактор, упражнения и механизм изменения даты. В актуальном исходнике дашборд создаёт пустую запись с выбранными клиентом, датой и временем; эта же функция расширена для настоящего отсутствия времени. Отдельной модели/таблицы/RPC тренировок не добавлено.

В схеме M1–M43 поля раздельные: `scheduled_date date`, `scheduled_time time without time zone NULL`. `saveWorkoutPlan` передаёт `null`, RPC приводит его к SQL NULL, без подстановки `00:00`. Статус новой записи — `scheduled`, `completed_at` отсутствует. Реальное выполнение всех миграций на новой локальной PostgreSQL подтвердило эти значения и совместимость изменения даты/сохранения упражнений. **Миграция не требуется.** SQL-файлы миграций и серверные ограничения не менялись.

Двойное нажатие блокируется синхронным ref и disabled-состоянием кнопки. При известном offline запрос не отправляется, выводится сообщение о подключении. При потерянном ответе сохраняется существующий operation ID; повтор проверяет первоначальную операцию, включая случай повторного открытия карточки и смены календарного дня. Подтверждённо отклонённая сервером операция не закрепляет старую дату после восстановления доступа. Успешная новая операция не объединяется с другой тренировкой без времени.

| Проверка | Результат |
|---|---|
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run lint` | PASS |
| `npm.cmd run build` | PASS; стандартное предупреждение Vite о размере чанков |
| `node scripts/check-client-quick-workout.mjs` | 16 PASS: настоящие React-компоненты карточки/дашборда, hooks/service/session, подставной backend |
| `node scripts/run-client-quick-workout-db.mjs` | 71 PASS: все M1–M43 на новом loopback PostgreSQL, SQL NULL, упражнения, дата, replay, CAS, RLS, история, Trial/Free/Pro/grace |
| `check-m42-session` | 38 PASS: журнал, повтор, неопределённый исход, ошибки хранилища, изоляция |
| `check-m42-copy-react` | 12 PASS: копирование в пустой редактор и сохранение упражнений |
| `check-m42-autosave-react` | 27 PASS: автосохранение, ошибки, завершение, повторное открытие |
| `check-builder-draft-version-react` | PASS |
| `check-exercise-history` | 23 сценария PASS |
| `check-workout-state`, `check-parallel-workout-groups`, `check-session-isolation` | PASS |
| `check-pro-trial-ui-model`, `check-pro-personalization` | PASS |
| `check-android-pwa` | PASS для существующего Test native bundle; устройство не подключалось |

UI-тест включает дату на границе UTC/локального дня, смену даты через настоящий календарь карточки, появление на новом дне дашборда, offline, двойное нажатие, потерянный ответ, remount, серверный отказ и прежнее планирование со временем. Тестовый backend не заменяет проверку на физическом телефоне. Реальный редактор дополнительно покрыт существующими React-регрессиями; SQL-контракт — локальным PostgreSQL. CRUD в рабочей базе и приёмка установленной iPhone PWA/Android APK не выполнялись.

Результаты сохранены в `output/client-quick-workout-20261119/` и существующих каталогах локальных regression checks. Созданный PostgreSQL остановлен, его тестовые файлы сохранены. Исходные папки не удалялись и не переносились. Production, Supabase, APK/OTA, Git refs/index и публикация не изменялись.

Изменения этой задачи: `src/components/ClientProfile.tsx`, небольшое расширение `src/lib/workoutService.ts`, SQL-регрессии в `scripts/lib/m42Additional.mjs`, новые `scripts/check-client-quick-workout.mjs`, `scripts/run-client-quick-workout-db.mjs` и этот отчёт.
