#!/usr/bin/env bash
# Start CQ OS locally: backend on :8000, app on http://localhost:5173
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 &
BACK=$!
trap 'kill $BACK' EXIT
npm --prefix frontend run dev
