# Migration Ledger Recovery Procedure

Статус: **подготовлено, но не разрешено к выполнению на production**.

Эта процедура восстанавливает только migration metadata для принятого remote
baseline. Она не доказывает, что каждый исторический SQL-файл выполнялся, не
переигрывает SQL и не исправляет данные. Основание — machine-readable manifest
[`remote_baseline_20260812120000.json`](./remote_baseline_20260812120000.json).

Целевое состояние:

- versions `20260526000000` … `20260812120000` — `applied` (ровно 28);
- `20260813120000` — единственная `pending` migration;
- `public`, `auth`, ACL и прикладные данные не изменены.

Официальные свойства tooling:

- [`supabase migration repair`](https://supabase.com/docs/reference/cli/supabase-orgs-list#supabase-migration-repair)
  меняет migration history status; он не выполняет и не откатывает SQL файла;
- у `migration repair` нет dry-run;
- [`supabase db push --dry-run`](https://supabase.com/docs/reference/cli/supabase-orgs-list#supabase-db-push)
  только показывает pending migrations. В этой процедуре он всегда используется
  вместе с `--skip-vault`.

## Непереговорные ограничения

До отдельного подтверждения запрещены:

- любой `migration repair` на production;
- `db push` без `--dry-run`;
- `db reset --linked`, replay старых migrations или запуск bundle;
- прямой `INSERT`, `UPDATE` или `DELETE` в
  `supabase_migrations.schema_migrations`;
- применение `20260813120000`;
- ACL, constraint, RPC, versioning, subscription, AI или Smith-seed changes.

Каждый repair выполняется для **одной явно указанной version**. Нельзя запускать
repair без version, передавать несколько versions или использовать цикл на
production. После каждого шага оператор отдельно проверяет ledger.

## Зафиксированное окружение

В репозитории закреплён `supabase@2.114.0` как exact dev dependency. Использовать
только локальный binary:

```powershell
npm.cmd ci
npx.cmd --no-install supabase --version
npm.cmd run check:db
```

Ожидание: CLI печатает `2.114.0`, manifest/checks проходят. Если npm пытается
скачать другой CLI или версия отличается — остановиться.

На момент подготовки Node доступен, а `supabase/config.toml` сгенерирован
CLI 2.114.0 без project ref и секретов. В нём зафиксирован PostgreSQL 17,
отключён отсутствующий seed и включён legacy
`api.auto_expose_new_tables`, чтобы моделировать наблюдавшуюся legacy auto-exposure.
Фактическое ACL-совпадение доказывается только snapshot/Phase 2 comparison.
Docker/Podman daemon отсутствует, поэтому local database rehearsal ещё не
выполнена. Для hosted rehearsal используется только одноразовый connection URL
disposable-проекта через `--db-url`: он хранится лишь в текущем shell, не
выводится в лог и удаляется после review. Production access token, DB password,
connection string, project ref и `service_role` key в rehearsal запрещены.

### Матрица команд и эффектов

| Команда | Где разрешена в этой процедуре | Что меняет | Проверка / stop condition |
|---|---|---|---|
| `npm.cmd ci` | local/worktree | Только локальные dependencies | Lockfile и CLI version должны совпасть; иначе stop |
| `--db-url <disposable URL>` | Предпочтительный hosted rehearsal | Сам флаг ничего не меняет; эффект задаёт команда | Ref должен отличаться от production hash; URL только из disposable Session pooler и только в текущем shell |
| `supabase login` / `link` | В основном hosted-маршруте не нужны | Локальную credential/link metadata | Допустимы только после нового review с lab-only account, который не видит production |
| `supabase init` | Только disposable worktree, если config ещё нет | Только локальный `supabase/config.toml` | Не перезаписывать подготовленный config |
| `supabase db start` | Только local rehearsal | Только локальный PostgreSQL container | Remote project не linked; pending migration уже изолирована |
| `db reset --local --version …` | Только local rehearsal | Пересоздаёт **локальные** schema/data до явной version | Никогда не заменять `--local` на `--linked` |
| `migration list --db-url/--linked/--local` | Везде | Read-only inspection migration history | Список должен совпасть с ожидаемым prefix |
| `migration repair <ONE_VERSION> --status …` | Local/disposable; production только после approval | Только migration metadata выбранной БД | После каждой команды ровно одна ожидаемая ledger-разница |
| `db push --dry-run --skip-vault` | Диагностика | Не применяет migration и не синхронизирует Vault | Pending set должен совпасть exact; никогда не убирать `--dry-run` |
| Phase 1 / Phase 2 / recovery snapshot SQL | SQL Editor/read-only client | Ничего; только `SELECT` | Экспортировать полный результат и сравнить fingerprints |

## 1. Локальная disposable rehearsal

Этот этап проверяет поведение CLI и воспроизводит Smith exception на синтетических
локальных данных. Он не заменяет synthetic hosted rehearsal, а hosted rehearsal
намеренно не копирует production user rows.

Создать отдельный worktree от проверенного recovery commit:

```powershell
$SourceRepo = (Resolve-Path '.').Path
$RecoveryCommitLines = & git rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Resolving recovery commit failed.' }
$RecoveryCommit = ($RecoveryCommitLines -join '').Trim()
$Lab = Join-Path (Split-Path $SourceRepo -Parent) 'coachflow-ledger-lab'
if (Test-Path $Lab) { throw "Disposable lab path already exists: $Lab" }
git worktree add --detach $Lab $RecoveryCommit
if ($LASTEXITCODE -ne 0) { throw 'Creating disposable worktree failed.' }

Copy-Item -LiteralPath (Join-Path $SourceRepo 'supabase/config.toml') `
  -Destination (Join-Path $Lab 'supabase/config.toml') -ErrorAction Stop
Copy-Item -LiteralPath (Join-Path $SourceRepo 'supabase/.gitignore') `
  -Destination (Join-Path $Lab 'supabase/.gitignore') -ErrorAction Stop
New-Item -ItemType Directory -Force -Path (Join-Path $Lab 'supabase/rehearsal') | Out-Null
Copy-Item -LiteralPath (Join-Path $SourceRepo 'supabase/rehearsal/smith_baseline_fixture.sql') `
  -Destination (Join-Path $Lab 'supabase/rehearsal/smith_baseline_fixture.sql') -ErrorAction Stop
Copy-Item -LiteralPath (Join-Path $SourceRepo 'supabase/attestation/MIGRATION_LEDGER_RECOVERY.md') `
  -Destination (Join-Path $Lab 'supabase/attestation/MIGRATION_LEDGER_RECOVERY.md') -ErrorAction Stop

Set-Location -LiteralPath $Lab -ErrorAction Stop
$env:SUPABASE_TELEMETRY_DISABLED = '1'
$env:NO_COLOR = '1'
$env:SUPABASE_HOME = Join-Path $env:TEMP `
  ('coachflow-ledger-lab-home-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $env:SUPABASE_HOME -ErrorAction Stop | Out-Null
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw 'npm ci failed in disposable worktree.' }
$CliVersion = ((& npx.cmd --no-install supabase --version) -join '').Trim()
if ($LASTEXITCODE -ne 0 -or $CliVersion -cne '2.114.0') {
  throw "Expected Supabase CLI 2.114.0, got '$CliVersion'."
}
```

Команды выше копируют в lab подготовленные `supabase/config.toml`,
`supabase/.gitignore`, local-only fixture и эту уточнённую процедуру, если они
ещё не вошли в `RECOVERY_COMMIT_SHA`. Затем выполняются жёсткие local-only guards:

```powershell
if (Test-Path 'supabase/.temp/project-ref') { throw 'Linked project marker found in disposable lab.' }
if (Test-Path '.supabase/project.json') { throw 'Unexpected linked-project metadata found.' }
if ($env:SUPABASE_ACCESS_TOKEN -or $env:SUPABASE_DB_PASSWORD) { throw 'Remote credentials must not be present.' }

$Manifest = Get-Content supabase/attestation/remote_baseline_20260812120000.json `
  -Raw -Encoding UTF8 | ConvertFrom-Json
$Versions = @($Manifest.migrations | ForEach-Object { $_.version })
if ($Versions.Count -ne 28) { throw 'Manifest must contain exactly 28 baseline versions.' }

$DbContainer = 'supabase_db_coachflow-ledger-rehearsal'
function Get-LocalLedgerVersions {
  $Lines = & docker exec $DbContainer psql -X -At -U postgres -d postgres `
    -c 'select version::text from supabase_migrations.schema_migrations order by version::text'
  if ($LASTEXITCODE -ne 0) { throw 'Reading the local migration ledger failed.' }
  $Rows = @($Lines | ForEach-Object { $_.Trim() } | Where-Object { $_ })
  $InvalidRows = @($Rows | Where-Object { $_ -notmatch '^\d{14}$' })
  if ($InvalidRows.Count -ne 0) {
    throw "Unexpected values in local migration ledger: $($InvalidRows -join ', ')."
  }
  return $Rows
}

function Assert-LocalLedger([string[]]$ExpectedVersions) {
  $ActualVersions = @(Get-LocalLedgerVersions)
  if (($ActualVersions -join ',') -cne ($ExpectedVersions -join ',')) {
    throw "Local ledger mismatch. Expected [$($ExpectedVersions -join ',')], got [$($ActualVersions -join ',')]."
  }
}
```

Не использовать `login`, `link`, `--linked`, `--project-ref` или `--db-url` ни в
одной команде local rehearsal. Свежий `SUPABASE_HOME` здесь нужен для
локальных cache/telemetry files; безопасность не полагается на эту
недокументированную environment variable.
Все PowerShell-блоки local rehearsal ниже выполняются последовательно в
одной и той же PowerShell 5.1 session, чтобы variables/functions не терялись.

До первого запуска БД временно изолировать migration 29. Файл должен
быть обязательно возвращён до snapshot/dry-run:

```powershell
$Pending = 'supabase/migrations/20260813120000_harden_global_content_rls.sql'
$Hold = 'supabase/20260813120000_harden_global_content_rls.sql.ledger-rehearsal-hold'
if (-not (Test-Path $Pending)) { throw 'Pending migration is missing before isolation.' }
if (Test-Path $Hold) { throw 'Stale pending-migration hold file already exists.' }

$ContainerNames = @(& docker ps -a --format '{{.Names}}')
if ($LASTEXITCODE -ne 0) { throw 'Inspecting Docker containers failed.' }
$VolumeNames = @(& docker volume ls --format '{{.Name}}')
if ($LASTEXITCODE -ne 0) { throw 'Inspecting Docker volumes failed.' }
$StaleContainers = @($ContainerNames | Where-Object { $_ -like '*coachflow-ledger-rehearsal*' })
$StaleVolumes = @($VolumeNames | Where-Object { $_ -like '*coachflow-ledger-rehearsal*' })
if ($StaleContainers.Count -ne 0 -or $StaleVolumes.Count -ne 0) {
  throw 'Stale Docker container/volume for this lab exists; inspect it and use a new project_id.'
}

$DockerNetwork = 'coachflow-ledger-loopback-' + [guid]::NewGuid().ToString('N')
docker network create --driver bridge `
  --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 $DockerNetwork | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Creating the loopback-only Docker network failed.' }

Move-Item -LiteralPath $Pending -Destination $Hold -ErrorAction Stop
try {
  npx.cmd --no-install supabase db start --network-id $DockerNetwork
  if ($LASTEXITCODE -ne 0) { throw 'Local Postgres start failed.' }

  npx.cmd --no-install supabase db reset --local --version 20260723120000 `
    --no-seed --network-id $DockerNetwork
  if ($LASTEXITCODE -ne 0) { throw 'Local reset through version 23 failed.' }

  $DbRunning = ((& docker inspect --format '{{.State.Running}}' $DbContainer) -join '').Trim()
  if ($LASTEXITCODE -ne 0 -or $DbRunning -cne 'true') {
    throw 'Expected local Postgres container is not running after reset.'
  }
  $PortBindings = @(& docker port $DbContainer 5432/tcp | ForEach-Object { $_.Trim() })
  if ($LASTEXITCODE -ne 0 -or $PortBindings.Count -eq 0 -or
      @($PortBindings | Where-Object { $_ -notmatch '^127\.0\.0\.1:\d+$' }).Count -ne 0) {
    throw "Local Postgres is not bound exclusively to IPv4 loopback: $($PortBindings -join ', ')."
  }

  npx.cmd --no-install supabase db query --local `
    --file supabase/rehearsal/smith_baseline_fixture.sql
  if ($LASTEXITCODE -ne 0) { throw 'Synthetic Smith fixture failed.' }

  npx.cmd --no-install supabase migration up --local
  if ($LASTEXITCODE -ne 0) { throw 'Applying local versions 24-28 failed.' }
  Assert-LocalLedger $Versions
}
finally {
  if ((Test-Path $Hold) -and (Test-Path $Pending)) {
    throw 'Both pending and hold migration files exist; refusing to overwrite either.'
  }
  if (Test-Path $Hold) {
    Move-Item -LiteralPath $Hold -Destination $Pending -ErrorAction Stop
  }
}
```

`migration up` должен применить ровно versions 24–28. Любой другой
набор — stop. Вернуть pending-файл и сразу повторить его hash/
baseline checks:

```powershell
if (-not (Test-Path $Pending) -or (Test-Path $Hold)) {
  throw 'Pending migration was not restored cleanly.'
}
npm.cmd run check:db
if ($LASTEXITCODE -ne 0) { throw 'Migration hashes/baseline checks failed after restore.' }
npx.cmd --no-install supabase migration list --local
if ($LASTEXITCODE -ne 0) { throw 'Local migration list failed.' }
Assert-LocalLedger $Versions
```

Ожидание: первые 28 versions applied; `20260813120000` local-only/pending;
system exercises = 293, global templates = 7, children = 24. Снять snapshot
`CONTROL` из `migration_ledger_recovery_snapshot.sql`.

Для снимков использовать `psql` внутри local DB container, не host-
credentials. Каждый CSV должен иметь ровно 26 секций:

```powershell
$Evidence = 'supabase/.temp/ledger-rehearsal'
New-Item -ItemType Directory -Force -Path $Evidence | Out-Null

if (-not (docker ps --format '{{.Names}}' | Where-Object { $_ -eq $DbContainer })) {
  throw "Expected local DB container not found: $DbContainer"
}

docker cp supabase/preflight/migration_ledger_recovery_snapshot.sql `
  "${DbContainer}:/tmp/migration_ledger_recovery_snapshot.sql"
if ($LASTEXITCODE -ne 0) { throw 'Copying snapshot SQL failed.' }

function Save-LedgerSnapshot([string]$Path) {
  $ErrorPath = "$Path.stderr.txt"
  $Lines = & docker exec $DbContainer psql -X --set=ON_ERROR_STOP=1 `
    --csv --pset=footer=off -U postgres -d postgres `
    -f /tmp/migration_ledger_recovery_snapshot.sql 2> $ErrorPath
  $ExitCode = $LASTEXITCODE
  $Errors = if (Test-Path $ErrorPath) { @(Get-Content -LiteralPath $ErrorPath) } else { @() }
  if ($ExitCode -ne 0 -or $Errors.Count -ne 0) {
    throw "Snapshot failed or wrote stderr: $($Errors -join [Environment]::NewLine)"
  }
  $Lines | Set-Content -LiteralPath $Path -Encoding UTF8
  $Rows = @(Import-Csv -LiteralPath $Path)
  $ExpectedColumns = 'section,object_count,fingerprint,details'
  $ActualColumns = (($Rows[0].PSObject.Properties.Name) -join ',')
  $UniqueSections = @($Rows.section | Sort-Object -Unique)
  if ($Rows.Count -ne 26 -or $UniqueSections.Count -ne 26 -or $ActualColumns -cne $ExpectedColumns) {
    throw "Invalid snapshot shape: rows=$($Rows.Count), unique sections=$($UniqueSections.Count), columns=$ActualColumns."
  }
  return $Rows
}

function Assert-SnapshotBaseline([object[]]$Rows, [string]$Label) {
  $ExpectedCounts = @{
    '02_public_tables_and_columns' = 128
    '03_public_indexes' = 36
    '04_rls_policies' = 18
    '05_public_functions' = 5
    '06_application_triggers' = 12
    '07_public_constraints' = 39
    '08_extensions' = 5
    '09_system_exercises' = 293
    '10_system_templates' = 7
    '11_system_template_children' = 24
  }
  foreach ($Section in $ExpectedCounts.Keys) {
    $Actual = [int](($Rows | Where-Object section -eq $Section).object_count)
    if ($Actual -ne $ExpectedCounts[$Section]) {
      throw "$Label baseline mismatch for ${Section}: expected $($ExpectedCounts[$Section]), got $Actual."
    }
  }
  $SchemaDetails = ($Rows | Where-Object section -eq '02_public_tables_and_columns').details |
    ConvertFrom-Json
  if ([int]$SchemaDetails.table_count -ne 12) {
    throw "$Label baseline must contain 12 public tables."
  }
}

function Assert-SnapshotLedger([object[]]$Rows, [string[]]$ExpectedVersions, [string]$Label) {
  $LedgerRow = $Rows | Where-Object section -eq '01_migration_ledger'
  $ActualVersions = @(($LedgerRow.details | ConvertFrom-Json).versions)
  if ([int]$LedgerRow.object_count -ne $ExpectedVersions.Count -or
      ($ActualVersions -join ',') -cne ($ExpectedVersions -join ',')) {
    throw "$Label snapshot contains the wrong ledger versions."
  }
}

$Control = @(Save-LedgerSnapshot (Join-Path $Evidence 'control.csv'))
Assert-SnapshotLedger $Control $Versions 'CONTROL'
Assert-SnapshotBaseline $Control 'CONTROL'
```

Затем для всех 28 versions выполнить metadata revert в обратном
порядке. Цикл разрешён только в disposable local lab; каждая итерация
запускает один explicit-version repair с `--local` и проверяет count:

```powershell
$ReverseVersions = @($Versions)
[array]::Reverse($ReverseVersions)
$ExpectedCount = 28
foreach ($Version in $ReverseVersions) {
  npx.cmd --no-install supabase migration repair $Version --status reverted --local
  if ($LASTEXITCODE -ne 0) { throw "Local revert failed at $Version." }
  $ExpectedCount--
  $ExpectedPrefix = if ($ExpectedCount -eq 0) { @() } else { @($Versions[0..($ExpectedCount - 1)]) }
  Assert-LocalLedger $ExpectedPrefix
}
```

Повторять с предыдущей version только если SQL-ledger точно совпал с
ожидаемым manifest prefix. После `20260526000000` local ledger должен быть пуст. Только теперь
снять истинный `BEFORE`: section 01 имеет count 0, а sections 02–26 должны
точно совпасть с `CONTROL`.

```powershell
$Before = @(Save-LedgerSnapshot (Join-Path $Evidence 'before-empty-ledger.csv'))
Assert-SnapshotLedger $Before @() 'BEFORE'
Assert-SnapshotBaseline $Before 'BEFORE'
$ControlVsBefore = Compare-Object `
  ($Control | Where-Object section -ne '01_migration_ledger') `
  ($Before | Where-Object section -ne '01_migration_ledger') `
  -Property section, object_count, fingerprint, details
if ($ControlVsBefore) { throw 'Stable state changed while emptying the local ledger.' }
```

Затем выполнить 28 explicit-version `--status applied --local` в порядке
manifest, снова проверяя count после каждой команды:

```powershell
$ExpectedCount = 0
foreach ($Version in $Versions) {
  npx.cmd --no-install supabase migration repair $Version --status applied --local
  if ($LASTEXITCODE -ne 0) { throw "Local recovery failed at $Version." }
  $ExpectedCount++
  Assert-LocalLedger @($Versions[0..($ExpectedCount - 1)])
}
```

После version 28:

```powershell
$After = @(Save-LedgerSnapshot (Join-Path $Evidence 'after-recovery.csv'))
Assert-SnapshotLedger $After $Versions 'AFTER'
Assert-SnapshotBaseline $After 'AFTER'
$BeforeVsAfter = Compare-Object `
  ($Before | Where-Object section -ne '01_migration_ledger') `
  ($After | Where-Object section -ne '01_migration_ledger') `
  -Property section, object_count, fingerprint, details
if ($BeforeVsAfter) { throw 'Stable state changed during local ledger recovery.' }

$ListLines = & npx.cmd --no-install supabase migration list --local 2>&1
$ListExit = $LASTEXITCODE
$ListLines | Set-Content -LiteralPath (Join-Path $Evidence 'migration-list.txt') -Encoding UTF8
if ($ListExit -ne 0) { throw 'Local migration list failed.' }
$MigrationRows = foreach ($Line in $ListLines) {
  $Columns = @($Line -split '[|│]')
  $LocalVersion = if ($Columns.Count -ge 1) {
    $Columns[0].Trim().Trim([char]96).Trim()
  }
  $RemoteVersion = if ($Columns.Count -ge 2) {
    $Columns[1].Trim().Trim([char]96).Trim()
  }
  if ($Columns.Count -ge 2 -and
      ($LocalVersion -match '^\d{14}$' -or $RemoteVersion -match '^\d{14}$')) {
    [pscustomobject]@{
      local = $LocalVersion
      remote = $RemoteVersion
    }
  }
}
$ExpectedLocal = @($Versions) + @('20260813120000')
$ActualLocal = @($MigrationRows.local | Where-Object { $_ })
$ActualRemote = @($MigrationRows.remote | Where-Object { $_ })
if (($ActualLocal -join ',') -cne ($ExpectedLocal -join ',') -or
    ($ActualRemote -join ',') -cne ($Versions -join ',')) {
  throw 'migration list does not show first 28 applied and only 20260813120000 pending.'
}

$DryRunLines = & npx.cmd --no-install supabase db push --local --dry-run --skip-vault 2>&1
$DryRunExit = $LASTEXITCODE
$DryRunLines | Set-Content -LiteralPath (Join-Path $Evidence 'db-push-dry-run.txt') -Encoding UTF8
if ($DryRunExit -ne 0) { throw 'Local db push dry-run failed.' }
$DryRunVersions = @(
  [regex]::Matches(($DryRunLines -join "`n"), '(?<!\d)\d{14}(?!\d)') |
    ForEach-Object Value | Sort-Object -Unique
)
if ($DryRunVersions.Count -ne 1 -or $DryRunVersions[0] -ne '20260813120000') {
  throw "Unexpected dry-run pending set: $($DryRunVersions -join ', ')."
}
```

Ожидание: только `20260813120000`. Снять `AFTER`: section 01 имеет
ровно 28 manifest versions, sections 02–26 точно совпадают и с `BEFORE`, и с
`CONTROL`. Не выполнять фактический local push в рамках recovery rehearsal.
После успешного прогона lab worktree, container, volume, loopback network и evidence
не удаляются автоматически: они сохраняются до review. Удаление этих
локальных артефактов — отдельный шаг после принятия evidence.

## 2. Обязательная hosted disposable rehearsal

Hosted disposable rehearsal успешно завершён 2026-08-22; это не является
автоматическим разрешением production repair. Фактический сценарий и
fail-closed инструкция зафиксированы в
[`HOSTED_DISPOSABLE_LEDGER_REHEARSAL.md`](./HOSTED_DISPOSABLE_LEDGER_REHEARSAL.md).
Итоговое решение и committed evidence находятся в
[`REMOTE_LEDGER_RECOVERY_ATTESTATION_20260822.md`](./REMOTE_LEDGER_RECOVERY_ATTESTATION_20260822.md).

Hosted baseline строится на новом пустом проекте из migrations 1-23,
synthetic Smith collision и migrations 24-28. Production backup/clone, Auth
users, credentials и данные не переносятся. Основной маршрут не использует
`login/link`: каждая CLI-команда получает explicit `--db-url` только
disposable-проекта.

Фактически rehearsal сохранил два snapshot:

1. `BEFORE` при физически отсутствующем/пустом ledger;
2. `AFTER` после metadata-only recovery первых 28 versions.

Секции 02-26 совпали exact; section 01 показала `0 → 28`. CONTROL/revert loop
из первоначального проекта не выполнялся, потому что SQL Editor bundles
намеренно оставили ledger физически отсутствующим и дали естественный BEFORE.
Только после сравнения migration 29 была добавлена в
изолированный lab для `migration list` и `db push --dry-run --skip-vault`.
Dry-run предложил только migration 29; фактический push не выполнялся.

## 3. Production preconditions

Непосредственно перед будущим production repair нужны все условия:

1. Отдельное явное подтверждение владельца после успешных local и hosted
   rehearsals.
2. Чистый checkout exact recovery commit; `npm.cmd ci`, CLI `2.114.0`,
   `npm.cmd run check:db`.
3. SHA-256 migrations и manifest совпадают.
4. Свежий backup/PITR checkpoint и проверенная процедура restore.
5. Остановлены user writes/sign-ins, CI/CD и все другие migration operators.
   Это необходимо и для стабильности полных data fingerprints. Before/after
   snapshot выполняется одной и той же SQL role с одинаковыми TimeZone,
   DateStyle, IntervalStyle, extra_float_digits, bytea_output и lc_numeric;
   section `25_serialization_context` проверяет это без изменения session.
6. Выполнены и экспортированы Phase 1, Phase 2 и recovery snapshot.
7. Ledger всё ещё пуст, remote baseline всё ещё совпадает с manifest.
8. Production project ref введён вручную, его SHA-256 равен
   `remote_identity.project_ref_sha256` из manifest, и target подтверждён вторым
   оператором.

В production window сначала выполнить interactive login и read-only account
check. Не использовать `--token`:

```powershell
npx.cmd --no-install supabase login
npx.cmd --no-install supabase projects list
```

Проверка production ref до `link`:

```powershell
$ProjectRef = (Read-Host 'Production project ref').Trim()
$Sha256 = [Security.Cryptography.SHA256]::Create()
try {
  $ActualHash = -join (
    $Sha256.ComputeHash([Text.Encoding]::UTF8.GetBytes($ProjectRef)) |
      ForEach-Object { $_.ToString('x2') }
  )
} finally {
  $Sha256.Dispose()
}
$ExpectedHash = '56ff29f7f99ad1dbf18b2ffd138f6f758be95f9fbaa1e00fccc56a64ace5599c'
if ($ActualHash -cne $ExpectedHash) { throw 'Wrong production project ref.' }
npx.cmd --no-install supabase link --project-ref $ProjectRef
npx.cmd --no-install supabase migration list --linked
```

При пустом ledger diagnostic dry-run должен показать все 29 migrations:

```powershell
npx.cmd --no-install supabase db push --linked --dry-run --skip-vault
```

Иной результат — stop. Не запускать обычный `db push`.

## 4. Production command sequence (только после будущего approval)

Каждая команда ниже:

- добавляет одну version в remote migration history;
- не выполняет соответствующий migration SQL;
- не должна менять `public`, `auth`, ACL или данные;
- считается успешной только после exit code 0 и отдельной проверки
  `migration list --linked`.

Выполнять строки вручную по одной. После **каждой** строки выполнять указанную
ниже read-only verification-команду и сверять, что remote содержит ровно
ожидаемый возрастающий префикс и не содержит `20260813120000`:

```powershell
npx.cmd --no-install supabase migration list --linked
```

| Шаг | Metadata-only command |
|---:|---|
| 01 | `npx.cmd --no-install supabase migration repair 20260526000000 --status applied --linked` |
| 02 | `npx.cmd --no-install supabase migration repair 20260526143855 --status applied --linked` |
| 03 | `npx.cmd --no-install supabase migration repair 20260526145349 --status applied --linked` |
| 04 | `npx.cmd --no-install supabase migration repair 20260526200005 --status applied --linked` |
| 05 | `npx.cmd --no-install supabase migration repair 20260527214335 --status applied --linked` |
| 06 | `npx.cmd --no-install supabase migration repair 20260606124401 --status applied --linked` |
| 07 | `npx.cmd --no-install supabase migration repair 20260630120000 --status applied --linked` |
| 08 | `npx.cmd --no-install supabase migration repair 20260630123000 --status applied --linked` |
| 09 | `npx.cmd --no-install supabase migration repair 20260701090000 --status applied --linked` |
| 10 | `npx.cmd --no-install supabase migration repair 20260704120000 --status applied --linked` |
| 11 | `npx.cmd --no-install supabase migration repair 20260705130000 --status applied --linked` |
| 12 | `npx.cmd --no-install supabase migration repair 20260705143000 --status applied --linked` |
| 13 | `npx.cmd --no-install supabase migration repair 20260705160000 --status applied --linked` |
| 14 | `npx.cmd --no-install supabase migration repair 20260706120000 --status applied --linked` |
| 15 | `npx.cmd --no-install supabase migration repair 20260706121000 --status applied --linked` |
| 16 | `npx.cmd --no-install supabase migration repair 20260707190000 --status applied --linked` |
| 17 | `npx.cmd --no-install supabase migration repair 20260710160000 --status applied --linked` |
| 18 | `npx.cmd --no-install supabase migration repair 20260713120000 --status applied --linked` |
| 19 | `npx.cmd --no-install supabase migration repair 20260716120000 --status applied --linked` |
| 20 | `npx.cmd --no-install supabase migration repair 20260716130000 --status applied --linked` |
| 21 | `npx.cmd --no-install supabase migration repair 20260716131000 --status applied --linked` |
| 22 | `npx.cmd --no-install supabase migration repair 20260718120000 --status applied --linked` |
| 23 | `npx.cmd --no-install supabase migration repair 20260723120000 --status applied --linked` |
| 24 | `npx.cmd --no-install supabase migration repair 20260729120000 --status applied --linked` |
| 25 | `npx.cmd --no-install supabase migration repair 20260809120000 --status applied --linked` |
| 26 | `npx.cmd --no-install supabase migration repair 20260809150000 --status applied --linked` |
| 27 | `npx.cmd --no-install supabase migration repair 20260809170000 --status applied --linked` |
| 28 | `npx.cmd --no-install supabase migration repair 20260812120000 --status applied --linked` |

После шага 28 выполнить:

```powershell
npx.cmd --no-install supabase migration list --linked
npx.cmd --no-install supabase db push --linked --dry-run --skip-vault
```

Ожидание: Local/Remote совпадают для первых 28 строк, а dry-run показывает
только `20260813120000`. Никакого фактического push.

## 5. Post-recovery verification

Снова выполнить и экспортировать:

- `remote_database_attestation.sql`;
- `remote_database_attestation_phase2.sql`;
- `migration_ledger_recovery_snapshot.sql`.

В snapshot только `01_migration_ledger` может измениться. Секции 02–26 должны
совпасть byte-for-byte по `section`, `object_count`, `fingerprint`, `details`.
Удобная локальная проверка CSV:

```powershell
$Before = Import-Csv .\ledger-before.csv |
  Where-Object section -ne '01_migration_ledger' |
  Select-Object section,object_count,fingerprint,details |
  ConvertTo-Json -Compress
$After = Import-Csv .\ledger-after.csv |
  Where-Object section -ne '01_migration_ledger' |
  Select-Object section,object_count,fingerprint,details |
  ConvertTo-Json -Compress
if ($Before -cne $After) { throw 'Stable remote state changed during repair.' }
```

Обязательные invariants:

- ledger: ровно первые 28 versions; `20260813120000` отсутствует в remote;
- 12 tables, 128 columns, 36 indexes;
- ровно 18 тех же legacy policies;
- 5 app functions, 12 triggers, 39 constraints без изменений;
- 293 system exercises, 7 global templates, 24 children;
- count/hash всех 12 public tables и `auth.users` без изменений;
- section `26_security_acl` и весь исправленный Phase 2, включая effective
  ACL/default ACL, совпадают;
- Smith custom row и отсутствие system seed `...0072` не меняются.

Любое отличие кроме ledger — stop. Metadata rollback не является data/schema
rollback; если прикладное состояние изменилось, не продолжать и использовать
план восстановления из backup после расследования.

## 6. Stop и metadata rollback

Немедленно остановиться, если неверны CLI/hash/project ref/baseline; repair
завершился ошибкой; появился не тот version; пропал уже подтверждённый prefix;
pending migration стала applied; dry-run показывает не одну pending migration;
или изменился stable fingerprint.

При частичном ledger сначала только сохранить `migration list --linked` и логи.
После расследования и отдельного операторского решения можно удалить успешный
префикс в обратном порядке, по одной version:

```powershell
npx.cmd --no-install supabase migration repair <LAST_APPLIED_VERSION> --status reverted --linked
npx.cmd --no-install supabase migration list --linked
```

`reverted` удаляет metadata-запись и не откатывает SQL. Не использовать прямой
SQL. После применения `20260813120000` или более новой migration этот baseline
rollback запрещён: потребуется отдельная schema migration или restore.

## 7. Отдельный gate для `20260813120000`

После успешного ledger recovery снова остановиться. Для RLS migration требуется
новое подтверждение и отдельное окно:

1. новый backup/PITR checkpoint;
2. повторный read-only preflight;
3. `0` pseudo-global/global-state violations и unknown permissive policies;
4. ровно 18 ожидаемых legacy policies;
5. `20260813120000` — единственная pending migration;
6. transactional migration workflow, не SQL Editor statement-by-statement;
7. после применения — ровно 24 policies и anon/User A/User B/admin runtime RLS
   tests.

ACL debt остаётся отдельным следующим пакетом: excessive current table grants,
broad default ACL, excessive function `EXECUTE`, hardening
`delete_trainer_account()` и direct `DELETE trainer_profiles`. Он не смешивается
ни с ledger recovery, ни с `20260813120000`.
