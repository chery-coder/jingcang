$ErrorActionPreference='Stop'
$base='http://127.0.0.1:28088'
$pw=(Get-Content 'D:\codex\jingcang\.env'|Where-Object {$_ -match '^JINGCANG_ADMIN_INITIAL_PASSWORD='}|Select-Object -First 1) -split '=',2
$session=New-Object Microsoft.PowerShell.Commands.WebRequestSession
$auth=Invoke-RestMethod ($base+'/api/v1/auth/login') -WebSession $session -Method Post -ContentType 'application/json' -Body (@{username='admin';password=$pw[1].Trim()}|ConvertTo-Json)
if(!$auth.success){throw 'Auth failure'}
$state=Invoke-RestMethod ($base+'/api/v1/mobile/firmware/honor100-priority') -WebSession $session
if(!$state.success -or $state.data.hardwareModel -ne 'MAA-AN00' -or !$state.data.suiteAvailable -or $state.data.firmwareDownloadReady){throw 'Priority status invalid'}
Write-Output ('PRIORITY_MODEL='+$state.data.model+' SKU='+$state.data.hardwareModel)
Write-Output ('ROM_DIRECT_DOWNLOAD='+$state.data.firmwareDownloadReady)
Write-Output ('OFFICIAL_RELEASES='+@($state.data.officialVersions).Count)
Write-Output ('OFFICIAL_SUITE_VERIFIED='+$state.data.suiteAvailable)
$head=Invoke-WebRequest ($base+'/api/v1/mobile/firmware/honor100-suite') -WebSession $session -Method Head -UseBasicParsing
Write-Output ('SUITE_ENDPOINT_HTTP='+$head.StatusCode)
Write-Output ('SUITE_DISPOSITION='+$head.Headers['Content-Disposition'])
if($head.StatusCode -ne 200){throw 'Suite download route is not usable'}
$index=(Invoke-WebRequest $base -UseBasicParsing).Content
if($index -notmatch 'index-B0sMCbF6.js'){throw 'Old Frontend'}
Write-Output 'LATEST_FRONTEND=PASS'
$devices=Invoke-RestMethod ($base+'/api/v1/mobile/devices') -WebSession $session
Write-Output ('BOOTED_DEVICES='+@($devices.data.devices|Where-Object {$_.booted}).Count)
