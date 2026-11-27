"""CQ OS backend package. Loads a project-root ``.env`` (if present) before anything else."""

import os
from pathlib import Path

_env = Path(__file__).resolve().parents[2] / ".env"
if _env.is_file():
    for _line in _env.read_text(encoding="utf-8").splitlines():
        _line = _line.split(" #", 1)[0].strip()
        if not _line or _line.startswith("#") or "=" not in _line:
            continue
        _k, _v = _line.split("=", 1)
        os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))
