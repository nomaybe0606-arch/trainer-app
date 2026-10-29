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



[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$op=[Console]::In.ReadToEnd()|ConvertFrom-Json
$ref='njoazsdgeehxvaieyodw';$h=@{Authorization=('Bearer '+$taskToken)}
$projects=Invoke-RestMethod -Uri 'https://api.supabase.com/v1/projects' -Headers $h -Method Get
$p=@($projects|Where-Object id -eq $ref)
if($p.Count -ne 1 -or $p[0].name -ne 'DELETE-ME-CoachFlow' -or $p[0].status -ne 'ACTIVE_HEALTHY'){throw 'Exact Test identity gate'}
$uri='https://api.supabase.com/v1/projects/'+$ref+'/config/auth'
if($op.operation -eq 'signup'){
 if($op.disableSignup -isnot [bool]){throw 'Boolean required'}
 $body=@{disable_signup=$op.disableSignup}|ConvertTo-Json -Compress
 $null=Invoke-RestMethod -Uri $uri -Headers $h -Method Patch -ContentType 'application/json' -Body $body
}elseif($op.operation -ne 'read'){throw 'Operation denied'}
$r=Invoke-RestMethod -Uri $uri -Headers $h -Method Get
[Console]::Write((@{disableSignup=$r.disable_signup;autoconfirm=$r.mailer_autoconfirm}|ConvertTo-Json -Compress))
}catch{[Console]::Error.WriteLine('Test-only Auth config operation failed; details suppressed');exit 1}
