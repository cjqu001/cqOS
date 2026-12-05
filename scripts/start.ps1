# Start CQ OS on Windows (also what the desktop shortcut runs).
#   Backend  -> http://127.0.0.1:8000   (this PC only; the app proxies /api to it)
#   App      -> http://localhost:5173   (also on your home network / Tailscale; use -LocalOnly to keep it to this PC)
# Each server gets its own minimized window; close that window to stop it.
# Safe to run twice: a server that is already running is left alone and the browser just opens.
param([switch]$LocalOnly)

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$Host.UI.RawUI.WindowTitle = "Starting CQ OS"

function Test-Listening([int]$port) {
  [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

if (Test-Listening 8000) {
  Write-Host "Backend already running on :8000"
} else {
  Write-Host "Starting backend..."
  Start-Process powershell -WindowStyle Minimized -ArgumentList "-NoExit", "-Command",
    "`$Host.UI.RawUI.WindowTitle = 'CQ OS backend (close to stop)'; Set-Location '$root'; python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000"
}

if (Test-Listening 5173) {
  Write-Host "App already running on :5173"
} else {
  Write-Host "Starting app..."
  $hostFlag = if ($LocalOnly) { "" } else { " -- --host" }
  Start-Process powershell -WindowStyle Minimized -ArgumentList "-NoExit", "-Command",
    "`$Host.UI.RawUI.WindowTitle = 'CQ OS app (close to stop)'; Set-Location '$root'; npm --prefix frontend run dev$hostFlag"
}

# Wait (up to 60 s) for the app to answer, then open it.
$deadline = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $deadline) {
  try { Invoke-WebRequest "http://localhost:5173/" -UseBasicParsing -TimeoutSec 2 | Out-Null; break } catch { Start-Sleep -Milliseconds 700 }
}
Start-Process "http://localhost:5173"
