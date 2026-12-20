# توقف ایمن سرورهای پیش‌نمایش طراحی کاردو (فقط پورت‌های 3100 و 3101)
$ErrorActionPreference = 'SilentlyContinue'
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$PidFile = Join-Path $Root '.preview-pids.json'

function Stop-ProcessTree([int]$ParentId) {
    if ($ParentId -le 0) { return }
    $children = Get-CimInstance Win32_Process -Filter "ParentProcessId=$ParentId"
    foreach ($child in $children) {
        Stop-ProcessTree -ParentId $child.ProcessId
    }
    Stop-Process -Id $ParentId -Force -ErrorAction SilentlyContinue
}

if (Test-Path $PidFile) {
    $info = Get-Content -Raw $PidFile | ConvertFrom-Json
    if ($info.apiPid) { Stop-ProcessTree -ParentId ([int]$info.apiPid) }
    if ($info.webPid) { Stop-ProcessTree -ParentId ([int]$info.webPid) }
    Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
}

foreach ($port in @(3100, 3101)) {
    $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($c in $conns) {
        if ($c.OwningProcess -gt 0) {
            Stop-ProcessTree -ParentId ([int]$c.OwningProcess)
        }
    }
}

Write-Host 'سرورهای پیش‌نمایش (پورت‌های 3100 و 3101) متوقف شدند.' -ForegroundColor Green
