"""Shared browser assets for the recorder and the main Mushaf."""
from pathlib import Path

_ROOT = Path(__file__).resolve().parent


def load_recording_bundle():
    sources = (
        "recording_practice.mjs", "recording_tracker.mjs", "recording_audit.mjs",
        "mushaf_rules.mjs", "reciter_pronunciation.mjs", "recording_lab.js",
    )
    js = "\n".join((_ROOT / name).read_text(encoding="utf-8") for name in sources)
    css = (_ROOT / "recitation.css").read_text(encoding="utf-8")
    return js, css
