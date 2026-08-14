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

На момент подготовки Node доступен, но Docker и `supabase/config.toml`
отсутствуют. Поэтому локальная database rehearsal ещё не выполнена. Для неё
нужны Docker Desktop с рабочим daemon и disposable worktree, в котором можно
запустить `supabase init`. Никакой access token, DB password, connection string
или service-role key нельзя передавать в аргументах команд, логах или committed
файлах.

### Матрица команд и эффектов

| Команда | Где разрешена в этой процедуре | Что меняет | Проверка / stop condition |
|---|---|---|---|
| `npm.cmd ci` | local/worktree | Только локальные dependencies | Lockfile и CLI version должны совпасть; иначе stop |
| `supabase login` | Hosted rehearsal; production только после approval | Только локальную CLI credential store; remote schema/data не меняет | Использовать interactive browser flow, затем read-only `projects list`; не передавать `--token` |
| `supabase init` | Только disposable worktree | Только локальный `supabase/config.toml` | Не перезаписывать неожиданный config |
| `supabase start` | Только local rehearsal | Только локальный Docker stack | Remote project не должен быть linked |
| `db reset --local --version …` | Только local rehearsal | Пересоздаёт **локальные** schema/data до version 28 | Никогда не заменять `--local` на `--linked` |
| `link --project-ref …` | Hosted disposable; production только после approval | Локальную link metadata; schema/data не меняет | До команды сверить hash ref, после — `migration list` |
| `migration list --linked/--local` | Везде | Read-only inspection migration history | Список должен совпасть с ожидаемым prefix |
| `migration repair <ONE_VERSION> --status …` | Local/disposable; production только после approval | Только migration metadata выбранной БД | После каждой команды ровно одна ожидаемая ledger-разница |
| `db push --dry-run --skip-vault` | Диагностика | Не применяет migration и не синхронизирует Vault | Pending set должен совпасть exact; никогда не убирать `--dry-run` |
| Phase 1 / Phase 2 / recovery snapshot SQL | SQL Editor/read-only client | Ничего; только `SELECT` | Экспортировать полный результат и сравнить fingerprints |

## 1. Локальная disposable rehearsal

Этот этап проверяет поведение CLI, но не заменяет hosted rehearsal: чистая
локальная цепочка содержит Smith system seed, тогда как принятый production
baseline имеет документированное data-dependent исключение.

Создать отдельный worktree от проверенного recovery commit:

```powershell
git worktree add ..\coachflow-ledger-lab <RECOVERY_COMMIT_SHA>
Set-Location ..\coachflow-ledger-lab
npm.cmd ci
npx.cmd --no-install supabase --version
npx.cmd --no-install supabase init
npx.cmd --no-install supabase start
npx.cmd --no-install supabase db reset --local --version 20260812120000 --no-seed
```

Если `init` предлагает перезаписать существующий config, Docker недоступен или
reset применяет не первые 28 migrations — остановиться. Не использовать
`--linked` ни в одной команде этого этапа.

Сохранить before-снимок, выполнив локально
`supabase/preflight/migration_ledger_recovery_snapshot.sql`. Затем для всех 28
versions выполнить metadata revert в обратном порядке, по одной команде:

```powershell
npx.cmd --no-install supabase migration repair 20260812120000 --status reverted --local
npx.cmd --no-install supabase migration list --local
```

Повторять с предыдущей version только если список стал ровно на одну строку
короче. После `20260526000000` local ledger должен быть пуст, а все секции
snapshot кроме `01_migration_ledger` — совпадать с before.

Затем выполнить 28 `--status applied --local` в порядке из раздела
«Production command sequence». После каждого repair запускать:

```powershell
npx.cmd --no-install supabase migration list --local
```

После version 28:

```powershell
npx.cmd --no-install supabase db push --local --dry-run --skip-vault
```

Ожидание: только `20260813120000`. Повторный snapshot должен отличаться от
before только section 01. Не выполнять фактический local push в рамках
recovery rehearsal.

## 2. Обязательная hosted disposable rehearsal

Production repair заблокирован, пока этот этап не завершён успешно.

1. Восстановить свежий production backup/clone в отдельный disposable Supabase
   project утверждённым платформенным способом. Не использовать production,
   auto-migration branch или `db reset --linked`.
2. Запустить Phase 1, исправленный Phase 2 и recovery snapshot до repair.
3. Подтвердить именно принятый baseline: empty ledger, `12/128`, 36 indexes,
   18 legacy policies, 39 constraints, 12 triggers, 5 app functions, 293 system
   exercises, 7 global templates, 24 children и Smith exception.
4. Если clone уже имеет непустой ledger или отличается хотя бы один stable
   fingerprint — не «подгонять» его и остановиться.
5. В свежем operator environment выполнить interactive authentication и
   убедиться, что виден ожидаемый disposable project:

```powershell
npx.cmd --no-install supabase login
npx.cmd --no-install supabase projects list
```

   Не использовать `--token`, не вставлять access token в command line, shell
   history или committed config. Ошибка login либо неожиданный account/project
   list — stop.

6. Связать только disposable worktree с disposable project. Сначала проверить
   hash введённого project ref:

```powershell
$ProjectRef = (Read-Host 'Disposable project ref').Trim()
$Sha256 = [Security.Cryptography.SHA256]::Create()
try {
  $ProjectRefHash = -join (
    $Sha256.ComputeHash([Text.Encoding]::UTF8.GetBytes($ProjectRef)) |
      ForEach-Object { $_.ToString('x2') }
  )
} finally {
  $Sha256.Dispose()
}
Write-Host "Disposable project ref SHA-256: $ProjectRefHash"
npx.cmd --no-install supabase link --project-ref $ProjectRef
npx.cmd --no-install supabase migration list --linked
```

Для disposable ref используется отдельный, заранее записанный expected hash;
production hash из manifest здесь совпадать не должен. Команда `link` изменяет
локальную служебную связь worktree, не прикладную remote-схему.

7. Выполнить все 28 single-version repair commands с `--linked`, по одной, с
   `migration list --linked` после каждой.
8. Выполнить только read-only diagnostic:

```powershell
npx.cmd --no-install supabase db push --linked --dry-run --skip-vault
```

Ожидание: единственная pending migration — `20260813120000`.

9. Повторить Phase 1, Phase 2 и snapshot; stable sections должны совпасть exact.
10. Отрепетировать metadata rollback: versions 28 → 1 через одиночные
   `--status reverted --linked`, снова подтвердить empty ledger и неизменность
   stable fingerprints. После этого disposable project можно удалить.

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
