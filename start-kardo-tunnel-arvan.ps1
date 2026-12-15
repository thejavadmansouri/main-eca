# Warehouse OS (Kardo) — Reverse SSH Tunnel to ArvanCloud VPS (95.38.177.36)
# Forwards remote VPS 127.0.0.1:13001 -> local Kardo Web 127.0.0.1:3001
# Nginx on VPS proxies port 80 -> 127.0.0.1:13001
# Kardo Web rewrites /__kardo_api/* -> local API 127.0.0.1:3000/*

$ErrorActionPreference = 'Continue'
$Host.UI.RawUI.WindowTitle = 'Kardo Tunnel (ArvanCloud) -> http://95.38.177.36'

$SshHost = '95.38.177.36'
$SshPort = 22
$SshUser = 'root'
$KeyPath = Join-Path $env:USERPROFILE '.ssh\id_ed25519_kardo'
$GitSsh = 'C:\Program Files\Git\usr\bin\ssh.exe'
$SshExe = if (Test-Path $GitSsh) { $GitSsh } else { 'ssh.exe' }
$LocalWebPort = 3001
$RemoteBindPort = 13001

if (-not (Test-Path $KeyPath)) {
    Write-Host "ERROR: SSH key not found at $KeyPath" -ForegroundColor Red
    Read-Host 'Press Enter to exit'
    exit 1
}

function Test-LocalPort([int]$Port) {
    try {
        $c = New-Object System.Net.Sockets.TcpClient
        $iar = $c.BeginConnect('127.0.0.1', $Port, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne(400)
        if (-not $ok) { $c.Close(); return $false }
        $c.EndConnect($iar)
        $c.Close()
        return $true
    } catch {
        return $false
    }
}

Write-Host ''
Write-Host '  =======================================================' -ForegroundColor Cyan
Write-Host '   Kardo Reverse SSH Tunnel — ArvanCloud' -ForegroundColor Cyan
Write-Host '  =======================================================' -ForegroundColor Cyan
Write-Host ("   Public URL:  http://{0}" -f $SshHost) -ForegroundColor Green
Write-Host ("   Local Web:   http://127.0.0.1:{0}" -f $LocalWebPort) -ForegroundColor White
Write-Host ("   VPS Target:  {0}@{1}:{2} (127.0.0.1:{3})" -f $SshUser, $SshHost, $SshPort, $RemoteBindPort) -ForegroundColor Yellow
Write-Host ("   SSH Binary:  {0}" -f $SshExe) -ForegroundColor Gray
Write-Host '  =======================================================' -ForegroundColor Cyan
Write-Host ''

if (-not (Test-LocalPort $LocalWebPort)) {
    Write-Host "  [!] Warning: Kardo Web is not running on port $LocalWebPort yet." -ForegroundColor Yellow
    Write-Host '      Start Kardo first (start-dev-stack.bat) so the public URL works.' -ForegroundColor Yellow
    Write-Host ''
}

while ($true) {
    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Write-Host "[$ts] Connecting tunnel to http://$SshHost ..." -ForegroundColor Cyan

    & $SshExe `
        -i $KeyPath `
        -N `
        -o BatchMode=yes `
        -o ExitOnForwardFailure=yes `
        -o ConnectTimeout=15 `
        -o ServerAliveInterval=10 `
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
