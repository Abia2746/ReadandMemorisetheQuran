"""Source-matched word timings for EveryAyah recitation playback.

The original per-word alignment was produced by QuranLife/TimingFilesCode,
CC BY 4.0. The cached files in timings/ preserve the start/end milliseconds
but omit sequential word indices to avoid redundant data.

This data is automated alignment, not human-audited and not a Tajweed grade.
Do not interpolate fake word positions when a recording has no usable timing.
"""
from functools import lru_cache
from pathlib import Path
import json
import re
import unicodedata

_ROOT = Path(__file__).resolve().parent
SOURCE_MTIME = Path(__file__).stat().st_mtime_ns
_RECITER_TIMINGS = {
    "Yasser_Ad-Dussary_128kbps": "yasser",
    "Alafasy_64kbps": "alafasy64",
}


def _lexical(text):
    return "".join(c for c in unicodedata.normalize("NFKC", text)
                   if unicodedata.category(c).startswith("L") and c != "\u0640")


def matched_pause_signs(verse_text, displayed_words):
    """Attach written pause signs only when the displayed word sequence agrees."""
    lexical_words = []
    signs = []
    for token in verse_text.split():
        word = _lexical(token)
        if word:
            lexical_words.append(word)
            signs.append("")
        if signs:
            if "ۙ" in token:
                signs[-1] = "continue"
            elif signs[-1] != "continue" and any(sign in token for sign in "ۖۗۘۚ"):
                signs[-1] = "pause"
    return signs if lexical_words == [_lexical(word) for word in displayed_words] else [""] * len(displayed_words)


@lru_cache(maxsize=8)
def _timing_group(source: str, group: int) -> str:
    path = _ROOT / "timings" / f"quranlife_{source}_group{group}.json"
    if not path.exists():
        return ""
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, ValueError):
        return ""


def matched_word_segments(
    surah: int,
    ayah: int,
    reciter_folder: str,
    expected_word_count: int,
    start_index: int = 0,
    verse_text: str = "",
    displayed_words: list | None = None,
) -> list:
    """Return only valid word segments from the same EveryAyah recording.

    Reject incomplete alignments, reordered timings, or mismatched word counts
    so a missing record cannot silently become incorrect word following.
    """
    source = _RECITER_TIMINGS.get(reciter_folder)
    if not source or expected_word_count < 1:
        return []
    group = (int(surah) + 19) // 20
    # The shipped maps have numeric verse keys and arrays of integer pairs.
    # Decode only this ayah; expanding an entire group keeps thousands of
    # unused lists resident on every Community Cloud worker.
    packed = _timing_group(source, group)
    field = re.search(rf'"{int(surah)}:{int(ayah)}"\s*:\s*', packed)
    if field is None:
        return []
    try:
        rows, _ = json.JSONDecoder().raw_decode(packed, field.end())
    except ValueError:
        return []
    if not isinstance(rows, list):
        return []
    # The upstream generator splits the Uthmani verse on whitespace.
    # Standalone waqf signs are not spoken words and Quran.com's word
    # list excludes them. Only remap if the complete lexical sequence agrees.
    if len(rows) != expected_word_count:
        tokens = verse_text.split()
        positions = [i for i, token in enumerate(tokens) if _lexical(token)]
        if (len(tokens) != len(rows) or len(positions) != expected_word_count
                or not displayed_words or len(displayed_words) != expected_word_count
                or [_lexical(tokens[i]) for i in positions] != [_lexical(w) for w in displayed_words]):
            return []
        rows = [rows[i] for i in positions]
    result = []
    previous_start = -1
    for i, row in enumerate(rows):
        if not isinstance(row, list) or len(row) != 2:
            return []
        start_ms, end_ms = row
        if not (isinstance(start_ms, int) and isinstance(end_ms, int)):
            return []
        if start_ms < 0 or end_ms <= start_ms or start_ms < previous_start:
            return []
        if end_ms > 60 * 60 * 1000:
            return []
        result.append({
            "ayah": int(ayah),
            "word_idx": start_index + i,
            "start": start_ms,
            "end": end_ms,
            "source": "QuranLife/EveryAyah automated alignment",
        })
        previous_start = start_ms
    return result


def coverage(surah: int, first: int, last: int, reciter_folder: str, counts: list) -> dict:
    """Summarize timing availability for a selected passage."""
    good = 0
    offset = 0
    total = sum(counts)
    for ayah, count in zip(range(first, last + 1), counts):
        if matched_word_segments(surah, ayah, reciter_folder, count, offset):
            good += count
        offset += count
    return {"aligned_words": good, "total_words": total}
