# CQ OS setup (Windows PowerShell). Usage: .\scripts\setup.ps1 [-Voice]
param([switch]$Voice)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
Write-Host "Installing frontend dependencies..." -ForegroundColor Cyan
npm --prefix frontend ci
Write-Host "Installing backend dependencies..." -ForegroundColor Cyan
python -m pip install -r backend/requirements.txt
if ($Voice) {
  Write-Host "Installing local speech recognition (faster-whisper)..." -ForegroundColor Cyan
  python -m pip install -r backend/requirements-voice.txt
}
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
Write-Host "Done. Start with .\scripts\start.ps1" -ForegroundColor Green
