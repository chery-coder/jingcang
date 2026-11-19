$ErrorActionPreference='Stop'
$base='http://127.0.0.1:28088'
$raw=Get-Content 'D:\codex\jingcang\.env' | Where-Object {$_ -match '^JINGCANG_ADMIN_INITIAL_PASSWORD='} | Select-Object -First 1
$password=($raw -split '=',2)[1].Trim()
$web=New-Object Microsoft.PowerShell.Commands.WebRequestSession
$auth=Invoke-RestMethod ($base+'/api/v1/auth/login') -Method Post -WebSession $web -ContentType 'application/json' -Body (@{username='admin';password=$password}|ConvertTo-Json)
if(!$auth.success){throw 'Auth failed'}
$cap=Invoke-RestMethod ($base+'/api/v1/mobile/capabilities') -WebSession $web
if(!$cap.success){throw 'Capabilities unavailable'}
foreach($d in @($cap.data.diagnostics)){
 Write-Output ('DEVICE='+$d.id+' CHROME='+$d.chromeVersion+' DRIVER_READY='+$d.chromedriverReady+' DRIVER_ERROR='+$d.driverError)
}
$a14=@($cap.data.diagnostics | Where-Object {$_.id -eq 'emulator-5554'})
$a7=@($cap.data.diagnostics | Where-Object {$_.id -eq 'emulator-5580'})
if($a14.Count -ne 1 -or !$a14[0].chromedriverReady){throw 'Android14 ChromeDriver not ready'}
if($a7.Count -ne 1 -or $a7[0].chromedriverReady){throw 'Android7 incorrectly reported supported'}
Write-Output 'CHROMEDRIVER_PER_DEVICE_DIAGNOSTICS=PASS'
