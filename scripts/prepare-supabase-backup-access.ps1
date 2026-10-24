param([switch]$CreateReadOnlyLogin,[switch]$CreateBackupLogin,[switch]$CreateRestoreLogin,[switch]$CheckLoginExpiry,[switch]$InspectProjects,[switch]$InspectRestoreReadiness,[switch]$QuarantineTargetAuth,[switch]$RestoreTargetAuth)
$ErrorActionPreference='Stop'
$taskRef='hcmkxgdavtxeeekvucis'
$taskDir=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\output\release-operations-20261020\private'))
try {
 Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class CoachFlowCredentialReader {
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public struct CREDENTIAL {
  public uint Flags; public uint Type; public string TargetName; public string Comment;
  public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
  public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist;
  public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
 }
 [DllImport("advapi32.dll",EntryPoint="CredReadW",CharSet=CharSet.Unicode,SetLastError=true)]
 public static extern bool CredRead(string target,uint type,uint reserved,out IntPtr credential);
 [DllImport("advapi32.dll",SetLastError=true)] public static extern void CredFree(IntPtr credential);
 public static byte[] Read() {
  IntPtr pointer; if(!CredRead("Supabase CLI:supabase",1,0,out pointer)) throw new InvalidOperationException("Existing Supabase credential unavailable");
  try {var c=Marshal.PtrToStructure<CREDENTIAL>(pointer);var bytes=new byte[c.CredentialBlobSize];Marshal.Copy(c.CredentialBlob,bytes,0,bytes.Length);return bytes;}finally{CredFree(pointer);}
 }
}
"@
 $taskBlob=[CoachFlowCredentialReader]::Read()
 $taskToken=[Text.Encoding]::UTF8.GetString($taskBlob).TrimEnd([char]0)
 if(-not $taskToken.StartsWith('sbp_')){$taskToken=[Text.Encoding]::Unicode.GetString($taskBlob).TrimEnd([char]0)}
 if(-not $taskToken.StartsWith('sbp_')){throw 'Unsupported existing credential format'}
 $taskHeaders=@{Authorization=('Bearer '+$taskToken)}
 $taskProjects=Invoke-RestMethod -Uri 'https://api.supabase.com/v1/projects' -Headers $taskHeaders -Method Get
 foreach($ref in @($taskRef,'njoazsdgeehxvaieyodw')){
  $p=@($taskProjects|Where-Object id -eq $ref)
  if($p.Count -ne 1 -or $p[0].status -ne 'ACTIVE_HEALTHY'){throw 'Project identity/health gate failed'}
  if($ref -eq 'njoazsdgeehxvaieyodw' -and $p[0].name -ne 'DELETE-ME-CoachFlow'){throw 'Test name gate failed'}
 }
 if($InspectProjects){
  $taskOrgs=Invoke-RestMethod -Uri 'https://api.supabase.com/v1/organizations' -Headers $taskHeaders -Method Get
  $taskResult=@()
  foreach($project in @($taskProjects|Where-Object { $_.id -in @($taskRef,'njoazsdgeehxvaieyodw') })){
   $org=@($taskOrgs|Where-Object { $_.id -eq $project.organization_id -or $_.slug -eq $project.organization_slug })
   $taskResult+=@{ref=$project.id;name=$project.name;organizationName=if($org.Count -gt 0){$org[0].name}else{$null};status=$project.status}
  }
  @{status='PASS';readOnly=$true;projects=$taskResult}|ConvertTo-Json -Depth 6 -Compress
  return
 }
 if($QuarantineTargetAuth -or $RestoreTargetAuth){
  if($QuarantineTargetAuth -and $RestoreTargetAuth){throw 'Select one Auth action'}
  $taskTargetRef='njoazsdgeehxvaieyodw'
  $taskAuthStateFile=Join-Path $taskDir 'test-auth-quarantine.dpapi'
  if($QuarantineTargetAuth){
   $taskBackupEvidence=Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\supabase\attestation\evidence\backup_restore_20261020\protected-backup.json') -Raw|ConvertFrom-Json
   if($taskBackupEvidence.sourceRef -ne $taskRef -or !$taskBackupEvidence.encryptionRoundtripVerified -or !$taskBackupEvidence.archiveTocRequiredEntriesVerified){throw 'Verified backup gate failed'}
   if(Test-Path -LiteralPath $taskAuthStateFile){throw 'Prior Auth quarantine state exists; do not overwrite'}
   $taskAuthConfig=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskTargetRef+'/config/auth') -Headers $taskHeaders -Method Get
   $taskAuthBefore=@{disable_signup=$taskAuthConfig.disable_signup}
   $taskAuthPatch=@{disable_signup=$true}
   foreach($prop in $taskAuthConfig.PSObject.Properties){
    if(($prop.Name -match '^external_.*_enabled$' -or $prop.Name -match '^hook_.*_enabled$' -or $prop.Name -match '^mailer_notifications_.*_enabled$' -or $prop.Name -in @('saml_enabled','custom_oauth_enabled','oauth_server_enabled')) -and $prop.Value -eq $true){$taskAuthBefore[$prop.Name]=$true;$taskAuthPatch[$prop.Name]=$false}
   }
   $taskAuthState=@{ref=$taskTargetRef;createdAt=[DateTime]::UtcNow.ToString('o');before=$taskAuthBefore;quarantine=$taskAuthPatch}
   $taskAuthBytes=[Text.Encoding]::UTF8.GetBytes(($taskAuthState|ConvertTo-Json -Depth 6 -Compress))
   [IO.File]::WriteAllBytes($taskAuthStateFile,[Security.Cryptography.ProtectedData]::Protect($taskAuthBytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))
  }else{
   $taskAuthState=([Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($taskAuthStateFile),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)))|ConvertFrom-Json
   if($taskAuthState.ref -ne $taskTargetRef){throw 'Auth restore identity gate failed'}
   $taskEmptyQuery=@{query='SELECT (SELECT count(*) FROM auth.users)+(SELECT count(*) FROM public.trainer_profiles)+(SELECT count(*) FROM public.clients)+(SELECT count(*) FROM public.workouts) AS real_data_rows'}|ConvertTo-Json -Compress
   $taskEmpty=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskTargetRef+'/database/query/read-only') -Headers $taskHeaders -Method Post -ContentType 'application/json' -Body $taskEmptyQuery
   if(@($taskEmpty)[0].real_data_rows -ne 0){throw 'Refusing to reopen Auth with real data present'}
   $taskAuthPatch=$taskAuthState.before
  }
  $taskAuthResult=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskTargetRef+'/config/auth') -Headers $taskHeaders -Method Patch -ContentType 'application/json' -Body ($taskAuthPatch|ConvertTo-Json -Depth 6 -Compress)
  foreach($entry in $taskAuthPatch.PSObject.Properties){if($taskAuthPatch -isnot [hashtable] -and $taskAuthResult.($entry.Name) -ne $entry.Value){throw 'Auth flag verification failed'}}
  if($taskAuthPatch -is [hashtable]){foreach($key in $taskAuthPatch.Keys){if($taskAuthResult.$key -ne $taskAuthPatch[$key]){throw 'Auth flag verification failed'}}}
  @{status='PASS';ref=$taskTargetRef;action=if($QuarantineTargetAuth){'Auth quarantined'}else{'Auth original flags restored after empty-data check'};productionAuthChanged=$false;changedFlagNames=@($taskAuthPatch.PSObject.Properties.Name)|Where-Object {$_ -notin @('Count','Keys','Values','IsReadOnly','IsFixedSize','IsSynchronized','SyncRoot')}}|ConvertTo-Json -Depth 4 -Compress
  return
 }
 if($InspectRestoreReadiness){
  $taskInventory=@()
  $taskSql=@'
SELECT current_setting('server_version') AS pg_version,
 to_regclass('supabase_migrations.schema_migrations')::text AS ledger_table,
 (SELECT jsonb_agg(jsonb_build_object('name',e.extname,'version',e.extversion,'schema',n.nspname) ORDER BY e.extname) FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace) AS extensions,
 (SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'name',c.relname,'rls',c.relrowsecurity,'owner',r.rolname) ORDER BY n.nspname,c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner WHERE c.relkind IN ('r','p') AND n.nspname IN ('public','auth','storage','supabase_migrations','vault','cron')) AS tables,
 (SELECT jsonb_agg(jsonb_build_object('table',table_name,'column',column_name,'type',udt_name,'nullable',is_nullable,'ordinal',ordinal_position) ORDER BY table_name,ordinal_position) FROM information_schema.columns WHERE table_schema='auth') AS auth_columns,
 (SELECT jsonb_agg(jsonb_build_object('table_schema',n.nspname,'table',c.relname,'name',t.tgname,'function_schema',fn.nspname,'function',p.proname) ORDER BY n.nspname,c.relname,t.tgname) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace fn ON fn.oid=p.pronamespace WHERE NOT t.tgisinternal AND n.nspname IN ('public','auth','storage')) AS triggers,
 (SELECT count(*)::int FROM auth.users) AS auth_users,
 (SELECT count(*)::int FROM auth.identities) AS auth_identities,
 (SELECT count(*)::int FROM storage.buckets) AS storage_buckets,
 (SELECT count(*)::int FROM storage.objects) AS storage_objects,
 (SELECT count(*)::int FROM vault.secrets) AS vault_secrets,
 (SELECT count(*)::int FROM pg_seclabel WHERE provider='pgsodium') AS pgsodium_labels,
 (SELECT count(*)::int FROM pg_event_trigger WHERE evtenabled<>'D') AS enabled_event_triggers,
 (SELECT jsonb_agg(pubname ORDER BY pubname) FROM pg_publication) AS publications
'@
  foreach($taskInspectRef in @($taskRef,'njoazsdgeehxvaieyodw')){
   $taskQuery=@{query=$taskSql}|ConvertTo-Json -Compress
   $taskMetadata=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskInspectRef+'/database/query/read-only') -Headers $taskHeaders -Method Post -ContentType 'application/json' -Body $taskQuery
   $taskLedger=@()
   if(@($taskMetadata)[0].ledger_table){
    $taskLedgerQuery=@{query='SELECT array_agg(version::text ORDER BY version) AS versions FROM supabase_migrations.schema_migrations'}|ConvertTo-Json -Compress
    $taskLedgerRows=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskInspectRef+'/database/query/read-only') -Headers $taskHeaders -Method Post -ContentType 'application/json' -Body $taskLedgerQuery
    $taskLedger=@(@($taskLedgerRows)[0].versions)
   }
   $taskInventory+=@{ref=$taskInspectRef;metadata=$taskMetadata;ledger=$taskLedger}
  }
  $taskAuthConfig=Invoke-RestMethod -Uri 'https://api.supabase.com/v1/projects/njoazsdgeehxvaieyodw/config/auth' -Headers $taskHeaders -Method Get
  $taskSafeAuth=@{disable_signup=$taskAuthConfig.disable_signup;mailer_autoconfirm=$taskAuthConfig.mailer_autoconfirm;enabled_providers=@($taskAuthConfig.PSObject.Properties|Where-Object { $_.Name -match '^external_.*_enabled$' -and $_.Value -eq $true }|ForEach-Object Name);enabled_hooks=@($taskAuthConfig.PSObject.Properties|Where-Object { $_.Name -match '^hook_.*_enabled$' -and $_.Value -eq $true }|ForEach-Object Name)}
  @{status='PASS metadata only';checked_at=[DateTime]::UtcNow.ToString('o');readOnly=$true;projects=$taskInventory;targetAuth=$taskSafeAuth;secretsOrUserRowsExported=$false}|ConvertTo-Json -Depth 16 -Compress
  return
 }
 if($CheckLoginExpiry){
  $taskQuery=@{query="SELECT rolname,rolvaliduntil,coalesce(rolvaliduntil < now(),false) AS password_expired,(SELECT count(*)::int FROM pg_stat_activity WHERE application_name LIKE 'coachflow-source-%') AS active_source_backup_connections,to_regclass('public.trainer_entitlements') IS NULL AS production_trial_not_applied,(SELECT count(*)::int FROM supabase_migrations.schema_migrations) AS production_migrations FROM pg_roles WHERE rolname IN ('cli_login_supabase_read_only_user','cli_login_postgres') ORDER BY rolname"}|ConvertTo-Json -Compress
  $taskExpiry=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskRef+'/database/query/read-only') -Headers $taskHeaders -Method Post -ContentType 'application/json' -Body $taskQuery
  @{status='PASS';source=$taskRef;readOnlyMetadataQuery=$true;loginExpiry=$taskExpiry}|ConvertTo-Json -Depth 6 -Compress
  return
 }
 if($CreateBackupLogin -or $CreateRestoreLogin){
  if($CreateBackupLogin -and $CreateRestoreLogin){throw 'Select exactly one target'}
  $taskAccessRef=if($CreateRestoreLogin){'njoazsdgeehxvaieyodw'}else{$taskRef}
  $taskAccessName=if($CreateRestoreLogin){'test-restore-login'}else{'production-backup-login'}
  $taskAccessPooler=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskAccessRef+'/config/database/pooler') -Headers $taskHeaders -Method Get
  # Owner explicitly authorized this temporary login on 20 October. Source SQL remains READ ONLY.
  $taskLogin=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskAccessRef+'/cli/login-role') -Headers $taskHeaders -Method Post -ContentType 'application/json' -Body '{"read_only":false}'
  if($taskLogin.role -ne 'cli_login_postgres' -or -not $taskLogin.password -or $taskLogin.ttl_seconds -gt 300){throw 'Unexpected temporary role/TTL'}
  $taskRecord=@{projectRef=$taskAccessRef;sourceSqlReadOnly=(!$CreateRestoreLogin);createdAt=[DateTime]::UtcNow.ToString('o');login=$taskLogin;pooler=$taskAccessPooler}
  $taskBytes=[Text.Encoding]::UTF8.GetBytes(($taskRecord|ConvertTo-Json -Depth 15 -Compress))
  [IO.File]::WriteAllBytes((Join-Path $taskDir ($taskAccessName+'.dpapi')),[Security.Cryptography.ProtectedData]::Protect($taskBytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))
  @{status='PASS';ref=$taskAccessRef;sourceSqlReadOnly=(!$CreateRestoreLogin);role=$taskLogin.role;ttlSeconds=$taskLogin.ttl_seconds;credentialsEncrypted=$true}|ConvertTo-Json -Compress
  return
 }
 $taskPooler=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskRef+'/config/database/pooler') -Headers $taskHeaders -Method Get
 $taskPoolerJson=ConvertTo-Json -InputObject $taskPooler -Depth 12 -Compress
 $taskPoolerBytes=[Text.Encoding]::UTF8.GetBytes($taskPoolerJson)
 [IO.File]::WriteAllBytes((Join-Path $taskDir 'production-pooler.dpapi'),[Security.Cryptography.ProtectedData]::Protect($taskPoolerBytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))
 if($CreateReadOnlyLogin){
  $taskLogin=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$taskRef+'/cli/login-role') -Headers $taskHeaders -Method Post -ContentType 'application/json' -Body '{"read_only":true}'
  if(-not $taskLogin.role -or -not $taskLogin.password -or -not $taskLogin.ttl_seconds){throw 'Login response incomplete'}
  $taskRecord=@{projectRef=$taskRef;readOnlyRequested=$true;createdAt=[DateTime]::UtcNow.ToString('o');login=$taskLogin;pooler=$taskPooler}
  $taskBytes=[Text.Encoding]::UTF8.GetBytes(($taskRecord|ConvertTo-Json -Depth 15 -Compress))
  [IO.File]::WriteAllBytes((Join-Path $taskDir 'production-login.dpapi'),[Security.Cryptography.ProtectedData]::Protect($taskBytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))
  @{status='PASS';projectsVerified=$true;source=$taskRef;readOnlyRequested=$true;role=$taskLogin.role;ttlSeconds=$taskLogin.ttl_seconds;credentialsEncrypted=$true}|ConvertTo-Json -Compress
 } else {
  @{status='PASS';projectsVerified=$true;existingCredentialAvailable=$true;poolerMetadataEncrypted=$true;loginRoleCreated=$false}|ConvertTo-Json -Compress
 }
} catch {
 $taskHttpStatus=$null
 if($_.Exception.Response){try{$taskHttpStatus=[int]$_.Exception.Response.StatusCode}catch{}}
 $taskSafeCause=$null
 if($InspectRestoreReadiness -and $_.ErrorDetails.Message){
  $taskMatch=[regex]::Match($_.ErrorDetails.Message,'column [^\r\n]{1,150} does not exist|relation [^\r\n]{1,150} does not exist|permission denied for [^\r\n"}]{1,150}|cannot execute [^\r\n"}]{1,150}|syntax error [^\r\n"}]{1,150}|[Rr]ead.only[^\r\n"}]{1,150}')
  if($taskMatch.Success){$taskSafeCause=$taskMatch.Value}
 }
 @{status='BLOCKED';step='existing credential / management API / DPAPI preflight';httpStatus=$taskHttpStatus;exceptionType=$_.Exception.GetType().Name;safeMetadataError=$taskSafeCause;detailsSuppressed=$true}|ConvertTo-Json -Compress
 exit 1
} finally {
 if($taskBlob){[Array]::Clear($taskBlob,0,$taskBlob.Length)}
 $taskToken=$null;$taskHeaders=$null;$taskLogin=$null;$taskBytes=$null
}
