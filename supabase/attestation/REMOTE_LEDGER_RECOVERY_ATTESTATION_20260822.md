# Remote Ledger Recovery Attestation — hosted disposable rehearsal

Дата завершения: **2026-08-22**  
Статус: **PASS — rehearsal complete; production unchanged**

## Решение

Hosted disposable rehearsal подтверждает пригодность reviewed
metadata-only recovery-процедуры для восстановления первых 28 migration
versions вплоть до 20260812120000. Rehearsal не является разрешением на
production repair и не разрешает применение pending migration
20260813120000.

## Target isolation

- Новый disposable Supabase project, PostgreSQL 17.
- Production backup, clone, data, Auth identities и credentials не
  использовались.
- Git integration отсутствовала.
- CLI lab не была linked и не содержала project marker.
- Использовался explicit disposable Session pooler URL.
- SHA-256 disposable project ref:
  5b5101b40dca54995ca3ee01db71f457f63573dd633acc3c62735f87ed7c1aaf.
- Hash не совпал с production project-ref hash из accepted baseline.
- Production Supabase не изменялась.

## Построенный synthetic baseline

| Этап | Ledger | Auth | System exercises | System Smith | Synthetic Smith | Templates | Children |
|---|---:|---:|---:|---:|---:|---:|---:|
| Clean project | absent | 0 | 0 | 0 | 0 | 0 | 0 |
| Migrations 1–23 bundle | absent | 0 | 35 | 0 | 0 | 7 | 24 |
| Smith fixture | absent | 1 | 35 | 0 | 1 | 7 | 24 |
| Migrations 24–28 bundle | absent | 1 | 293 | 0 | 1 | 7 | 24 |

Synthetic Smith collision воспроизвёл принятую data-dependent exception:
trainer-owned custom «Приседания в Смите» помешал migration 24 вставить
system seed 33333333-3333-4333-8333-000000000072. Fixture не изменял
auth.users напрямую.

## Metadata recovery

1. BEFORE snapshot был снят при физически отсутствующем ledger.
2. Canary reverted для 20260813120000 создал пустую каноническую ledger
   relation и не применил migration SQL.
3. Первые 28 versions были добавлены по одной официальной командой migration
   repair со статусом applied.
4. После каждой записи migration list подтверждал точный remote prefix.
5. AFTER snapshot содержит ровно первые 28 versions, последняя —
   20260812120000.
6. Pending 20260813120000 отсутствует в remote ledger.

## Snapshot comparison

| Проверка | BEFORE | AFTER | Результат |
|---|---:|---:|---|
| Ledger rows | 0 | 28 | ожидаемое изменение |
| Sections 02–26 | exact baseline | exact baseline | идентичны |
| Tables/columns | 12 / 128 | 12 / 128 | идентично |
| Indexes | 36 | 36 | идентично |
| RLS policies | 18 | 18 | идентично |
| Functions | 5 | 5 | идентично |
| Triggers | 12 | 12 | идентично |
| Constraints | 39 | 39 | идентично |
| Extensions | 5 | 5 | идентично |
| System exercises | 293 | 293 | идентично |
| Global templates/children | 7 / 24 | 7 / 24 | идентично |
| ACL inventory | 152 | 152 | идентично |

Все table/auth row counts и fingerprints также совпали. Serialization context
совпал, поэтому полные row fingerprints сопоставимы.

## Pending migration proof

- Source SHA-256 migration 29:
  2abd683cb04a52087579c0e9e24e361c96c7b38e4a55a2e66bfae1dbc740a3f4.
- Финальный migration list: versions 1–28 Local/Remote;
  20260813120000 только Local.
- Финальный db push dry-run предложил только
  20260813120000_harden_global_content_rls.sql.
- Вывод dry-run явно сообщил, что migrations не будут pushed.
- Migration 29 не применялась.

Revision note 2026-08-22: после этой исторической фиксации pending migration 29
была явно пересмотрена для минимального WTE `exercise_id` fix. Новый SHA-256 —
`c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d`.
Аттестация recovery первых 28 versions остаётся действительной; pending-file
hash и dry-run evidence должны быть получены заново до Phase 1B approval.

## Диагностические отклонения

- Первый CLI apply baseline завершился client-side connection orchestration
  failure до Applying migration. Read-only server probes подтвердили
  отсутствие частичного эффекта. Baseline был создан transactional SQL Editor
  bundles.
- Первая canary-попытка с неверным disposable password завершилась
  authentication failure. Состояние ledger было независимо проверено до
  authenticated canary.
- Финальная automatic matrix assertion дала ложный Local mismatch: CLI
  обрамлял версии backticks, а parser их не удалял. Сохранённый output
  подтверждал корректную матрицу. Parser исправлен и покрыт local evidence
  gate.
- CLI transcript содержит mojibake для декоративного bullet в dry-run. Имя и
  14-digit version распознаются однозначно.

Ни одно отклонение не было устранено повторным blind write.

## Evidence

Полный обезличенный набор расположен в
[evidence/hosted_disposable_20260822](./evidence/hosted_disposable_20260822/README.md):

- 72 CLI lab artifacts;
- ledger-before-recovery-empty.csv;
- ledger-after-recovery-applied.csv;
- sql-editor-checkpoints.csv;
- evidence-manifest.json с SHA-256 каждого зафиксированного artifact.

Clear disposable ref, pooler host, DB URL, password, synthetic email и Auth UUID
в committed evidence отсутствуют.

Все 72 CLI artifacts перенесены из временной lab и затем обезличены. Исходные
browser-download snapshot CSV не были найдены на диске; committed BEFORE/AFTER
являются точной транскрипцией полных CSV results, переданных оператором в этой
review-сессии. SQL Editor checkpoints являются нормализованной сводкой
подтверждённых result rows. Evidence manifest закрепляет bytes именно этих
committed представлений.

## Ограничение вывода

Rehearsal доказывает поведение reviewed процесса на отдельном hosted project и
эквивалентном synthetic baseline. Он не доказывает target identity, backup
готовность или отсутствие нового drift на production в момент будущей
операции. Эти проверки должны быть повторены непосредственно перед отдельно
разрешённым production recovery.

## Итоговые запреты

- Не применять эту attestation как автоматическое разрешение production
  repair.
- Не выполнять production db push вместе с ledger recovery.
- Не применять 20260813120000 до отдельного Phase 1B approval.
- Не изменять ACL debt, constraints, RPC или Smith seed в Phase 1B.
- Не удалять disposable project до принятия evidence.
