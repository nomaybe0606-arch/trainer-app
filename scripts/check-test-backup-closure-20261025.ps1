$ErrorActionPreference='Stop'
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

$ref='njoazsdgeehxvaieyodw';$h=@{Authorization=('Bearer '+$taskToken)}
$projects=Invoke-RestMethod -Uri 'https://api.supabase.com/v1/projects' -Headers $h -Method Get
$p=@($projects|Where-Object id -eq $ref);if($p.Count -ne 1 -or $p[0].name -ne 'DELETE-ME-CoachFlow'){throw 'Exact Test gate'}
$q=@{query="SELECT (SELECT rolvaliduntil<clock_timestamp() FROM pg_roles WHERE rolname='cli_login_postgres') temporary_login_expired,(SELECT count(*)::int FROM pg_stat_activity WHERE application_name='coachflow-test-m39-readonly-backup') own_source_connections"}|ConvertTo-Json -Compress
$r=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$ref+'/database/query/read-only') -Headers $h -Method Post -ContentType 'application/json' -Body $q
@{target=$ref;readOnly=$true;temporaryLoginExpired=@($r)[0].temporary_login_expired;ownBackupConnections=@($r)[0].own_source_connections;productionContacted=$false}|ConvertTo-Json -Compress
}catch{[Console]::Error.WriteLine('Closure read-only check failed; details suppressed');exit 1}
