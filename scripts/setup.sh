#!/usr/bin/env bash
# CQ OS setup (macOS/Linux). Usage: ./scripts/setup.sh [--voice]
set -euo pipefail
cd "$(dirname "$0")/.."
npm --prefix frontend ci
python3 -m pip install -r backend/requirements.txt
if [[ "${1:-}" == "--voice" ]]; then python3 -m pip install -r backend/requirements-voice.txt; fi
[[ -f .env ]] || cp .env.example .env
echo "Done. Start with ./scripts/start.sh"
