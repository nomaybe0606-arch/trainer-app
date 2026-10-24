$ErrorActionPreference='Stop'
$taskCpu=Get-CimInstance Win32_Processor
if(-not $taskCpu.VirtualizationFirmwareEnabled){throw 'SVM/AMD-V is disabled in BIOS. Enable virtualization before starting this AVD; no BIOS or Windows security changes were made.'}
$env:ANDROID_AVD_HOME='C:\Dev\project\output\android-ota\avd'
$env:ANDROID_USER_HOME='C:\Dev\project\output\android-ota\android-user'
$env:ANDROID_SDK_ROOT='C:\Android\Sdk'
& 'C:\Android\Sdk\emulator\emulator.exe' -accel-check
if($LASTEXITCODE -ne 0){throw 'Android emulator acceleration is unavailable. Configure Windows Hypervisor Platform using the official Android guide.'}
& 'C:\Android\Sdk\emulator\emulator.exe' -avd CoachFlowTrialApi35 -gpu swiftshader -no-window -no-audio -no-snapshot -port 5580
exit $LASTEXITCODE
