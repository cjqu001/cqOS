"""End-to-end voice check without a microphone.

1. Synthesizes each test phrase to WAV with the operating system's own TTS
   (Windows SAPI via PowerShell, macOS `say`, or Linux `espeak-ng`).
2. Sends the audio to the running CQ OS backend (/api/voice/transcribe).
3. Writes transcripts to tests/fixtures/voice_transcripts.json.

`npm test` in frontend/ then checks that every transcript routes to the
expected command through the same interpreter the app uses.

Usage:  python scripts/voice_e2e.py [--api http://127.0.0.1:8000]
"""

from __future__ import annotations

import argparse
import json
import platform
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "tests" / "fixtures" / "voice_transcripts.json"

PHRASES = [
    ("Open my email", "nav:/email"),
    ("Show my calendar", "nav:/calendar"),
    ("Open my habit tracker", "nav:/habits"),
    ("Show my tasks", "nav:/tasks"),
    ("Show my projects", "nav:/projects"),
    ("Open my financial dashboard", "nav:/finances"),
    ("Open Jellyfin", "app:jellyfin"),
    ("Open my audiobook app", "app:audiobooks"),
    ("Open my manga reader", "app:manga"),
    ("Open my book reader", "app:ebooks"),
    ("Open Zotero", "nav:/zotero"),
    ("Open my research", "nav:/research"),
    ("Open academic writing", "nav:/writing"),
    ("Show my files", "nav:/files"),
    ("Open GitHub", "app:github"),
    ("Open my blog", "app:blog"),
    ("Show my inbox", "nav:/inbox"),
    ("Open my knowledge base", "nav:/knowledge"),
    ("Start my weekly review", "nav:/review"),
    ("Show the ecosystem map", "nav:/map"),
    ("Go back", "act:back"),
    ("Go home", "nav:/launcher"),
    ("What should I work on next", "act:engage"),
    ("Add task call the lab about the results", "act:capture"),
]


def synth(text: str, wav: Path) -> None:
    system = platform.system()
    if system == "Windows":
        ps = (
            "Add-Type -AssemblyName System.Speech;"
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;"
            "$s.Rate = 0;"
            f"$s.SetOutputToWaveFile('{wav}');"
            f"$s.Speak(\"{text}\");$s.Dispose()"
        )
        subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True, capture_output=True)
    elif system == "Darwin":
        subprocess.run(["say", "-o", str(wav), "--data-format=LEI16@16000", text], check=True)
    elif shutil.which("espeak-ng"):
        subprocess.run(["espeak-ng", "-w", str(wav), text], check=True)
    else:
        sys.exit("No local TTS found (need Windows SAPI, macOS say, or espeak-ng).")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://127.0.0.1:8000")
    args = ap.parse_args()

    health = httpx.get(f"{args.api}/api/health", timeout=5).json()
    if not health["whisper"]["available"]:
        sys.exit("Backend is running but faster-whisper is not installed.")

    results = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, (text, expected) in enumerate(PHRASES):
            wav = Path(tmp) / f"p{i}.wav"
            synth(text, wav)
            t0 = time.perf_counter()
            r = httpx.post(
                f"{args.api}/api/voice/transcribe",
                files={"audio": (wav.name, wav.read_bytes(), "audio/wav")},
                data={"hints": "Jellyfin, Zotero, GitHub, manga reader, audiobook app, habit tracker"},
                timeout=300,
            )
            r.raise_for_status()
            body = r.json()
            dt = time.perf_counter() - t0
            print(f"{dt:5.2f}s  {text!r:45} -> {body['text']!r}")
            results.append({"spoken": text, "transcript": body["text"], "expected": expected, "seconds": round(dt, 2), "device": body.get("device")})

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"model": health["whisper"]["model"], "generated": time.strftime("%Y-%m-%d"), "results": results}, indent=2), encoding="utf-8")
    print(f"\nWrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
