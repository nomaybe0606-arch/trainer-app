> Актуальный этап M41 завершён: Test M41,315 hosted checks PASS, production M35 без изменений. Прежний SQLSTATE blocker закрыт; публикация требует условий окна/backup/разрешений. [Итог M41](hosted-m41-results-20261028.md). Ниже — историческая остановка M40.

# CoachFlow — M40 hosted preflight,28октября2026

**Результат: STOP / production NO-GO.** По требованию владельца после подтверждённого серверного отказа дальнейшая регрессия остановлена. M40 применена только к DELETE-ME; production M35 не изменён.

| Пункт | Результат |
|---|---|
| Exact Test ledger/hash/restore-job preflight | PASS. До применения M39; stored M36–M39 побайтово совпадают с историческими файлами. Первое сравнение ошибочно использовало нормализованный M37 EOF; исправлен только проверочный скрипт |
| M40 на DELETE-ME | PASS. Одна транзакция, ledger40, SECURITY INVOKER/search_path и authenticated/anon/service ACL проверены |
| Исходные Test данные | PASS. После всех fixture cleanups29 исходных table/Auth digests совпадают с baseline; Auth1, временных схем0, active lock waits0 |
| Trial/Free/Pro real Auth/PostgREST/RLS | PASS239, public signup200,0blockers. 0–6clients,first3/fixedslots,Pro settings/history/grace3h/parallel,second sessions/concurrent limit/notifications,IDOR |
| M40 actual app SDK editor | FAIL. Обычное сохранение подходов и all-sets compatible replacement подтверждены. Конфликты устаревшего exercise/set/completion snapshot выполняются неприемлемо долго из-за server retry |
| Микроистория/полная реферальная регрессия на M40 | NOT RUN: не дошли после STOP. Не переносить сюда старые локальные/hosted PASS |
| Retained production backup/SQL restore proof | PASS. AES-GCM archive decrypt/SHA256 и прежние11 actual-copy SQL checks M35→M40 сохранены. Read-only текущие44Auth/public/ledger digests совпадают со snapshot 2026-10-28T17:33:55.946Z; проверено 2026-10-28T18:46:53.2311359Z. Перед реальным cutover всё равно нужна свежая проверка/копия |
| APK1.0.0v10 | Файл и SHA256 508817ad45d4203e4c7249e3b13607097873ffff0ffbaa8ec5cd47552c2bcb7c неизменны. Пересборки не было. Полная серверная совместимость не квалифицирована из-за blocker |

## Причина

Фактический Test PostgREST —14.5 (service-authorized OpenAPI GET200; anonymous root401 закономерен). M40 явно RAISE40001 на бизнес-конфликтах ожидаемой идентичности/состава подходов. Этот SQLSTATE означает serialization_failure, и PostgREST14 повторяет транзакцию. Наблюдались надолго незавершающиеся конфликтные HTTP-вызовы; этот дефект описан [официальной Supabase KB](https://supabase.com/kb/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions). Локальный прямой SQL-прогон его не обнаруживает.

Read-only inventory показал40001 также в actual save_workout_plan_atomic_m32_base/_m37_base,reschedule_workout_atomic_m32_base/_m37_base и replace_remaining_workout_sets_atomic_m32_base. Нужно исправить именно явные application expected-version/set conflicts, не глобально перехватывать настоящие serialization failures движка.

## Минимальное решение на согласование

1. Новая M41: неретраящийся PT409 для только явных бизнес-конфликтов, возвращающий HTTP409. Исторические M32–M40 не изменять.
2. Сохранить exact параметры/return types,RLS/ACL,блокировки и атомарность. Actual runtime M32 wrappers/bases менять только с проверкой текущих source hashes и сохранением остального тела. M41 в этом этапе НЕ создавалась и НЕ применялась.
3. Сначала отдельно разрешённый Test-only forward fix; проверить ограниченное время отказа, конкурентные/потерянные ответы и readback/recovery, затем полный hosted editor/microhistory/referral. В подготовленном тесте добавлен STOP-guard от повторного запуска известного40001случая.
4. Затем новая restore/API-репетиция и точный production pending-plan с согласованной M41. Прежний M36–M40 пакет пока нельзя считать пригодным к выпуску.
5. APK не содержит зависимости от буквального40001; сервис выбрасывает API error и UI сверяет результат. Поэтому исправление с сохранением RPC-контракта предварительно не требует пересборки, но это необходимо подтвердить повторным тестом. Текущий APK не публиковать.

## Очистка

Собственный зависший Node-тест остановлен адресно, другие процессы не трогались. Два editor-fixture аккаунта и их данные удалены. Первая попытка Auth cascade получила существующий FK-order отказ custom exercise→workout; очистка завершена в безопасном порядке только этих fixtures: workouts,clients,custom library,Auth. Функция удаления тренировок не менялась. Скопированные реальные production-данные в Test не загружались.

Исходный Test аккаунт сохранён. M40 остаётся применённой в Test; rollback миграции или ослабление защиты не делались. Production только read-only metadata; новых production аккаунтов/ролей/копий не создавали. Ни Vercel,ни APK/OTA,ни commit/push не выполнялись.

## Следующие действия

Нужно отдельное согласование подготовки и применения M41 только к DELETE-ME с повтором остановленных регрессий. До PASS не выполнять production migrations/deployment. После исправления: свежий backup→согласованная остановка web/PWA writers/signup→pending migration/postflight→M41 baseline backup→Vercel canary→безопасное PWA обновление без очистки storage→APK server-compatibility→отдельно разрешённая Telegram публикация. Старый единственный Samsung APK не является блокером этого плана.

Полный предыдущий план: [initial-production-rollout-20261028.md](initial-production-rollout-20261028.md), теперь требует forward fix и обновлённого pending-package. Физические Android/iPhone проверки по-прежнему NOT RUN.
