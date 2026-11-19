$ErrorActionPreference='Stop'
$root='D:\codex\jingcang\data\test-apks'
New-Item -ItemType Directory -Force $root | Out-Null
$manifest=Join-Path $root 'AndroidManifest.xml'
$xml='<?xml version="1.0" encoding="utf-8"?><manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.jingcang.mobile.smoke" android:versionCode="1" android:versionName="1.0"><uses-sdk android:minSdkVersion="24" android:targetSdkVersion="28" /><application android:label="JingCang APK Smoke" android:hasCode="false" /></manifest>'
[System.IO.File]::WriteAllText($manifest,$xml,[System.Text.Encoding]::UTF8)
$assets=Join-Path $root 'assets';New-Item -ItemType Directory -Force $assets|Out-Null
$file=Join-Path $assets 'test-payload.bin'
if(!(Test-Path $file)){
 $rng=New-Object System.Security.Cryptography.RNGCryptoServiceProvider
 $bytes=New-Object byte[] (10*1024*1024)
 $rng.GetBytes($bytes)
 [System.IO.File]::WriteAllBytes($file,$bytes)
 $rng.Dispose()
}
$sdk='C:\Users\A\AppData\Local\Android\Sdk\build-tools\36.0.0'
$android='C:\Users\A\AppData\Local\Android\Sdk\platforms\android-37.0\android.jar'
& (Join-Path $sdk 'aapt.exe') package -f -M $manifest -I $android -F (Join-Path $root 'unsigned.apk') -A $assets
if($LASTEXITCODE -ne 0){throw 'AAPT failed'}
& (Join-Path $sdk 'zipalign.exe') -f -p 4 (Join-Path $root 'unsigned.apk') (Join-Path $root 'aligned.apk')
if($LASTEXITCODE -ne 0){throw 'ZIPALIGN failed'}
$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'
& (Join-Path $sdk 'apksigner.bat') sign --ks 'C:\Users\A\.android\debug.keystore' --ks-pass 'pass:android' --key-pass 'pass:android' --out (Join-Path $root 'jingcang-smoke-large.apk') (Join-Path $root 'aligned.apk')
if($LASTEXITCODE -ne 0){throw 'APK signing failed'}
& (Join-Path $sdk 'apksigner.bat') verify --verbose (Join-Path $root 'jingcang-smoke-large.apk')
if($LASTEXITCODE -ne 0){throw 'APK signature invalid'}
Write-Output ('SMOKE_APK_BYTES='+(Get-Item (Join-Path $root 'jingcang-smoke-large.apk')).Length)
Write-Output 'SMOKE_APK_READY=PASS'
