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
$query=[Console]::In.ReadToEnd()
$ref='njoazsdgeehxvaieyodw'
$headers=@{Authorization=('Bearer '+$taskToken)}
$r=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$ref+'/database/query') -Headers $headers -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes((@{query=$query}|ConvertTo-Json -Compress)))
[Console]::Write((ConvertTo-Json -InputObject @($r) -Depth 100 -Compress))
}catch{[Console]::Error.WriteLine('Test management SQL failed; HTTP='+$(if($_.Exception.Response){[int]$_.Exception.Response.StatusCode}else{'n/a'})+'; details suppressed');exit 1}
