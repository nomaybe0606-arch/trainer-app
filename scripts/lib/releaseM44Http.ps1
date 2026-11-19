$ErrorActionPreference='Stop'
try{
 [Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
 [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
 $op=[Console]::In.ReadToEnd()|ConvertFrom-Json
 $uri=[Uri]$op.url
 if($uri.Scheme -ne 'https' -or $uri.Host -notin @('trainer-app-umber.vercel.app','api.vercel.com','hcmkxgdavtxeeekvucis.supabase.co')){throw 'Unreviewed GET origin'}
 $headers=@{};if($op.headers){foreach($p in $op.headers.PSObject.Properties){$headers[$p.Name]=[string]$p.Value}}
 $r=Invoke-WebRequest -Uri $uri -Method Get -Headers $headers -MaximumRedirection 0 -TimeoutSec 25
 [Console]::Write((@{status=[int]$r.StatusCode;bodyBase64=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$r.Content));cache=[string]$r.Headers['Cache-Control']}|ConvertTo-Json -Compress))
}catch{[Console]::Write((@{status=$(if($_.Exception.Response){[int]$_.Exception.Response.StatusCode}else{0});bodyBase64='';error='Read-only GET failed; details suppressed'}|ConvertTo-Json -Compress))}
