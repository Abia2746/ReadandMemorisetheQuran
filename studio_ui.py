"""Al-Mu'allim original visual studio frontend.

Streamlit Components v2 mounts directly in the app page instead of an iframe.
All user data is passed as structured JSON through data; never interpolate
user input into HTML, CSS or JavaScript source.
"""
from pathlib import Path
import hashlib
import json
import logging
import sqlite3
import time
import re
import unicodedata

import streamlit as st
from live_auth import configured_api_key, issue_live_token
from prayer_room import get_room_state, earn, earn_recording_review, buy, equip, unequip, record_letter_estimate
from prayer_clock import room_prayer_times, CITIES
# Streamlit can retain imported planner modules across source hot reloads.
import importlib
import hifdh_planner as _planner
_planner_revision = Path(_planner.__file__).stat().st_mtime_ns
if getattr(_planner, "_LOADED_SOURCE_MTIME", None) != _planner_revision:
    importlib.reload(_planner)
    _planner._LOADED_SOURCE_MTIME = _planner_revision
from hifdh_planner import get_state as hifdh_state, save_plan as hifdh_save, finish_today as hifdh_finish, build_calendar as hifdh_calendar

import recording_bundle as _recording_bundle
_bundle_revision = Path(_recording_bundle.__file__).stat().st_mtime_ns
if getattr(_recording_bundle, "_LOADED_SOURCE_MTIME", None) != _bundle_revision:
    importlib.reload(_recording_bundle)
    _recording_bundle._LOADED_SOURCE_MTIME = _bundle_revision
from hifdh_planner import AYAHS, record_verse_recall, verse_reviews, today_local, add_inventory, review_range, remove_inventory

_ROOT = Path(__file__).resolve().parent
SOURCE_MTIME = Path(__file__).stat().st_mtime_ns
RECORDING_JS, RECORDING_CSS = _recording_bundle.load_recording_bundle()
_STUDIO_CSS = RECORDING_CSS + (
    (_ROOT / "studio.css").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "apps/web/app/quiz.css").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "sanctuary.css").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "prayer_room.css").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "hifdh_planner.css").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "nurani_study.css").read_text(encoding="utf-8")
)
# The helper/source files are composed into a single JavaScript module.
# Prayer-room scene assets load only when the user selects that tab.
_STUDIO_JS = RECORDING_JS + "\n" + (
    (_ROOT / "prayer_room_lounge_scene.js").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "sanctuary.js").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "prayer_room_ui.js").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "hifdh_planner_ui.js").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "studio_locales.js").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "apps/web/lib/meaningQuiz.mjs").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "reciter_practice.mjs").read_text(encoding="utf-8")
    + "\n" + (_ROOT / "studio.js").read_text(encoding="utf-8")
)

_STUDIO_VERSION = hashlib.sha256((_STUDIO_JS + _STUDIO_CSS).encode("utf-8")).hexdigest()[:12]
_studio = st.components.v2.component(
    f"al_muallim_studio_{_STUDIO_VERSION}",
    html='<div class="am-mount"></div>',
    css=_STUDIO_CSS,
    js=_STUDIO_JS,
    isolate_styles=True,
)

_LOG = logging.getLogger(__name__)


def render_studio(
    *,
    words,
    meta,
    profile,
    tracks,
    inline_audio=None,
    reciter,
    language="en",
    ui_strings=None,
    ui_catalogue=None,
    verse_translations=None,
    segments=None,
    word_counts=None,
    mode="full",
    teacher_name="Ustadha Noor",
    teacher_id="",
    avatar="",
    surah_arabic="",
    surah_english="",
    review=None,
):
    """Mount the complete Qur'an classroom without iframe microphone restrictions.

    The browser recogniser follows approximate words. The recitation reader
    keeps the animated teacher, word scores, memory hints and recording review in one view.
    """
    reviewed = sum(
        1 for x in (review or {}).get("states", [])
        if x in {"good", "review"}
    )
    key = f"studio_r8_{meta['s']}_{meta['a']}_{meta['end']}"
    try:
        room_data = get_room_state(profile)
    except (TypeError, ValueError, sqlite3.Error, OSError) as exc:
        _LOG.exception("R6 Prayer Room storage failed during profile load")
        st.warning(
            "Prayer Room storage encountered a startup problem. "
            "The Qur'an reader can still be used. Error type: "
            + type(exc).__name__ + "."
        )
        room_data = {
            "xp": int(meta.get("xp", 0) or 0),
            "coins": 0, "streak": int(meta.get("streak", 0) or 0),
            "owned": [], "equipped": {}, "items": [],
        }
    # Planner files are isolated by Supabase account ID, not learner nickname.
    account = st.session_state.get("am_auth")
    plan_profile = ("account:" + account["user_id"]) if account else profile
    last_study_tab = st.session_state.get("_am_studio_active_tab")
    preferred_city = st.session_state.get("_am_room_prayer_city", "London")
    if preferred_city not in CITIES:
        preferred_city = "London"
    prayer_clock = room_prayer_times(preferred_city)
    try:
        plan_data = hifdh_state(plan_profile)
        scheduled = verse_reviews(plan_profile)
        today = today_local().isoformat()
        due = [row for row in scheduled if row["due"] <= today]
        plan_data["verseReview"] = {
            "guest": not bool(account), "today": today, "dueCount": len(due), "nextDue": scheduled[0]["due"] if scheduled else None,
            "next": due[:1], "passage": [r for r in scheduled if r["surah"] == meta["s"]
                                        and meta["a"] <= r["ayah"] <= meta["end"]],
        }
        calendar_data = hifdh_calendar(plan_profile) if plan_data["configured"] else ""
    except (ValueError, TypeError, sqlite3.Error, OSError) as exc:
        _LOG.exception("Noor's Hifdh plan could not be loaded")
        st.warning("Noor's saved Hifdh plan is temporarily unavailable. Qur'an reading remains accessible.")
        plan_data, calendar_data = {}, ""
    cloud_session = st.session_state.get("_am_live_cloud_session")
    cloud_view = st.session_state.get("_am_live_cloud_view", {})
    # Tokens are tied to exactly one selected passage and expire quickly.
    if cloud_session and (
        time.time() >= cloud_session.get("startUntil", 0)
        or cloud_session.get("passage") != key
    ):
        cloud_session = None
        st.session_state.pop("_am_live_cloud_session", None)
    data = {
        "recordingProfile": hashlib.sha256(str(account["user_id"]).encode()).hexdigest() if account else "browser-guest",
        "countsCsv": ",".join(map(str, AYAHS[1:])),
        "reviewProfile": hashlib.sha256(plan_profile.encode("utf-8")).hexdigest(),
        "buildVersion": "2026-11-24-phrase-following",
        "hifdhPlan": plan_data,
        "hifdhCalendar": calendar_data,
        "planMessage": st.session_state.get("_am_plan_feedback", ""),
        "room": room_data,
        "prayerClock": prayer_clock,
        "roomMessage": st.session_state.get("_am_room_feedback", ""),
        "completedRecording": st.session_state.get("_am_completed_live_recordings", {}).get((profile, key)) or (review or {}).get("live_recording"),
        "cloudAvailable": bool(configured_api_key()),
        "cloudSession": cloud_session,
        "cloudError": st.session_state.get("_am_live_cloud_error", ""),
        "openCustomizer": st.session_state.pop("am_open_customizer", False),
        "journalProfile": hashlib.sha256(str(account["user_id"] if account else st.session_state.get("am_guest_storage_id",profile)).encode()).hexdigest(),
        "resumeTab": last_study_tab or cloud_view.get("tab"),
        "resumeWord": cloud_view.get("cursor", -1),
        "words": words,
        "meta": meta,
        "audio": tracks or [],
        "inlineAudio": inline_audio or [],
        "reciter": reciter,
        "language": language,
        "uiStrings": ui_strings or {},
        "uiCatalogue": ui_catalogue if ui_catalogue is not None else (ui_strings or {}),
        "verseTranslations": verse_translations or {},
        "trackWordCounts": word_counts or [],
        "segments": segments or [],
        "mode": mode,
        "teacherName": teacher_name,
        "teacherId": teacher_id,
        "avatar": avatar,
        "surahArabic": surah_arabic,
        "surahEnglish": surah_english,
        "reviewed": reviewed,
        "states": (review or {}).get("states", []),
        "letterResults": (review or {}).get("letter_results", {}),
        "wordFeedback": (review or {}).get("word_feedback", {}),
    }
    # Carry nested lists as JSON so Streamlit does not convert them to
    # Arrow dataframes. Arabic text stays data throughout.
    try:
        payload = json.dumps(data, ensure_ascii=False, default=str)
    except (TypeError, ValueError) as exc:
        _LOG.exception("R6 component JSON normalization failed")
        st.warning("Room payload could not be serialized; restoring safe defaults.")
        data["room"] = {
            "xp": 0, "coins": 0, "owned": [], "equipped": {}, "items": [],
        }
        payload = json.dumps(data, ensure_ascii=False, default=str)

    # app.py provides a basic text and audio reader if the component fails.
    result = _studio(
        data={"payload": payload},
        key=key,
        on_request_cloud_change=lambda: None,
        on_room_action_change=lambda: None,
        on_plan_action_change=lambda: None,
    )
    plan_action = result.get("plan_action")
    if isinstance(plan_action, dict):
        action_id = str(plan_action.get("id", ""))[:90]
        if action_id and action_id != st.session_state.get("_am_last_plan_action"):
            st.session_state["_am_last_plan_action"] = action_id
            st.session_state["_am_studio_active_tab"] = "journey"
            try:
                action = plan_action.get("action")
                if action == "save":
                    settings = plan_action.get("settings")
                    if not isinstance(settings, dict):
                        raise ValueError("Invalid study plan.")
                    response = hifdh_save(plan_profile, settings)
                elif action == "inventory":
                    response = add_inventory(plan_profile, plan_action.get("surah"), plan_action.get("first"), plan_action.get("last"), plan_action.get("strength"))
                elif action == "remove_inventory":
                    if plan_action.get("confirmed") is not True:
                        raise ValueError("Confirm the removal first.")
                    response = remove_inventory(plan_profile, plan_action.get("surah"), plan_action.get("first"), plan_action.get("last"))
                elif action == "review_range":
                    response = review_range(plan_profile, plan_action.get("surah"), plan_action.get("first"), plan_action.get("last"), plan_action.get("rating"))
                elif action == "open_passage":
                    s, first, last = (plan_action.get(k) for k in ("surah", "first", "last"))
                    if type(s) is not int or not 1<=s<=114 or type(first) is not int or type(last) is not int or not 1<=first<=last<=AYAHS[s]:
                        raise ValueError("Invalid study passage.")
                    # The reader is limited to ten ayahs per session.
                    st.session_state["_am_review_target"] = (s, first, min(last,first+9))
                    st.session_state["_am_studio_active_tab"] = "cover" if plan_action.get("mode")=="memorise" else "read"
                    st.rerun()
                elif action == "open_review":
                    pending = verse_reviews(plan_profile)
                    if pending and pending[0]["due"] <= today_local().isoformat():
                        target = pending[0]
                        st.session_state["_am_review_target"] = (target["surah"], target["ayah"])
                        st.session_state["_am_studio_active_tab"] = "review"
                        st.rerun()
                    response = {"ok": False, "message": "Your review queue is up to date."}
                elif action == "recall":
                    ayah = plan_action.get("ayah")
                    if type(ayah) is not int or not meta["a"] <= ayah <= meta["end"]:
                        raise ValueError("Select an ayah in this passage.")
                    response = record_verse_recall(plan_profile, meta["s"], ayah, plan_action.get("rating"))
                    st.session_state["_am_studio_active_tab"] = "review"
                elif action == "done":
                    response = hifdh_finish(plan_profile)
                else:
                    response = {"ok": False, "message": "Unknown plan action."}
                st.session_state["_am_plan_feedback"] = response["message"]
                if response.get("ok") and account:
                    try:
                        from cloud_learning import backup_hifdh_plan
                        backup_hifdh_plan()
                        st.session_state["_am_plan_cloud_saved"] = True
                        st.session_state.pop("_am_plan_sync_failed_for", None)
                    except Exception:
                        st.session_state["_am_plan_cloud_saved"] = False
                        st.session_state["_am_plan_sync_failed_for"] = account["user_id"]
                        st.session_state["_am_plan_feedback"] += (
                            " Saved here, but cloud backup failed. Please retry after reconnecting."
                        )
            except (ValueError, TypeError, sqlite3.Error, OSError) as exc:
                st.session_state["_am_plan_feedback"] = "Plan could not be saved: " + str(exc)[:160]
            st.rerun()
    room_action = result.get("room_action")
    if isinstance(room_action, dict):
        action_id = str(room_action.get("id", ""))[:90]
        if action_id and action_id != st.session_state.get("_am_last_room_action"):
            st.session_state["_am_last_room_action"] = action_id
            chosen_tab = room_action.get("tab", "room")
            if chosen_tab not in ("room", "read", "cover"):
                chosen_tab = "room"
            st.session_state["_am_studio_active_tab"] = chosen_tab
            action = room_action.get("action")
            try:
                if action in ("read", "memorise"):
                    if (
                        type(room_action.get("surah")) is not int
                        or room_action["surah"] != int(meta["s"])
                        or type(room_action.get("ayah")) is not int
                        or not int(meta["a"]) <= room_action["ayah"] <= int(meta["end"])
                    ):
                        raise ValueError("The selected verse is outside the current passage.")
                    feedback = earn(
                        profile, action, int(meta["s"]), room_action["ayah"]
                    )
                elif action == "live_recording":
                    # This is client-reported practice evidence, not certified
                    # pronunciation or server-verified memorisation.
                    surah, first, last = (room_action.get(k) for k in ("surah", "first", "last"))
                    if any(type(n) is not int for n in (surah, first, last)) or (surah, first, last) != (int(meta["s"]), int(meta["a"]), int(meta["end"])):
                        raise ValueError("Recording does not match the selected passage.")
                    evidence = room_action.get("words")
                    allowed_counts = {}
                    for word in words:
                        verse = int(word["ayah"])
                        allowed_counts[verse] = allowed_counts.get(verse, 0) + 1
                    if not isinstance(evidence, list) or not evidence or len(evidence) > 2000:
                        raise ValueError("No valid word evidence was returned.")
                    validated = {}
                    for row in evidence:
                        if not isinstance(row, list) or len(row) != 2 or not isinstance(row[0], str) or row[1] not in ("matched", "flagged", "unverified"):
                            raise ValueError("Invalid recording evidence.")
                        parts = row[0].split(":")
                        if len(parts) != 3 or not all(p.isdigit() and len(p) <= 4 for p in parts):
                            raise ValueError("Invalid word reference.")
                        ss, aa, ww = map(int, parts)
                        if ss != surah or not first <= aa <= last or not 1 <= ww <= allowed_counts.get(aa, 0) or row[0] != f"{ss}:{aa}:{ww}":
                            raise ValueError("A word reference is outside this passage.")
                        if row[0] in validated:
                            raise ValueError("Duplicate word reference.")
                        validated[row[0]] = row[1]
                    assisted = room_action.get("assisted", [])
                    if not isinstance(assisted,list) or len(assisted)>len(validated) or any(not isinstance(k,str) or k not in validated for k in assisted):
                        raise ValueError("Invalid assisted word evidence.")
                    assisted = sorted(set(assisted))
                    for k in assisted:
                        if validated[k] == "matched":
                            validated[k] = "unverified"
                    vowel_flags = []
                    for entry in room_action.get("vowelFlags", [])[:len(validated)]:
                        if not isinstance(entry,list) or len(entry)!=2 or not isinstance(entry[1],dict):
                            continue
                        k, detail = entry
                        if not isinstance(k,str) or validated.get(k)!="flagged":
                            continue
                        expected, heard = detail.get("expected"), detail.get("heard")
                        if expected in ("َ","ِ","ُ") and heard in ("َ","ِ","ُ") and expected!=heard:
                            vowel_flags.append([k,{"kind":"possible_vowel","expected":expected,"heard":heard}])
                    totals = {state: sum(v == state for v in validated.values()) for state in ("matched", "flagged", "unverified")}
                    # Compute from the authoritative displayed Arabic, not a client-supplied total.
                    counters = {}
                    letter_count = 0
                    for word in words:
                        verse = int(word["ayah"])
                        counters[verse] = counters.get(verse,0)+1
                        k = f"{surah}:{verse}:{counters[verse]}"
                        if validated.get(k)=="matched":
                            letter_count += sum(unicodedata.category(ch).startswith("L") and "ARABIC" in unicodedata.name(ch,"") for ch in str(word.get("ar","")))
                    estimate = record_letter_estimate(profile,action_id,letter_count)
                    feedback = (earn_recording_review(profile,surah,first,last,action_id) if totals["matched"]
                                else {"ok":True,"message":"Practice saved; no unaided word match verified."})
                    record = {"id":action_id,"surah":surah,"first":first,"last":last,"words":list(validated.items()),
                              "assisted":assisted,"vowelFlags":vowel_flags,"letter_estimate":letter_count*10,**totals}
                    saved_results = st.session_state.setdefault("_am_completed_live_recordings", {})
                    saved_results[(profile,key)] = record
                    if account:
                        passage_key=f"{surah}:{first}-{last}|recitation"
                        saved_review=st.session_state.setdefault("results",{}).setdefault(passage_key,{})
                        saved_review["live_recording"]=record
                        try:
                            from cloud_learning import save_recitation_review
                            save_recitation_review(passage_key,saved_review)
                            st.session_state.pop("_am_review_sync_failed",None)
                        except Exception:
                            st.session_state["_am_review_sync_failed"]=account["user_id"]
                            feedback["message"] += " Practice result is saved for this visit; cloud sync pending."
                    feedback["message"] += f" · {letter_count*10} illustrative letter-based estimate (not measured divine reward)."
                    # A repeated reward request may still need to sync the saved result.
                    feedback["ok"]=True
                    # Bound session memory; this is only the latest practice result.
                    while len(saved_results) > 20:
                        saved_results.pop(next(iter(saved_results)))
                elif action == "set_prayer_city":
                    city = room_action.get("city")
                    if not isinstance(city, str) or city not in CITIES:
                        raise ValueError("Choose a supported UK city.")
                    st.session_state["_am_room_prayer_city"] = city
                    feedback = {
                        "ok": True,
                        "message": "Using indicative prayer-period lighting for "
                        + city + ". Verify actual prayer times with your mosque.",
                    }
                elif action in ("buy", "equip"):
                    item_id = room_action.get("item_id")
                    if not isinstance(item_id, str) or len(item_id) > 60:
                        raise ValueError("Invalid decoration.")
                    feedback = buy(profile, item_id) if action == "buy" else equip(profile, item_id)
                elif action == "unequip":
                    category = room_action.get("category")
                    if not isinstance(category, str) or len(category) > 50:
                        raise ValueError("Invalid decoration slot.")
                    feedback = unequip(profile, category)
                else:
                    feedback = {"ok": False, "message": "This room action is not supported."}
                st.session_state["_am_room_feedback"] = feedback["message"]
                if account and feedback.get("ok") and action in (
                    "read", "memorise", "buy", "equip", "unequip", "live_recording"
                ):
                    try:
                        from cloud_learning import backup_prayer_room
                        backup_prayer_room()
                        st.session_state.pop("_am_room_sync_failed", None)
                        st.session_state.pop("_am_room_sync_failed_for", None)
                    except Exception:
                        st.session_state["_am_room_sync_failed"] = True
                        st.session_state["_am_room_sync_failed_for"] = account["user_id"]
                        st.session_state["_am_room_feedback"] += (
                            " Your room was saved locally, but cloud backup is pending."
                        )
            except (ValueError, TypeError, OSError, RuntimeError, sqlite3.Error) as exc:
                st.session_state["_am_room_feedback"] = str(exc)[:200]
            st.rerun()
    request = result.get("request_cloud")
    if isinstance(request, dict):
        request_id = str(request.get("id", ""))[:80]
        if request_id and request_id != st.session_state.get("_am_live_request_id"):
            st.session_state["_am_live_request_id"] = request_id
            requested_tab = request.get("tab", "read")
            if requested_tab not in ("read", "cover"):
                requested_tab = "read"
            cursor = request.get("cursor", -1)
            if not isinstance(cursor, int) or isinstance(cursor, bool):
                cursor = -1
            st.session_state["_am_live_cloud_view"] = {
                "tab": requested_tab,
                "cursor": max(-1, min(cursor, len(words) - 1)),
            }
            # Limit accidental repeated requests from the same browser session.
            now = time.time()
            attempts = [
                t for t in st.session_state.get("_am_live_request_times", [])
                if now - t < 3600
            ]
            attempts.append(now)
            st.session_state["_am_live_request_times"] = attempts
            if len(attempts) > 8:
                st.session_state["_am_live_cloud_error"] = (
                    "This session has requested too many live connections. "
                    "Try again later or use Browser recognition."
                )
                st.session_state.pop("_am_live_cloud_session", None)
            else:
                try:
                    token = issue_live_token()
                    token["id"] = request_id
                    token["passage"] = key
                    token["startUntil"] = now + 85
                    st.session_state["_am_live_cloud_session"] = token
                    st.session_state["_am_live_cloud_error"] = ""
                except RuntimeError as exc:
                    st.session_state.pop("_am_live_cloud_session", None)
                    st.session_state["_am_live_cloud_error"] = str(exc)
            st.rerun()
    return result
