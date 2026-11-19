$ErrorActionPreference='Stop'
$zip='D:\codex\jingcang\data\artifacts\honor-100\HonorSuite_11.0.0.736_official.zip'
$dest='D:\codex\jingcang\data\artifacts\honor-100\quarantine-inspect'
Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
$exe=Join-Path $dest 'Software\HonorSuite_11.0.0.736.exe'
$hash=(Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash
Write-Output ('EXE_SHA256='+$hash)
Write-Output ('EXE_SIZE='+(Get-Item $exe).Length)
$sig=Get-AuthenticodeSignature -LiteralPath $exe
Write-Output ('SIGNATURE_STATUS='+$sig.Status)
Write-Output ('SIGNER_SUBJECT='+$sig.SignerCertificate.Subject)
Write-Output ('SIGNER_THUMBPRINT='+$sig.SignerCertificate.Thumbprint)
if($hash -eq '1052AAC09E9085D0F6FA989BD3CDB87D6FEC8C431165568B8788E47291B29CEA'){Write-Output 'OFFICIAL_EXE_HASH_VERIFIED'}else{Write-Output 'OFFICIAL_EXE_HASH_MISMATCH'}
