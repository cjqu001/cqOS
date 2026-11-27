# Start CQ OS for local use (Windows). Backend on :8000 (own window), app on http://localhost:5173
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root'; python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000"
Start-Sleep -Seconds 2
Start-Process "http://localhost:5173"
npm --prefix frontend run dev
