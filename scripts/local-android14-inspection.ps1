$ErrorActionPreference='Stop'
$root='D:\codex\jingcang'
$line=Get-Content "$root\.env" | Where-Object {$_ -match '^JINGCANG_ADMIN_INITIAL_PASSWORD='} | Select-Object -First 1
$password=($line -split '=',2)[1].Trim()
$base='http://127.0.0.1:28088'
$web=New-Object Microsoft.PowerShell.Commands.WebRequestSession
try {
 $login=Invoke-RestMethod "$base/api/v1/auth/login" -WebSession $web -Method Post -ContentType 'application/json' -Body (@{username='admin';password=$password}|ConvertTo-Json)
 $sessions=Invoke-RestMethod "$base/api/v1/mobile/sessions" -WebSession $web
 $devices=Invoke-RestMethod "$base/api/v1/mobile/devices" -WebSession $web
 Write-Output ('LOGIN='+$login.success)
 foreach($d in $devices.data.devices){Write-Output ("DEVICE ID={0} BOOTED={1} LEASED={2} AVAILABLE={3}" -f $d.id,$d.booted,$d.leased,$d.available)}
 foreach($s in $sessions.data){Write-Output ("LEASE ID={0} DEVICE={1} STATUS={2} MODE={3}" -f $s.id,$s.device_id,$s.status,$s.mode)}
} catch{Write-Output ('ERROR='+$_.Exception.Message);exit 1}
