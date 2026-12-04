"""Public Sanctuary entrance, independent of recitation services and WebGL."""
from pathlib import Path
import hashlib
import secrets

import streamlit as st

import prayer_room

SOURCE_MTIME = Path(__file__).stat().st_mtime_ns
# Blue Hour geometry replacement revision 3

_ROOT = Path(__file__).parent
_SCRIPT = (_ROOT / "prayer_room_lounge_scene.js").read_text() + "\n" + (_ROOT / "sanctuary.js").read_text()
_VIEW = st.components.v2.component(
    "sanctuary_lounge_" + hashlib.sha256(_SCRIPT.encode()).hexdigest()[:12],
    html='<div class="sanctuary-entry"></div>',
    css=(_ROOT / "sanctuary.css").read_text(),
    js=_SCRIPT + """
export default function(component) {
  const root=component.parentElement.querySelector(".sanctuary-entry");
  root.replaceChildren();
  const view=mountSanctuary(root,component.data.items,
    tab=>component.setTriggerValue("destination",tab),component.data.profile);
  return ()=>view.dispose();
}
""",
)


def render():
    account = st.session_state.get("am_auth") or {}
    guest = st.session_state.setdefault("am_guest_storage_id", secrets.token_hex(16))
    profile = hashlib.sha256(str(account.get("user_id") or guest).encode()).hexdigest()
    st.markdown("<style>.stMainBlockContainer{max-width:100%;padding:1rem .6rem}.stApp{background:#0A0F1E}</style>", unsafe_allow_html=True)
    result = _VIEW(data={"items": prayer_room.ITEMS, "profile": profile}, on_destination_change=lambda: None, key="sanctuary-entry")
    target = getattr(result, "destination", None)
    if target in ("cover", "review", "journey", "customize"):
        st.session_state["_am_studio_active_tab"] = "room" if target == "customize" else target
        st.session_state["am_study_destination"] = "practice"
        st.session_state["am_open_customizer"] = target == "customize"
        del st.query_params["area"]
        st.rerun()
