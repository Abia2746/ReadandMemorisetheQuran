"""Canonical, account-scoped self-reported Hifdh inventory utilities."""
from app.services.quran_metadata import AYAHS, valid_verse


def validate_range(surah: int, first: int, last: int) -> None:
    if any(type(n) is not int for n in (surah, first, last)):
        raise ValueError("Choose integer surah and ayah numbers.")
    if not valid_verse(surah, first) or not valid_verse(surah, last) or last < first:
        raise ValueError("Choose a valid ayah range within one surah.")


def compact_inventory(rows):
    """Merge adjacent verses, deduplicate overlaps and keep surahs distinct."""
    unique = {(row["surah"], row["ayah"]) for row in rows
              if valid_verse(row["surah"], row["ayah"])}
    ranges = []
    for surah, ayah in sorted(unique):
        if ranges and ranges[-1]["surah"] == surah and ranges[-1]["last"] + 1 == ayah:
            ranges[-1]["last"] = ayah
        else:
            ranges.append({"surah": surah, "first": ayah, "last": ayah})
    return {"total_memorised": len(unique), "total_ayahs": sum(AYAHS), "ranges": ranges}
