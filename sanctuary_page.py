"""Public Sanctuary with the same server wallet as the Qur'an studio."""
from pathlib import Path
import hashlib
import secrets
import sqlite3

import streamlit as st
import prayer_room

SOURCE_MTIME = Path(__file__).stat().st_mtime_ns
_ROOT = Path(__file__).parent
_SCRIPT = (_ROOT / "sanctuary.js").read_text(encoding="utf-8")
_CSS = (_ROOT / "sanctuary.css").read_text(encoding="utf-8")
_VIEW = st.components.v2.component(
    "sanctuary_lounge_" + hashlib.sha256((_SCRIPT + _CSS).encode()).hexdigest()[:12],
    html='<div class="sanctuary-entry"></div>',
    css=_CSS,
    js=_SCRIPT + """
export default function(component) {
  const root=component.parentElement.querySelector(".sanctuary-entry");
  root.replaceChildren();
  const data=typeof component.data.payload==="string"?JSON.parse(component.data.payload):component.data;
  const view=mountSanctuary(root,data.wallet.items,
    tab=>component.setTriggerValue("destination",tab),data.journalProfile,
    data.wallet.equipped,data.wallet,(action,values)=>component.setTriggerValue("room_action",{
      id:Date.now()+"-"+Math.random().toString(36).slice(2),action,...values
    }),data.message);
  return ()=>view.dispose();
}
""",
)


def render():
    import json
    account = st.session_state.get("am_auth") or {}
    guest = st.session_state.setdefault("am_guest_storage_id", secrets.token_hex(16))
    profile = "account:" + str(account["user_id"]) if account.get("user_id") else "guest:" + guest
    journal_profile = hashlib.sha256(str(account.get("user_id") or guest).encode()).hexdigest()
    st.markdown(
        "<style>[data-testid='stMainBlockContainer'],.stMainBlockContainer{max-width:100%!important;padding:1rem .5rem 2rem!important}"
        ".stApp{background:#06231F}</style>", unsafe_allow_html=True
    )
    wallet = prayer_room.get_room_state(profile)
    result = _VIEW(
        data={"payload": json.dumps({"wallet": wallet, "journalProfile": journal_profile,
               "message": st.session_state.get("_am_room_feedback", "")})},
        on_destination_change=lambda: None, on_room_action_change=lambda: None,
        key="sanctuary-entry",
    )
    action = result.get("room_action")
    if isinstance(action, dict):
        action_id = str(action.get("id", ""))[:90]
        if action_id and action_id != st.session_state.get("_am_last_room_action"):
            st.session_state["_am_last_room_action"] = action_id
            try:
                kind = action.get("action")
                if kind in ("buy", "equip"):
                    item_id = action.get("item_id")
                    if not isinstance(item_id, str) or item_id not in prayer_room.BY_ID:
                        raise ValueError("Invalid decoration.")
                    feedback = prayer_room.buy(profile, item_id) if kind == "buy" else prayer_room.equip(profile, item_id)
                elif kind == "unequip":
                    category = action.get("category")
                    if not isinstance(category, str) or category not in prayer_room.CATEGORIES:
                        raise ValueError("Invalid decoration slot.")
                    feedback = prayer_room.unequip(profile, category)
                else:
                    raise ValueError("Unsupported room action.")
                st.session_state["_am_room_feedback"] = feedback["message"]
                if account and feedback.get("ok"):
                    try:
                        from cloud_learning import backup_prayer_room
                        backup_prayer_room()
                        st.session_state.pop("_am_room_sync_failed", None)
                    except Exception:
                        st.session_state["_am_room_sync_failed"] = True
                        st.session_state["_am_room_feedback"] += " Saved locally; cloud backup pending."
            except (ValueError, TypeError, OSError, sqlite3.Error) as exc:
                st.session_state["_am_room_feedback"] = str(exc)[:200]
            st.rerun()
    target = result.get("destination")
    if target in ("read", "cover", "review", "journey", "customize"):
        st.session_state["_am_studio_active_tab"] = "room" if target == "customize" else target
        st.session_state["am_study_destination"] = "practice"
        st.session_state["am_open_customizer"] = False
        st.query_params["area"] = "session"
        st.rerun()
