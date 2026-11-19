$ErrorActionPreference='Stop'
$dir='D:\codex\jingcang\data\artifacts\honor-100'
$from=Join-Path $dir 'quarantine-inspect\Software\HonorSuite_11.0.0.736.exe'
$to=Join-Path $dir 'HonorSuite_11.0.0.736.exe'
$expected='1052AAC09E9085D0F6FA989BD3CDB87D6FEC8C431165568B8788E47291B29CEA'
if((Get-FileHash $from -Algorithm SHA256).Hash -ne $expected){throw 'SHA256 mismatch'}
if((Get-AuthenticodeSignature $from).Status -ne 'Valid'){throw 'Code signature invalid'}
Copy-Item $from $to -Force
if((Get-FileHash $to -Algorithm SHA256).Hash -ne $expected){throw 'Copied SHA256 mismatch'}
$data=@{
 model='荣耀100';hardwareModel='MAA-AN00';codeName='Mia';region='CN';
 source='https://www.honor.com/cn/tech/honor-suite/';
 officialFirmwareDirectUrlAvailable=$false;
 firmwareDownloadStatus='awaiting_verified_official_direct_package';
 suite=@{file='HonorSuite_11.0.0.736.exe';version='11.0.0.736';sha256=$expected;validated=$true;kind='Windows PC companion, not firmware';publisher='Honor Device Co., Ltd.'};
 releases=@(
 @{version='10.0.0.170';published='2026-07-22';source='https://club.honor.com/cn/thread-30306680-1-1.html';distribution='device_ota'},
 @{version='10.0.0.150';published='2026-04-14';source='https://club.honor.com/thread-30151024-1-1.html';distribution='device_ota'},
 @{version='10.0.0.135';published='2026-03-12';source='https://club.honor.com/cn/thread-30090600-1-1.html';distribution='device_ota'}
 )
}
($data|ConvertTo-Json -Depth 6)|Set-Content (Join-Path $dir 'honor100-source-status.json') -Encoding UTF8
Write-Output ('VERIFIED_HELPER='+$to)
Write-Output ('FILE_BYTES='+(Get-Item $to).Length)
Write-Output ('MODEL=MAA-AN00 FIRMWARE_STATUS=no_verified_direct_file')
