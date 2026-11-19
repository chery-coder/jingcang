$ErrorActionPreference='Stop'
$base='http://127.0.0.1:28088'
$pw=(Get-Content 'D:\codex\jingcang\.env' | Where-Object {$_ -match '^JINGCANG_ADMIN_INITIAL_PASSWORD='} | Select-Object -First 1) -split '=',2
if($pw.Count -ne 2){throw 'Admin credential not available'}
$web=New-Object Microsoft.PowerShell.Commands.WebRequestSession
$a=Invoke-RestMethod ($base+'/api/v1/auth/login') -Method Post -WebSession $web -ContentType 'application/json' -Body (@{username='admin';password=$pw[1].Trim()}|ConvertTo-Json)
if(!$a.success){throw 'Admin authentication unavailable'}
$imgs=Invoke-RestMethod ($base+'/api/v1/mobile/system-images') -WebSession $web
$image=@($imgs.data.images|Where-Object {$_.apiLevel -eq 19 -and $_.flavor -eq 'google_apis' -and $_.abi -eq 'x86'})
if($image.Count -ne 1){throw 'Android 4.4 API19 google_apis x86 system image not available'}
$p=Invoke-RestMethod ($base+'/api/v1/mobile/profiles') -WebSession $web
Write-Output ('CAPACITY='+($p.data.capacity|ConvertTo-Json -Compress))
$id='JingCang_Test_API19_x86'
$present=@($p.data.profiles|Where-Object {$_.id -eq $id})
if($present.Count -eq 0){
 $created=Invoke-RestMethod ($base+'/api/v1/mobile/profiles/create') -Method Post -WebSession $web -ContentType 'application/json' -Body '{"apiLevel":19}'
 if(!$created.success){throw 'AVD create not successful'}
 Write-Output ('CREATED_AVD='+$created.data.id)
}else{Write-Output ('EXISTING_AVD='+$present[0].id)}
$p2=Invoke-RestMethod ($base+'/api/v1/mobile/profiles') -WebSession $web
$avd=@($p2.data.profiles|Where-Object {$_.id -eq $id})
if($avd.Count -ne 1){throw 'AVD missing after create'}
if($avd[0].apiLevel -ne 19){throw 'Wrong AVD API level'}
$path='C:\Users\A\.android\avd\JingCang_Test_API19_x86.avd\config.ini'
$config=Get-Content $path
foreach($line in @('target=android-19','PlayStore.enabled=false','hw.ramSize=1536','hw.lcd.width=720','hw.lcd.height=1280')){
 if(@($config | Where-Object {$_ -eq $line}).Count -ne 1){throw ('Expected configuration missing or duplicated: '+$line)}
}
Write-Output ('ANDROID_44_AVD_CREATED_AND_CONFIGURED=PASS API='+$avd[0].apiLevel+' IMAGE='+$avd[0].systemImage)
Write-Output ('ANDROID_44_AVD_MANAGED='+$avd[0].managed+' STATE='+$avd[0].lifecycle.status)
