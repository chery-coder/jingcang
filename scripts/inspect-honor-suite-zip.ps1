$ErrorActionPreference='Stop'
$zip='D:\codex\jingcang\data\artifacts\honor-100\HonorSuite_11.0.0.736_official.zip'
$dest='D:\codex\jingcang\data\artifacts\honor-100\quarantine-inspect'
New-Item -ItemType Directory -Path $dest -Force | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=[System.IO.Compression.ZipFile]::OpenRead($zip)
try {
 Write-Output ('ENTRY_COUNT='+$archive.Entries.Count)
 foreach($entry in $archive.Entries | Select-Object -First 20){Write-Output ('ENTRY='+$entry.FullName+' SIZE='+$entry.Length)}
}finally{$archive.Dispose()}
