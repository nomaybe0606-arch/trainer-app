$ErrorActionPreference='Stop'
$taskRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskPrivate=[IO.Path]::GetFullPath((Join-Path $taskRoot 'output\release-operations-20261020\private'))
$taskEvidence=Join-Path $taskRoot 'supabase\attestation\evidence\backup_restore_20261020'
if(!$taskPrivate.StartsWith($taskRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Private cleanup escaped workspace'}
$taskIntegrity=Get-Content -LiteralPath (Join-Path $taskEvidence 'restore-integrity.json') -Raw|ConvertFrom-Json
$taskCutover=Get-Content -LiteralPath (Join-Path $taskEvidence 'restored-cutover-data.json') -Raw|ConvertFrom-Json
$taskClean=Get-Content -LiteralPath (Join-Path $taskEvidence 'clean-test-baseline.json') -Raw|ConvertFrom-Json
$taskExpiry=Get-Content -LiteralPath (Join-Path $taskEvidence 'source-backup-access-expiry-final.json') -Raw|ConvertFrom-Json
if($taskIntegrity.status -ne 'PASS' -or $taskCutover.status -ne 'PASS' -or !$taskCutover.originalDataUnchanged -or $taskClean.sourceRecordsRetained -or $taskClean.targetRef -ne 'njoazsdgeehxvaieyodw'){throw 'Verified restore/real-data-purge gates failed'}
if(@($taskExpiry.loginExpiry|Where-Object {$_.password_expired -ne $true -or $_.active_source_backup_connections -ne 0 -or $_.production_migrations -ne 35 -or $_.production_trial_not_applied -ne $true}).Count -ne 0){throw 'Source temporary-access expiry gate failed'}
$taskNames=@('production-backup.aesgcm','backup-key.dpapi','backup-manifest.dpapi','backup-failure.dpapi','production-backup-login.dpapi','production-login.dpapi','production-pooler.dpapi','test-restore-login.dpapi','test-auth-quarantine.dpapi','test-api-quarantine.dpapi','target-quarantine-failure.dpapi','restore-failure.dpapi','verify-restore-failure.dpapi','public-schema-comparison.dpapi','cutover-failure.dpapi','cutover-data-failure.dpapi','clean-test-failure.dpapi','source-m32-contract-failure.dpapi','m32-definition-difference.dpapi','reopen-test-failure.dpapi','app-auth-restore.list')
$taskDeleted=0
foreach($taskName in $taskNames){
 $taskPath=[IO.Path]::GetFullPath((Join-Path $taskPrivate $taskName))
 if([IO.Path]::GetDirectoryName($taskPath) -ne $taskPrivate){throw 'Cleanup path is not an exact private child'}
 if(Test-Path -LiteralPath $taskPath){Remove-Item -LiteralPath $taskPath -Force;$taskDeleted++}
 if(Test-Path -LiteralPath $taskPath){throw 'Private artifact remains'}
}
$taskReport=@{status='PASS temporary production copies and local backup credentials deleted';at=[DateTime]::UtcNow.ToString('o');filesDeleted=$taskDeleted;protectedBackupAndKeyDeleted=$true;realRowsAlreadyRemovedFromTest=$true;vercelAuthAndSystemCredentialsPreserved=$true;recursiveDeleteUsed=$false;physicalMediaSecureErasureClaimed=$false}
$taskReport|ConvertTo-Json -Depth 4|Set-Content -LiteralPath (Join-Path $taskEvidence 'private-cleanup.json') -Encoding utf8
$taskReport|ConvertTo-Json -Compress
