param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows -and $PSVersionTable.PSEdition -ne 'Desktop') { throw 'Windows DPAPI is required.' }
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskPrivate = [IO.Path]::GetFullPath((Join-Path $taskRoot 'output\backup-restore-20261016\private'))
if (-not $taskPrivate.StartsWith($taskRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Private directory escaped workspace.' }
$taskIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$taskSid = $taskIdentity.User
$taskSystem = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')

function Set-TaskPrivateAcl([string]$Path, [bool]$Directory) {
    if ($Directory) {
        $acl = [Security.AccessControl.DirectorySecurity]::new()
        $inheritance = [Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
    } else {
        $acl = [Security.AccessControl.FileSecurity]::new()
        $inheritance = [Security.AccessControl.InheritanceFlags]::None
    }
    $acl.SetAccessRuleProtection($true, $false)
    $acl.SetOwner($taskSid)
    foreach ($sid in @($taskSid, $taskSystem)) {
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
            $sid, [Security.AccessControl.FileSystemRights]::FullControl,
            $inheritance, [Security.AccessControl.PropagationFlags]::None,
            [Security.AccessControl.AccessControlType]::Allow))
    }
    Set-Acl -LiteralPath $Path -AclObject $acl
    $actual = Get-Acl -LiteralPath $Path
    if (-not $actual.AreAccessRulesProtected) { throw 'ACL inheritance not disabled.' }
    foreach ($rule in $actual.Access) {
        $sid = $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
        if ($sid -notin @($taskSid.Value, $taskSystem.Value)) { throw 'Unexpected ACL principal.' }
    }
}

New-Item -ItemType Directory -Path $taskPrivate -Force | Out-Null
Set-TaskPrivateAcl $taskPrivate $true

if ($SelfTest) {
    # Synthetic value only; no prompt, database connection or existing credentials accessed.
    $probe = Join-Path $taskPrivate 'dpapi-selftest.tmp'
    if (Test-Path -LiteralPath $probe) { throw 'Unexpected existing probe; refusing overwrite.' }
    try {
        $dummy = ConvertTo-SecureString 'synthetic-dpapi-validation-only' -AsPlainText -Force
        $cipher = ConvertFrom-SecureString $dummy
        Set-Content -LiteralPath $probe -Value $cipher -Encoding ascii -NoNewline
        Set-TaskPrivateAcl $probe $false
        $restored = ConvertTo-SecureString (Get-Content -LiteralPath $probe -Raw)
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($restored)
        try {
            if ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) -ne 'synthetic-dpapi-validation-only') { throw 'DPAPI roundtrip failed.' }
        } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
        Write-Output 'PASS: synthetic Windows CurrentUser DPAPI roundtrip and restricted ACL; no database access.'
    } finally {
        if (Test-Path -LiteralPath $probe) { Remove-Item -LiteralPath $probe -Force }
        if ($dummy) { $dummy.Dispose() }
        if ($restored) { $restored.Dispose() }
    }
    exit 0
}

Write-Output 'Save EXISTING database passwords locally. No database connection or password reset will occur.'
Write-Output 'Do not enter Supabase account password, anon key, service_role key, or access token.'
foreach ($item in @(
    @{Name='production';Ref='hcmkxgdavtxeeekvucis'},
    @{Name='test';Ref='njoazsdgeehxvaieyodw'}
)) {
    $file = Join-Path $taskPrivate ($item.Name + '.password.dpapi')
    if (Test-Path -LiteralPath $file) { throw ('Credential file already exists; refusing overwrite: ' + $item.Name) }
    $secret = Read-Host ('Existing DATABASE password for ' + $item.Name + ' [' + $item.Ref + ']') -AsSecureString
    try {
        if ($secret.Length -eq 0) { throw 'Empty password. Nothing written for this project.' }
        $cipher = ConvertFrom-SecureString $secret
        Set-Content -LiteralPath $file -Value $cipher -Encoding ascii -NoNewline
        Set-TaskPrivateAcl $file $false
    } finally { $secret.Dispose() }
    Write-Output ('Saved encrypted credential for ' + $item.Name + '; password not displayed.')
}
Write-Output 'Done. Tell the agent only: local database passwords prepared. Do not send credentials in chat.'
