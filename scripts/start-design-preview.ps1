# Kardo Design System v2 — راه‌اندازی سرور پیش‌نمایش زنده و فقط‌خواندنی
# API پیش‌نمایش روی 127.0.0.1:3100 و وب پیش‌نمایش روی 127.0.0.1:3101
# سرویس‌های عادی پروژه (3000، 3001، 3002) دست‌نخورده می‌مانند.

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$PidFile = Join-Path $Root '.preview-pids.json'

function Test-PortOpen([int]$Port) {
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

function Get-ReadOnlyDatabaseUrl([string]$EnvFilePath) {
    if (-not (Test-Path $EnvFilePath)) {
        throw "فایل تنظیمات API یافت نشد: $EnvFilePath"
    }
    $rawDbUrl = $null
    foreach ($line in (Get-Content -Path $EnvFilePath -Encoding UTF8)) {
        if ($line -match '^\s*DATABASE_URL\s*=\s*(.+?)\s*$') {
            $rawDbUrl = $matches[1].Trim().Trim('"').Trim("'")
            break
        }
    }
    if (-not $rawDbUrl) {
        throw 'متغیر DATABASE_URL در فایل تنظیمات یافت نشد.'
    }
    if ($rawDbUrl -match 'default_transaction_read_only') {
        return $rawDbUrl
    }
    $sep = if ($rawDbUrl.Contains('?')) { '&' } else { '?' }
    return "${rawDbUrl}${sep}options=-c%20default_transaction_read_only%3Don"
}

if ((Test-PortOpen 3100) -or (Test-PortOpen 3101)) {
    Write-Host 'هشدار: یکی از پورت‌های 3100 یا 3101 از قبل باز است. برای شروع تازه ابتدا scripts/stop-design-preview.ps1 را اجرا کنید.' -ForegroundColor Yellow
    exit 1
}

$ApiEnvPath = Join-Path $Root 'apps\api\.env'
if (-not (Test-Path $ApiEnvPath)) {
    $ApiEnvPath = Join-Path $Root '.env'
}
$roDbUrl = Get-ReadOnlyDatabaseUrl -EnvFilePath $ApiEnvPath

# آماده‌سازی wood-engine پیش از اجرای وب
Push-Location $Root
try {
    & npm.cmd run build:wood-engine
    if ($LASTEXITCODE -ne 0) { throw 'ساخت wood-engine ناموفق بود.' }
} finally {
    Pop-Location
}

$apiOutLog = Join-Path $Root '.preview-api.out.log'
$apiErrLog = Join-Path $Root '.preview-api.err.log'
$webOutLog = Join-Path $Root '.preview-web.out.log'
$webErrLog = Join-Path $Root '.preview-web.err.log'

$apiCmd = "`$env:PORT='3100'; `$env:KARDO_DESIGN_PREVIEW_READONLY='1'; `$env:SYNC_ROLE=''; `$env:DATABASE_URL='$roDbUrl'; Set-Location '$Root\apps\api'; npx.cmd ts-node --transpile-only -r tsconfig-paths/register src/main.ts"
$webCmd = "`$env:NEXT_PUBLIC_API_PORT='3100'; `$env:NEXT_PUBLIC_KARDO_DESIGN_PREVIEW='1'; `$env:NEXT_DIST_DIR='.next/design-preview'; Set-Location '$Root\apps\web'; npx.cmd next dev -p 3101 -H 127.0.0.1"

$apiProc = Start-Process powershell.exe -PassThru -WindowStyle Hidden -RedirectStandardOutput $apiOutLog -RedirectStandardError $apiErrLog -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $apiCmd
)

$webProc = Start-Process powershell.exe -PassThru -WindowStyle Hidden -RedirectStandardOutput $webOutLog -RedirectStandardError $webErrLog -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $webCmd
)

$pidInfo = @{
    apiPid = $apiProc.Id
    webPid = $webProc.Id
    apiPort = 3100
    webPort = 3101
    startedAt = (Get-Date).ToString('o')
}
$pidInfo | ConvertTo-Json | Set-Content -Path $PidFile -Encoding UTF8

$deadline = (Get-Date).AddMinutes(2)
$apiUp = $false
$webUp = $false
while ((Get-Date) -lt $deadline -and (-not $apiUp -or -not $webUp)) {
    if (-not $apiUp) { $apiUp = Test-PortOpen 3100 }
    if (-not $webUp) { $webUp = Test-PortOpen 3101 }
    if ($apiUp -and $webUp) { break }
    Start-Sleep -Seconds 2
}

if (-not $apiUp -or -not $webUp) {
    Write-Host "خطا: سرویس پیش‌نمایش آماده نشد (apiUp=$apiUp, webUp=$webUp). لاگ‌ها را بررسی کنید." -ForegroundColor Red
    exit 1
}

Write-Host ''
Write-Host '  Kardo Design System v2 — پیش‌نمایش زنده و فقط‌خواندنی آماده است' -ForegroundColor Cyan
Write-Host '  ----------------------------------------------------------------' -ForegroundColor DarkGray
Write-Host '  API فقط‌خواندنی:  http://127.0.0.1:3100' -ForegroundColor Green
Write-Host '  ورود پیش‌نمایش:   http://localhost:3101/login' -ForegroundColor White
Write-Host '  داشبورد:          http://localhost:3101/admin' -ForegroundColor White
Write-Host '  انبار:            http://localhost:3101/admin/inventory' -ForegroundColor White
Write-Host '  دریافت و پرداخت:  http://localhost:3101/admin/receipts' -ForegroundColor White
Write-Host '  صندوق فروش:       http://localhost:3101/admin/pos' -ForegroundColor White
Write-Host '  کارگاه موبایل:    http://localhost:3101/admin/shop-floor' -ForegroundColor White
Write-Host '  توقف پیش‌نمایش:   powershell -File scripts/stop-design-preview.ps1' -ForegroundColor Yellow
Write-Host ''
