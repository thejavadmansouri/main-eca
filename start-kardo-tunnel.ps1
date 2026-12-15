# Warehouse OS (Kardo) — Reverse SSH Tunnel to Ferdowsi Cloud VPS
# Forwards remote VPS 127.0.0.1:13001 -> local Kardo Web 127.0.0.1:3001
# sslh (:22) multiplexes SSH (:2222) + HTTP (nginx :80 -> 127.0.0.1:13001)
# Kardo Web rewrites /__kardo_api/* -> local API 127.0.0.1:3000/*

$ErrorActionPreference = 'Continue'
$Host.UI.RawUI.WindowTitle = 'Kardo Reverse Tunnel -> http://linux.ferdowsi.cloud:2813'

$SshHost = 'linux.ferdowsi.cloud'
$SshPort = 2813
$SshUser = 'ubuntu'
$KeyPath = Join-Path $env:USERPROFILE '.ssh\id_ed25519_kardo'
$LocalWebPort = 3001
$RemoteBindPort = 13001

if (-not (Test-Path $KeyPath)) {
    Write-Host "ERROR: SSH key not found at $KeyPath" -ForegroundColor Red
    exit 1
}

Write-Host ''
Write-Host '  Kardo Reverse SSH Tunnel (Ferdowsi Cloud)' -ForegroundColor Cyan
Write-Host '  -------------------------------------------------------' -ForegroundColor DarkGray
Write-Host ("  Public URL:  http://{0}:{1}" -f $SshHost, $SshPort) -ForegroundColor Green
Write-Host ("  Local Web:   http://127.0.0.1:{0}" -f $LocalWebPort) -ForegroundColor White
Write-Host ("  VPS Target:  {0}@{1}:{2} (127.0.0.1:{3})" -f $SshUser, $SshHost, $SshPort, $RemoteBindPort) -ForegroundColor Yellow
Write-Host '  VPS Proxy:   sslh (:22) -> nginx (:80) -> 127.0.0.1:13001' -ForegroundColor DarkCyan
Write-Host '  -------------------------------------------------------' -ForegroundColor DarkGray
Write-Host ''

while ($true) {
    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Write-Host "[$ts] Connecting tunnel to http://$SshHost`:$SshPort ..." -ForegroundColor Cyan

    & ssh.exe `
        -i $KeyPath `
        -N `
        -o BatchMode=yes `
        -o ExitOnForwardFailure=yes `
        -o ServerAliveInterval=15 `
        -o ServerAliveCountMax=3 `
        -o TCPKeepAlive=yes `
        -o StrictHostKeyChecking=accept-new `
        -p $SshPort `
        -R ("127.0.0.1:{0}:127.0.0.1:{1}" -f $RemoteBindPort, $LocalWebPort) `
        ("{0}@{1}" -f $SshUser, $SshHost)

    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Write-Host "[$ts] Tunnel disconnected (exit=$LASTEXITCODE). Reconnecting in 3s..." -ForegroundColor Yellow
    Start-Sleep -Seconds 3
}
