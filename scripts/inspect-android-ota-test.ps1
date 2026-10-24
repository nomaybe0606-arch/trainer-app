param([string]$Apk='C:\Dev\project\output\android-ota\CoachFlow-Test-baseline-v3.apk')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$taskZip=[IO.Compression.ZipFile]::OpenRead($Apk)
function Read-TaskZipText([string]$entryName) { $entry=$taskZip.GetEntry($entryName); if($null -eq $entry){throw "Missing APK entry: $entryName"};$reader=[IO.StreamReader]::new($entry.Open());try{return $reader.ReadToEnd()}finally{$reader.Dispose()} }
try {
 $native=Read-TaskZipText 'assets/coachflow-native.json' | ConvertFrom-Json
 $config=Read-TaskZipText 'assets/capacitor.config.json' | ConvertFrom-Json
 $release=Read-TaskZipText 'assets/public/app-version.json' | ConvertFrom-Json
 $scripts=@($taskZip.Entries | Where-Object {$_.FullName -match '^assets/public/assets/.*\.js$'})
 $hasProductionRef=$false;$hasPrivateFile=$false;$hasTrial=$false;$hasOta=$false
 foreach($entry in $scripts){$script=Read-TaskZipText $entry.FullName;if($script.Contains('hcmkxgdavtxeeekvucis')){$hasProductionRef=$true};if($script.Contains('get_my_entitlement') -and $script.Contains('begin_workouts')){$hasTrial=$true};if($script.Contains('downloadBundle') -and $script.Contains('setNextBundle')){$hasOta=$true}}
 foreach($entry in $taskZip.Entries){if($entry.FullName -match '(private\.pem|\.p12|https-password)$'){$hasPrivateFile=$true}}
 $result=[pscustomobject]@{application_id=$native.applicationId;environment=$native.environment;supabase_ref=$native.supabaseRef;channel=$native.channel;runtime=$native.runtime;app_name=$config.appName;config_app_id=$config.appId;server_url_set=[bool]$config.server.url;auto_update=$config.plugins.LiveUpdate.autoUpdateStrategy;ready_timeout=$config.plugins.LiveUpdate.readyTimeout;auto_block=$config.plugins.LiveUpdate.autoBlockRolledBackBundles;public_key_matches=$native.publicKey -eq $config.plugins.LiveUpdate.publicKey;has_trial_protocol=$hasTrial;has_ota_protocol=$hasOta;production_ref_in_web_assets=$hasProductionRef;private_key_in_apk=$hasPrivateFile;build_id=$release.buildId;apk_sha256=(Get-FileHash -LiteralPath $Apk -Algorithm SHA256).Hash.ToLower()}
 if($result.application_id -ne 'com.coachflow.app.test' -or $result.config_app_id -ne $result.application_id -or $result.supabase_ref -ne 'njoazsdgeehxvaieyodw' -or $hasProductionRef -or $hasPrivateFile -or -not $result.public_key_matches -or -not $hasTrial -or -not $hasOta -or $result.auto_update -ne 'none'){throw 'Test APK isolation or OTA contract validation failed'}
 $result | ConvertTo-Json -Compress
} finally {$taskZip.Dispose()}
