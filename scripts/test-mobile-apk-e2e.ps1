$ErrorActionPreference='Stop'
$base='http://127.0.0.1:28088'
$apk='D:\codex\jingcang\data\test-apks\jingcang-smoke-large.apk'
$package='com.jingcang.mobile.smoke'
if((Get-Item $apk).Length -le 8*1024*1024){throw 'Test APK must exceed previous 8 MiB limit'}
$pre=(& adb -s emulator-5554 shell pm path $package 2>$null | Out-String)
if($pre -match 'package:'){throw 'Test package already installed; refusing to overwrite'}
$line=Get-Content D:\codex\jingcang\.env | Where-Object {$_ -match '^JINGCANG_ADMIN_INITIAL_PASSWORD='} | Select-Object -First 1
$password=($line -split '=',2)[1].Trim()
$web=New-Object Microsoft.PowerShell.Commands.WebRequestSession
$auth=Invoke-RestMethod ($base+'/api/v1/auth/login') -Method Post -WebSession $web -ContentType 'application/json' -Body (@{username='admin';password=$password}|ConvertTo-Json)
if(!$auth.success){throw 'Login failed'}
$s=Invoke-RestMethod ($base+'/api/v1/mobile/sessions') -WebSession $web
$lease=@($s.data | Where-Object {$_.status -eq 'READY' -and $_.device_id -eq 'emulator-5554'} | Select-Object -First 1)
if($lease.Count -ne 1){throw 'Android14 active session unavailable'}
$id=$lease[0].id
$installed=$false
try{
  $payload=@{base64=[Convert]::ToBase64String([System.IO.File]::ReadAllBytes($apk))}|ConvertTo-Json -Compress
  Write-Output ('APK_BYTES='+(Get-Item $apk).Length+' REQUEST_CHARS='+$payload.Length)
  $stopwatch=[System.Diagnostics.Stopwatch]::StartNew()
  $result=Invoke-RestMethod ($base+'/api/v1/mobile/sessions/'+[Uri]::EscapeDataString($id)+'/install') -WebSession $web -Method Post -ContentType 'application/json' -Body ([System.Text.Encoding]::UTF8.GetBytes($payload)) -TimeoutSec 235
  $stopwatch.Stop()
  if(!$result.success){throw 'API response not successful'}
  $found=(& adb -s emulator-5554 shell pm path $package | Out-String)
  if($found -notmatch 'package:'){throw 'Android package manager did not report installed package'}
  $installed=$true
  Write-Output ('APK_INSTALL_E2E=PASS DURATION_MS='+$stopwatch.ElapsedMilliseconds)
  $list=Invoke-RestMethod ($base+'/api/v1/mobile/sessions/'+[Uri]::EscapeDataString($id)+'/apps') -WebSession $web
  if(@($list.data.packages) -notcontains $package){throw 'Installed app absent from JingCang app list'}
  Write-Output 'APK_IN_APP_LIST=PASS'
}finally{
  if($installed -or ((& adb -s emulator-5554 shell pm path $package | Out-String) -match 'package:')){
    $action=Invoke-RestMethod ($base+'/api/v1/mobile/sessions/'+[Uri]::EscapeDataString($id)+'/actions') -WebSession $web -Method Post -ContentType 'application/json' -Body (@{type='uninstallApp';package=$package}|ConvertTo-Json)
    if(!$action.success){throw 'Cleanup uninstall failed'}
    if((& adb -s emulator-5554 shell pm path $package | Out-String) -match 'package:'){throw 'Cleanup app still installed'}
    Write-Output 'APK_UNINSTALL_CLEANUP=PASS'
  }
}
