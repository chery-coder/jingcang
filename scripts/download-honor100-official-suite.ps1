$ErrorActionPreference='Stop'
$folder='D:\codex\jingcang\data\artifacts\honor-100'
New-Item -ItemType Directory -Path $folder -Force | Out-Null
$dest=Join-Path $folder 'HonorSuite_11.0.0.736_official.zip'
$url='https://service.hihonor.com/weknow/servlet/download/public?contextNo=W00066135'
Write-Output 'OFFICIAL_TOOL_DOWNLOAD_START'
Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing -TimeoutSec 180 -MaximumRedirection 8
$size=(Get-Item -LiteralPath $dest).Length
$hash=(Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash
Write-Output ('FILE='+$dest)
Write-Output ('SIZE_BYTES='+$size)
Write-Output ('SHA256='+$hash)
if($size -lt 1000000){throw 'Official package suspiciously small'}
$expected='1052AAC09E9085D0F6FA989BD3CDB87D6FEC8C431165568B8788E47291B29CEA'
if($hash -ne $expected){throw 'Official site SHA256 does not match; do not execute this installer'}
Write-Output 'OFFICIAL_TOOL_SHA256_VERIFIED'
