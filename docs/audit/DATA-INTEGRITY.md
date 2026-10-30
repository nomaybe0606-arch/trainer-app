> Обновление M42, 29.10.2026: актуальные результаты — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Ниже сохранены исходные результаты глубокого аудита до реализации M42; прежние формулировки «proposal» / «APK не пересобран» относятся к тому этапу. Production не изменён.

# Сохранение данных

Copy display fix опубликован. Однако M41 full-save значений не является одной транзакцией и не имеет expected-value защиты от старой вкладки. Не объявлять эти проблемы устранёнными в production.

## Что реально выполнено

- Production actual Auth/PostgREST/React: только owned synthetic accounts, client/workout/sets; copy и независимый DB readback (один exercise/один set), Auth после обычной перезагрузки. Только эти fixtures удалены по UUID/tag.
- Native loopback PG с M1–M41: 11 новых probes. Воспроизведены partial append/full save и stale overwrite. M42 proposal проверяет idempotent append, one-success/one-PT409 race, foreign ID отказ, null inputs, valid batch, rollback при metadata failure и stale batch.
- Реальный SERIALIZABLE PostgreSQL конфликт сохранил SQLSTATE40001; не подменён PT409.
- Actual Chromium+React+отдельная PostgreSQL fixture HTTP adapter: быстрые 15/60/100/120/12.5, delayed/rejected writes, focus/refetch, history isolation, replacement lost response и read-only recovery. Этот адаптер не имитирует Supabase Auth/RLS — hosted RLS проверен отдельно.
- 25 React autosave checks: группы/workout IDs, pending/drain, окончание одного участника, late confirmations, dirty note, ошибка полного readback.
- 12 copy checks: отказ записи/readback, поздний ответ, архив и explicit recovery без повторного structural RPC.
- Builder main baseline: fresh mount теряет draft и version; локальный mount восстанавливает оба. Проверены trainer scope, quota failure, clear.

## Матрица

| Сценарий | Результат / граница |
|---|---|
| Сеть пропала при save | fault injection actual handler; dirty остаётся, ложного Saved нет |
| Сеть вернулась | explicit retry PASS; реальный Wi-Fi handover iPhone NOT RUN |
| Быстрый ввод / delayed reply / смена workout | Chromium/React + SQL readback PASS |
| Две вкладки | M41 stale overwrite воспроизведён; M42 conflict rollback только локально |
| 401/403 | hosted foreign IDs/raw wallet/color RLS; draft access-error retention |
| 409 vs 40001 | принятый hosted M41 HTTP409; текущий local PT409 и настоящий serialization40001 раздельно |
| Finish при pending | drain и revision guards PASS; несколько HTTP updates всё ещё не одна transaction |
| Повтор structural request | M40/M41 replacement сохраняет IDs; M42 append nonce idempotent локально |
| PWA выгружена | fresh component recovery PASS; OS kill/storage purge NOT RUN |
| Frontend update | guards dirty/pending/active/recovery; никаких forced clear/reload |
| Старый draft vs сервер | version builder сохраняется; stale full-values save остаётся CF-AUD-008 |

## Границы M42

supabase/proposals/M42_atomic_workout_writes.sql находится вне canonical migrations и ledger. SECURITY INVOKER сохраняет RLS. Это предложение двух RPC, а не завершённая migration всех reorder/template/structure цепочек. Frontend пока продолжает M41 contract. Перед внедрением нужны baseline из последнего подтверждения, operation IDs, единый parent/account/child lock order и контроль direct legacy writes. Не применять без отдельного согласования.

Локальный recovery пустого плана не удаляет черновик: read → явное согласие → архив исходного snapshot → fresh readback → Saved. Кнопка ещё не опубликована. Конструктор восстанавливается при открытии того же trainer/context; discoverability всех брошенных контекстов и реальное OS eviction требуют iPhone проверки. Даже persistent draft не гарантирует сохранность при пользовательском удалении storage.
