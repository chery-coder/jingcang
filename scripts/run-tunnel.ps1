$project = Split-Path -Parent $PSScriptRoot
$tokenFile = Join-Path $project 'deploy\.env.tunnel-token'
if (-not (Test-Path $tokenFile)) {
    throw "Tunnel token file not found at $tokenFile"
}
$content = Get-Content -Raw $tokenFile
if ($content -notmatch '(?m)^TUNNEL_TOKEN=(.+)$') {
    throw "Invalid TUNNEL_TOKEN in $tokenFile"
}
$tunnelToken = $Matches[1].Trim()

$cloudflaredPath = "C:\Program Files (x86)\cloudflared\cloudflared.exe"
if (-not (Test-Path $cloudflaredPath)) {
    $cloudflaredPath = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
}

Write-Host "Starting Cloudflare Tunnel (HTTP2 protocol) to map https://api.jingguohua.cc.cd -> http://127.0.0.1:8088 ..."
& $cloudflaredPath tunnel run --protocol http2 --token $tunnelToken
