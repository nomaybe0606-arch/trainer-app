# Hosted disposable Migration Ledger Recovery rehearsal

Статус: **успешно выполнено 2026-08-22 на disposable Supabase project**.

Итоговая аттестация:
[REMOTE_LEDGER_RECOVERY_ATTESTATION_20260822.md](./REMOTE_LEDGER_RECOVERY_ATTESTATION_20260822.md).
Обезличенные доказательства:
[evidence/hosted_disposable_20260822](./evidence/hosted_disposable_20260822/README.md).

## Цель и границы

Rehearsal должен был доказать, что официальный **supabase migration repair**
способен восстановить историю первых 28 миграций как metadata-only, не
переигрывая их SQL. Использовался новый синтетический hosted project:

- PostgreSQL 17;
- без Git integration и production backup/clone;
- без production credentials, Auth users и application data;
- с отдельным Session pooler URL только disposable-проекта, переданным каждой
  CLI-команде через explicit `--db-url`;
- без supabase login, supabase link и project marker в CLI lab.

SHA-256 disposable project ref:
**5b5101b40dca54995ca3ee01db71f457f63573dd633acc3c62735f87ed7c1aaf**.
Он не совпал с production project-ref hash из baseline manifest. Clear ref,
pooler host, DB URL, password и synthetic Auth identity не коммитятся.

## Фактически выполненный сценарий

1. Чистый hosted project подтвердил отсутствие application tables, Auth users
   и migration ledger.
2. Изолированная lab содержала ровно migrations 1–23, проверенные по SHA-256.
   Migration 29 отсутствовала.
3. CLI db push для первых 23 был остановлен после client-side connection
   orchestration failure до сообщения Applying migration. Read-only проверки
   подтвердили, что server state остался чистым. Команду не повторяли.
4. Migrations 1–23 были выполнены одним транзакционным SQL Editor bundle,
   который не создаёт и не заполняет migration ledger. Получено:
   ledger absent, Auth users 0, system exercises 35, global templates 7,
   template children 24.
5. Через Dashboard создан один synthetic Auth user. Отдельный transactional
   fixture создал trainer-owned custom «Приседания в Смите».
6. Migrations 24–28 были выполнены вторым транзакционным SQL Editor bundle без
   ledger DML. Получено: ledger absent, Auth users 1, system exercises 293,
   system Smith rows 0, synthetic Smith rows 1, global templates 7,
   template children 24.
7. Полный read-only snapshot был снят при физически отсутствующем ledger и
   экспортирован как ledger-before-recovery-empty.csv. Его section 01:
   count 0, versions [].
8. Официальный canary
   migration repair 20260813120000 --status reverted был выполнен на
   disposable target. Он создал каноническую пустую ledger relation, но не
   выполнил SQL migration 29 и не добавил её version.
9. Каждая из первых 28 versions была отдельно отмечена --status applied;
   после каждой операции read-only migration list проверял точный возрастающий
   remote prefix. Никакой migration SQL не выполнялся.
10. AFTER snapshot получил exact первые 28 versions. Секции 02–26 совпали с
    BEFORE по object_count, fingerprint и details.
11. Только после успешного сравнения migration 29 была скопирована в
    изолированную lab. Её SHA-256:
    **2abd683cb04a52087579c0e9e24e361c96c7b38e4a55a2e66bfae1dbc740a3f4**.
12. Финальный migration list показал первые 28 versions Local/Remote и
    20260813120000 только Local.
13. Финальный db push --dry-run --skip-vault предложил только
    20260813120000_harden_global_content_rls.sql. Фактический push не
    выполнялся.

> Revision note 2026-08-22: после отдельного Phase 1B design approval migration
> 29 получила минимальный WTE `exercise_id` fix. Текущий hash
> `c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d`
> supersedes указанный выше hash. Ledger-recovery результат 1–28 остаётся
> действительным, но доказательства copy/hash/dry-run для pending candidate
> должны быть повторены и не считаются перенесёнными на новую revision.

Production Supabase не использовалась и не изменялась.

## Почему CONTROL-снимка нет

Первоначальный проект инструкции предусматривал CONTROL с 28 ledger rows,
затем 28 metadata reverts и повторное восстановление. Фактический hosted
baseline намеренно был построен SQL Editor bundles при физически отсутствующем
ledger. Поэтому естественным исходным состоянием стал настоящий absent-ledger
BEFORE, и искусственно создавать CONTROL, а затем удалять 28 rows не
потребовалось.

Доказательство metadata-only здесь строится на:

- exact effective baseline перед repair;
- BEFORE при нулевом/отсутствующем ledger;
- AFTER с exact 28 versions;
- полном равенстве sections 02–26;
- финальной Local/Remote matrix;
- dry-run с единственной pending migration.

Это отклонение уменьшило число ledger writes и соответствует production
исходному состоянию, где ledger также был пуст.

## Исправленный parser migration list

Supabase CLI 2.114.0 обрамляет версии символом backtick. Исходный parser
вызывал Trim(), после чего проверял ^[0-9]{14}$; backticks оставались и давали
ложный пустой ActualLocal.

Исправление — снимать backticks до проверки:

~~~powershell
function Normalize-MigrationVersion([string]$Value) {
  return $Value.Trim().Trim([char]96).Trim()
}

function Get-MigrationMatrixFromText([string]$Text) {
  $Rows = foreach ($Line in ($Text -split [Environment]::NewLine)) {
    $AnsiPattern = [string][char]27 + '\[[0-9;]*[A-Za-z]'
    $Clean = [regex]::Replace($Line, $AnsiPattern, '')
    $Parts = @($Clean -split '[|│]')
    if ($Parts.Count -lt 2) { continue }

    $Local = Normalize-MigrationVersion $Parts[0]
    $Remote = Normalize-MigrationVersion $Parts[1]
    if ($Local -match '^[0-9]{14}$' -or $Remote -match '^[0-9]{14}$') {
      [pscustomobject]@{ Local = $Local; Remote = $Remote }
    }
  }
  return @($Rows)
}
~~~

Сохранённый 11-list-final.txt проверяется локальным automated gate, чтобы этот
regression не вернулся.

## Evidence inventory

В evidence/hosted_disposable_20260822 находятся:

- все 72 обезличенных файла из CLI lab;
- BEFORE и AFTER snapshot CSV;
- сводка SQL Editor checkpoints;
- machine-readable SHA-256 manifest;
- README с классификацией evidence и известными диагностическими ошибками.

Неуспешные CLI attempts сохранены намеренно: они доказывают, где операция была
остановлена и какими read-only probes подтверждалось отсутствие частичного
server-side эффекта. Они не считаются успешным применением.

## Запреты после rehearsal

- Не выполнять фактический db push.
- Не применять migration 29.
- Не выполнять новые migration repair без отдельного production approval.
- Не переносить disposable credentials или synthetic identity в production.
- Не исправлять Smith collision в рамках ledger recovery.
- Не смешивать Phase 1B RLS hardening с ACL debt, constraints или RPC changes.
- Не удалять disposable project до принятия evidence; удаление выполняется
  отдельно через Dashboard.

## Критерий завершения

Rehearsal считается пройденным, потому что:

- BEFORE ledger пуст;
- AFTER ledger содержит exact versions 1–28;
- sections 02–26 неизменны;
- migration 29 отсутствует в remote ledger;
- dry-run предлагает только migration 29;
- production target не участвовал.

Дальнейшая работа вынесена в
[PHASE_1B_HARDENING_PLAN.md](./PHASE_1B_HARDENING_PLAN.md) и требует нового
явного разрешения.
