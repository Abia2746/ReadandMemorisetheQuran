"""Request a one-time welcome after verified authentication. Never block learning."""
import logging
import time
import requests
import streamlit as st

def request_welcome_email():
    from supabase_auth import _settings
    session = st.session_state.get("am_auth") or {}
    user_id = session.get("user_id")
    token = session.get("access_token")
    if not user_id or not token:
        return
    now = time.time()
    attempts = st.session_state.setdefault("am_welcome_attempts", {})
    if attempts.get(user_id, 0) > now - 3600:
        return
    attempts[user_id] = now
    url, key = _settings()
    try:
        # Recipient identity is independently verified by the edge function.
        response = requests.post(url + "/functions/v1/welcome-email",
            headers={"apikey": key, "Authorization": "Bearer " + token},
            timeout=30)
        if response.ok:
            result = response.json().get("outcome")
            if result in ("accepted", "already_claimed", "not_new"):
                attempts[user_id] = float("inf")
        else:
            logging.getLogger(__name__).info("Welcome email unavailable: HTTP %s", response.status_code)
    except (requests.RequestException, ValueError):
        logging.getLogger(__name__).info("Welcome email request unavailable")

def render_welcome():
    st.markdown("""
<section style="border:1px solid #D4AF6A;border-radius:22px;background:linear-gradient(145deg,#103B34,#06231F);padding:22px;margin:12px 0;color:#F5EAD0;text-align:center">
<div style="color:#E8C97A;font-size:30px">✧</div>
<p style="color:#F5E0A0;font-size:22px" lang="ar" dir="rtl">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</p>
<h2 style="font-family:Georgia,serif;color:#F5E0A0">Welcome to Al-Mu’allim</h2>
<p>Assalamu alaikum wa rahmatullahi wa barakatuh.</p>
<p>May Allah bless your journey with the Qur’an, make its words easy to remember, and grant you understanding, sincerity and steadfastness.</p>
<p style="color:#D2E8DA">One ayah at a time. Every sincere effort matters.</p>
<p style="font-size:13px">Read &amp; listen · Memorise · Understand &amp; review · My Journey · Sanctuary</p>
</section>
""", unsafe_allow_html=True)
