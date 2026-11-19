# Existing Windows credential is used in memory only. Production is read-only.
$ErrorActionPreference='Stop'
try {
 $source=Get-Content -LiteralPath 'scripts/lib/hostedM41Test.ps1' -Raw -Encoding UTF8
 $prefix=$source.Substring(0,$source.IndexOf('[Console]::InputEncoding'))
 # Reuse only the existing credential-reader code, within our own try block.
 $prefix=$prefix.Substring($prefix.IndexOf(' Add-Type'))
 Invoke-Expression $prefix
 [Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
 [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
 $op=[Console]::In.ReadToEnd()|ConvertFrom-Json
 $testRef='njoazsdgeehxvaieyodw';$prodRef='hcmkxgdavtxeeekvucis'
 $headers=@{Authorization=('Bearer '+$taskToken)}
 $projects=Invoke-RestMethod -Uri 'https://api.supabase.com/v1/projects' -Headers $headers -Method Get
 if($op.mode -eq 'inventory'){
  $safe=@($projects|Where-Object {$_.id -in @($testRef,$prodRef)}|ForEach-Object {@{id=$_.id;name=$_.name;status=$_.status;region=$_.region;databaseHost=$_.database.host}})
  [Console]::Write((ConvertTo-Json -InputObject $safe -Depth 20 -Compress));exit 0
 }
 $ref=[string]$op.ref
 if($ref -notin @($testRef,$prodRef)){throw 'Unreviewed project'}
 $project=@($projects|Where-Object id -eq $ref)
 if($project.Count -ne 1 -or $project[0].status -ne 'ACTIVE_HEALTHY'){throw 'Identity/health gate'}
 if($ref -eq $testRef -and $project[0].name -ne 'DELETE-ME-CoachFlow'){throw 'Test identity gate'}
 if($op.mode -eq 'read'){$endpoint='/database/query/read-only'}
 elseif($op.mode -eq 'test-write' -and $ref -eq $testRef -and $ref -ne $prodRef -and $op.testApproved -eq $true){$endpoint='/database/query'}
 else{throw 'Only read-only production or explicitly pinned Test operations allowed'}
 $body=@{query=[string]$op.query}|ConvertTo-Json -Compress
 $result=Invoke-RestMethod -Uri ('https://api.supabase.com/v1/projects/'+$ref+$endpoint) -Headers $headers -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
 [Console]::Write((ConvertTo-Json -InputObject @($result) -Depth 100 -Compress))
}catch{
 [Console]::Error.WriteLine('M44 management request failed; HTTP='+$(if($_.Exception.Response){[int]$_.Exception.Response.StatusCode}else{'n/a'})+'; details suppressed')
 exit 1
}
