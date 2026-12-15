$ErrorActionPreference = 'Stop'
$BotDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $BotDir

Write-Host ''
Write-Host '  ====================================================' -ForegroundColor Cyan
Write-Host '   Setad Iran -> Didar CRM Bot (via ArvanCloud VPS)' -ForegroundColor Cyan
Write-Host '   Dashboard: http://127.0.0.1:3880' -ForegroundColor Green
Write-Host '  ====================================================' -ForegroundColor Cyan
Write-Host ''

python server.py
