> Обновление M42, 29.10.2026: актуальные результаты — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Ниже сохранены исходные результаты глубокого аудита до реализации M42; прежние формулировки «proposal» / «APK не пересобран» относятся к тому этапу. Production не изменён.

# Подтверждённые находки

Evidence: output/stabilization-20261029. PASS воспроизведения дефекта не означает, что production-дефект исправлен.

## CF-AUD-001 — P1: Копирование закоммичено, но упражнения не отображаются

- Файл: src/components/ProgressionView.tsx:1418.
- Сценарий: Пустая тренировка → повторить предыдущую; mounted guard игнорирует refetch.
- Доказательства/регрессия: before.json: UI FAIL при сохранённом плане; после fix 12 React PASS и production DB readback.
- Последствие: Копирование закоммичено, но упражнения не отображаются.
- Статус: Первоначальный fix опубликован. Дополнительный recovery только локально.
- Миграция: Нет.
- Production: initial copy fix опубликован.

## CF-AUD-002 — P1: Auth сбрасывает referral register на login

- Файл: src/App.tsx:200.
- Сценарий: Открыть /r/CODE без сессии; INITIAL_SESSION повторяет anonymous identity.
- Доказательства/регрессия: HTTPS Chromium подтвердил; local before true→false, after true→true.
- Последствие: Auth сбрасывает referral register на login.
- Статус: Локально исправлено: не сбрасывать форму при той же identity.
- Миграция: Нет.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-003 — P1: Кэш плана выдаётся другой сессии

- Файл: src/lib/previousWorkoutCopy.ts:58.
- Сценарий: A читает ID, затем B запрашивает тот же ID до TTL.
- Доказательства/регрессия: Actual service before вернул A-план B; after 4 PASS, включая поздний ответ.
- Последствие: Кэш плана выдаётся другой сессии.
- Статус: Локально: trainer/generation key, eviction и guard ответа.
- Миграция: Нет.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-004 — P1: Полный recovery URL в диагностике и feedback

- Файл: src/lib/supabase.ts:192.
- Сценарий: Ошибка reset или feedback при URL с query/hash токеном.
- Доказательства/регрессия: Исходный href; regression проверяет удаление URL и raw error object.
- Последствие: Полный recovery URL в диагностике и feedback.
- Статус: Локально: status/code и origin+pathname. Старые feedback rows не изменены.
- Миграция: Нет.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-005 — P1: Critical advisory в native SDK APK v10

- Файл: package.json:62.
- Сценарий: Capacitor 8.4.1 входит в affected range GHSA-rvm3-566m-v7fv.
- Доказательства/регрессия: npm audit + официальный Ionic advisory. Эксплуатация CoachFlow НЕ доказана.
- Последствие: Critical advisory в native SDK APK v10.
- Статус: Локально SDK 8.4.3; существующий APK не пересобран.
- Миграция: Нет.
- Production: v10 не распространять; эксплуатация не установлена.

## CF-AUD-006 — P1: Set INSERT и metadata неатомарны

- Файл: src/lib/workoutService.ts:140.
- Сценарий: Отказ второго запроса после успешного INSERT.
- Доказательства/регрессия: M41 native PG: 3 set при prescribed_sets=2, caller получил отказ.
- Последствие: Set INSERT и metadata неатомарны.
- Статус: M42 append proposal локально проверен; frontend не переведён.
- Миграция: Нужны M42 и отдельное согласование.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-007 — P1: Full save фиксируется частично

- Файл: src/lib/workoutService.ts:104.
- Сценарий: Первый set UPDATE commit, второй запрос отклонён.
- Доказательства/регрессия: Actual service + PG: первый вес изменён, второй прежний.
- Последствие: Full save фиксируется частично.
- Статус: Atomic batch proposal проверен локально; production всё ещё M41.
- Миграция: M42 + клиентский контракт.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-008 — P1: Старая вкладка перезаписывает новые значения

- Файл: src/components/ProgressionView.tsx:1621.
- Сценарий: A прочитал 80; B сохранил 99; A отправил старый full snapshot.
- Доказательства/регрессия: Actual service в PG: снова 80; proposed expected-value batch выдаёт PT409 с rollback.
- Последствие: Старая вкладка перезаписывает новые значения.
- Статус: M42 proposal; baseline/legacy direct writes ещё требуют интеграции.
- Миграция: M42 + coordinated rollout.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-009 — P1: Восстановленный draft теряет optimistic version

- Файл: src/components/WorkoutBuilder.tsx:79.
- Сценарий: Вернуться к existing workout через initialDraft, сохранить.
- Доказательства/регрессия: Actual React main: expectedUpdatedAt потерян; local сохраняет.
- Последствие: Восстановленный draft теряет optimistic version.
- Статус: Локально: original version в draft; legacy draft без неё не перезаписывает БД.
- Миграция: Нет.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-010 — P1: Пустой dirty recovery скрывает серверный план

- Файл: src/components/ProgressionView.tsx:576.
- Сценарий: Copy commit успешен, readback потерян; reopened draft пуст.
- Доказательства/регрессия: 12 copy checks: read failure, recovery без replay RPC, архив исходного snapshot.
- Последствие: Пустой dirty recovery скрывает серверный план.
- Статус: Локально: explicit confirmation, archive, fresh server readback.
- Миграция: Нет.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-011 — P1: SMTP блокирует новых пользователей

- Файл: src/components/RegisterScreen.tsx:1.
- Сценарий: Production signup с Confirm email: observed HTTP429.
- Доказательства/регрессия: Auth config: SMTP=false, quota=2/hour, Confirm email=true.
- Последствие: SMTP блокирует новых пользователей.
- Статус: Инфраструктурно не исправлено: нужен SMTP владельца; сообщение локально исправлено.
- Миграция: Нет; настройка SMTP.
- Production: текущий блокер email signup.

## CF-AUD-012 — P1: RAM-only draft теряется при новом монтаже

- Файл: src/lib/builderDraftRecovery.ts:3.
- Сценарий: Несохранённый builder → свежий component без initialDraft.
- Доказательства/регрессия: Main baseline freshMount=false; local=true; version/identity/quota/clear tests.
- Последствие: RAM-only draft теряется при новом монтаже.
- Статус: Локально persistent trainer/context draft. Реальное OS eviction НЕ выполнялось.
- Миграция: Нет.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-013 — P2: Ошибка истории выглядит пустой историей

- Файл: src/lib/hooks.ts:77.
- Сценарий: workouts возвращает data=null,error; старый hook успешно возвращает [].
- Доказательства/регрессия: Actual query callback test теперь отвергает 503.
- Последствие: Ошибка истории выглядит пустой историей.
- Статус: Локально throw error, cached data, alert и retry в ClientProfile.
- Миграция: Нет.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## CF-AUD-014 — P2: Большой общий JS увеличивает холодный старт

- Файл: src/mountApp.tsx:4.
- Сценарий: Загрузка App на слабом CPU/сети.
- Доказательства/регрессия: Published ~829 KB raw; local ~891 KB/~245 KB gzip; build warning.
- Последствие: Большой общий JS увеличивает холодный старт.
- Статус: Подтверждён размер, влияние на iPhone не измерено; lazy split отложен до профилирования.
- Миграция: Нет.
- Production: аудиторский fix не публиковался; исходное поведение остаётся в published code.

## Гипотезы, не объявленные ошибками

Не измерены p95 на тысячах клиентов и max_rows усечение непагинированного roster. Реальный WebView exploit, iOS eviction и мобильная нестабильная радиосеть не тестировались. Отсутствие наблюдавшейся атаки не доказывает безопасность SDK.
