$ErrorActionPreference='Stop'
$directory='D:\codex\jingcang-mobile-toolchain\chromedriver-113'
New-Item -ItemType Directory -Force $directory | Out-Null
$url='https://chromedriver.storage.googleapis.com/113.0.5672.63/chromedriver_win32.zip'
$zip=Join-Path $directory 'chromedriver_win32.zip'
Invoke-WebRequest -Uri $url -OutFile $zip -TimeoutSec 120 -UseBasicParsing
Expand-Archive -LiteralPath $zip -DestinationPath $directory -Force
$exe=Join-Path $directory 'chromedriver.exe'
if(!(Test-Path $exe)){throw 'ChromeDriver missing'}
$version=& $exe --version
if($version -notmatch '^ChromeDriver 113\.0\.5672\.63'){throw ('Unexpected driver: '+$version)}
Write-Output ('CHROMEDRIVER_VERIFIED='+$version)
Write-Output ('DRIVER_SHA256='+(Get-FileHash $exe -Algorithm SHA256).Hash)
