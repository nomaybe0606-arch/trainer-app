param([string]$Serial='emulator-5580')
$ErrorActionPreference='Stop'
$taskApk='C:\Dev\project\output\android-ota\CoachFlow-Test-baseline-v3.apk'
powershell.exe -NoProfile -NonInteractive -File C:\Dev\project\scripts\inspect-android-ota-test.ps1 -Apk $taskApk
if($LASTEXITCODE -ne 0){throw 'Refusing installation: APK must be the isolated com.coachflow.app.test variant'}
& 'C:\Android\Sdk\platform-tools\adb.exe' -s $Serial install -r $taskApk
if($LASTEXITCODE -ne 0){throw 'Test APK installation failed; no uninstall or data clearing was attempted'}
& 'C:\Android\Sdk\platform-tools\adb.exe' -s $Serial reverse tcp:48761 tcp:48761
