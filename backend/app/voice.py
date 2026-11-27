"""Local speech recognition with faster-whisper (MIT, CTranslate2).

* Model: ``CQOS_WHISPER_MODEL`` (default ``base.en``; ``small.en`` is more accurate,
  ``tiny.en`` is fastest). Whisper weights are MIT-licensed.
* Device: CUDA when available, otherwise CPU (int8). Falls back to CPU if the CUDA
  runtime libraries are missing.
* The model loads lazily on the first request and stays in memory.
"""

from __future__ import annotations

import io
import os
import threading
import time
from typing import Any

try:  # optional dependency
    from faster_whisper import WhisperModel  # type: ignore

    _AVAILABLE = True
except Exception:  # noqa: BLE001
    WhisperModel = None  # type: ignore
    _AVAILABLE = False

MODEL_NAME = os.environ.get("CQOS_WHISPER_MODEL", "base.en")
_model: Any = None
_device = "unloaded"
_lock = threading.Lock()


def available() -> bool:
    return _AVAILABLE


def status() -> dict:
    return {"available": _AVAILABLE, "model": MODEL_NAME, "device": _device}


def _load() -> Any:
    global _model, _device
    with _lock:
        if _model is not None:
            return _model
        pref = os.environ.get("CQOS_WHISPER_DEVICE", "auto")
        attempts = [("cuda", "float16"), ("cpu", "int8")] if pref in ("auto", "cuda") else [("cpu", "int8")]
        last: Exception | None = None
        for device, compute in attempts:
            try:
                _model = WhisperModel(MODEL_NAME, device=device, compute_type=compute)
                _device = device
                return _model
            except Exception as exc:  # noqa: BLE001 — e.g. missing cuDNN → try CPU
                last = exc
        raise RuntimeError(f"could not load Whisper model: {last}")


def transcribe_bytes(data: bytes, hints: str = "") -> dict:
    model = _load()
    started = time.perf_counter()
    # A short vocabulary prompt helps with app names like "Jellyfin" or "Zotero".
    prompt = ("Voice commands for CQ OS. " + hints)[:400] if hints else "Voice commands for CQ OS."
    try:
        segments, info = model.transcribe(
            io.BytesIO(data),
            language="en",
            beam_size=1,
            vad_filter=True,
            initial_prompt=prompt,
            condition_on_previous_text=False,
        )
        text = " ".join(s.text.strip() for s in segments).strip()
    except RuntimeError as exc:
        # A CUDA failure mid-inference (e.g. missing cuBLAS) → reload on CPU once.
        global _model, _device
        if _device != "cuda":
            raise
        _model, _device = None, "unloaded"
        os.environ["CQOS_WHISPER_DEVICE"] = "cpu"
        model = _load()
        segments, info = model.transcribe(io.BytesIO(data), language="en", beam_size=1, vad_filter=True, initial_prompt=prompt)
        text = " ".join(s.text.strip() for s in segments).strip()
        _ = exc
    return {
        "text": text,
        "language": getattr(info, "language", "en"),
        "duration": round(getattr(info, "duration", 0.0), 2),
        "elapsed": round(time.perf_counter() - started, 3),
        "model": MODEL_NAME,
        "device": _device,
    }
