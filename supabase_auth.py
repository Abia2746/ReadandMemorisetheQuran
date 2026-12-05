"""Supabase email OTP authentication for the Streamlit preview.

No paid entitlement is inferred from an authenticated session.
Only public Supabase URL/publishable key are embedded; private credentials must stay in Secrets.
"""
import re
import time
import logging
import requests
import streamlit as st

# Public project settings, not secret credentials.
DEFAULT_SUPABASE_URL = "https://edkqwqepnlidenxyveoj.supabase.co"
DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_wpPRWa2YTlZwuukdxOa50g_TznBIqcn"

def _public_config():
    """Public settings are usable even if Streamlit Secrets is unavailable or empty."""
    url, key = DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_PUBLISHABLE_KEY
    try:
        override_url = str(st.secrets.get("SUPABASE_URL", "") or "").strip().rstrip("/")
        override_key = str(st.secrets.get("SUPABASE_ANON_KEY", "") or "").strip()
        # Ignore partial/malformed overrides instead of disabling the app.
        if override_url.startswith("https://") and override_key:
            url, key = override_url, override_key
    except Exception:
        pass
    return url, key

def configured():
    try:
        url, key = _public_config()
        return url.startswith("https://") and bool(key)
    except Exception:
        return False

def _settings():
    if not configured():
        raise RuntimeError("Supabase is not configured")
    return _public_config()

def _post(endpoint, data, params=None):
    url, key = _settings()
    try:
        response = requests.post(
            url + "/auth/v1/" + endpoint,
            headers={"apikey": key, "Content-Type": "application/json"},
            json=data, params=params, timeout=15,
        )
    except requests.RequestException:
        logging.getLogger(__name__).warning("Auth transport unavailable: %s", endpoint)
        raise ValueError("The secure sign-in server cannot be reached right now. You can continue reading as a guest and try again later.") from None
    if response.status_code >= 400:
        # Log only an allowlisted operational category, never email, tokens or raw responses.
        try:
            code = response.json().get("error_code", "")
        except (ValueError, AttributeError):
            code = ""
        known = ("email_address_not_authorized", "over_email_send_rate_limit",
                 "over_request_rate_limit", "unexpected_failure", "email_provider_disabled")
        logging.getLogger(__name__).warning("Auth %s HTTP %s category=%s",
            endpoint, response.status_code, code if code in known else "other")
        if endpoint == "otp" and code == "email_address_not_authorized":
            raise ValueError("Public email delivery is not configured yet. Please continue as a guest.")
        if response.status_code == 429:
            st.session_state["am_auth_retry_after"] = time.time() + 600
            raise ValueError("Email requests are temporarily limited. Please continue as a guest and try later.")
        if response.status_code in (400, 422):
            raise ValueError("The email sign-in service needs configuration. Please try again later.")
        raise ValueError("Email sign-in is unavailable. Please try again later.")
    return response.json() if response.content else {}

def request_magic_link(email, create_account=True):
    """Ask Supabase to email its standard one-time sign-in link."""
    email = email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254:
        raise ValueError("Enter a valid email address.")
    # One request per learner per cooldown; prevents repeated accidental taps.
    now = time.time()
    if now < float(st.session_state.get("am_auth_retry_after", 0)):
        raise ValueError("Please allow the email request limit to reset before asking for another link.")
    # The Supabase link redirects only to the configured app origin.
    _post("otp", {"email": email, "create_user": bool(create_account)},
          params={"redirect_to": APP_REDIRECT_URL})
    st.session_state["am_auth_retry_after"] = now + 90
    return email


def verify_email_code(email, token):
    """Verify a Supabase email OTP and accept only a confirmed identity.

    The Magic Link email template must include the {{ .Token }} variable to
    deliver an OTP. The code is never logged or persisted in browser storage.
    """
    email = str(email or "").strip().lower()
    token = str(token or "").strip()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254:
        raise ValueError("Enter a valid email address.")
    if not re.fullmatch(r"[0-9]{6,8}", token):
        raise ValueError("Enter the numeric code from your latest email.")
    now = time.time()
    if now < float(st.session_state.get("am_verify_backoff_until", 0)):
        raise ValueError("Too many incorrect codes. Please try again later.")
    # A few local attempts are allowed; Supabase also enforces server-side
    # one-time code validity and rate limiting.
    attempts = int(st.session_state.get("am_verify_attempts", 0))
    if attempts >= 5:
        st.session_state["am_verify_backoff_until"] = now + 600
        raise ValueError("Too many incorrect codes. Please try again later.")
    st.session_state["am_verify_attempts"] = attempts + 1
    try:
        reply = _post("verify", {"email": email, "token": token, "type": "email"})
    except ValueError:
        if st.session_state["am_verify_attempts"] >= 5:
            st.session_state["am_verify_backoff_until"] = now + 600
        raise ValueError("The code is incorrect, expired or already used.")
    access = reply.get("access_token")
    refresh = reply.get("refresh_token")
    # Independently revalidate the returned session with Supabase before
    # populating account data, rather than trusting the email field.
    from auth_callback import _verify_credentials
    verified = _verify_credentials(access, refresh)
    if not verified:
        raise ValueError("Email verification could not be confirmed.")
    if verified.get("email", "").lower() != email:
        raise ValueError("The verified account does not match this email.")
    st.session_state["am_auth"] = verified
    st.session_state["am_auth_signout"] = False
    st.session_state["am_auth_clear_storage"] = False
    st.session_state["am_cloud_loaded_for"] = None
    st.session_state["am_new_login"] = True
    st.session_state["am_verify_attempts"] = 0
    st.session_state.pop("am_pending_email", None)
    st.session_state.pop("am_pending_mode", None)
    return True


def ensure_session_valid():
    """Validate or renew an existing Supabase session before private data is used."""
    session = st.session_state.get("am_auth")
    if not session or not session.get("access_token"):
        return False
    url, key = _settings()
    try:
        response = requests.get(
            url + "/auth/v1/user",
            headers={"apikey": key, "Authorization": "Bearer " + session["access_token"]},
            timeout=12,
        )
        if response.status_code == 401 and session.get("refresh_token"):
            renewed = requests.post(
                url + "/auth/v1/token",
                params={"grant_type": "refresh_token"},
                headers={"apikey": key, "Content-Type": "application/json"},
                json={"refresh_token": session["refresh_token"]},
                timeout=12,
            )
            if renewed.status_code == 200:
                next_tokens = renewed.json()
                if next_tokens.get("access_token") and next_tokens.get("refresh_token"):
                    session["access_token"] = next_tokens["access_token"]
                    session["refresh_token"] = next_tokens["refresh_token"]
                    response = requests.get(
                        url + "/auth/v1/user",
                        headers={"apikey": key, "Authorization": "Bearer " + session["access_token"]},
                        timeout=12,
                    )
        if response.status_code == 401 or response.status_code == 403:
            st.session_state.pop("am_auth", None)
            st.session_state["am_auth_error"] = "Your session expired. Please sign in again."
            st.session_state["am_auth_signout"] = True
            return False
        if response.status_code != 200:
            return False
        user = response.json()
        # Protect against a stale/revoked account and any account which has
        # not completed email verification. Never authorize based on profile.
        if (user.get("id") != session.get("user_id")
                or not user.get("email_confirmed_at")):
            st.session_state.pop("am_auth", None)
            st.session_state["am_auth_signout"] = True
            st.session_state["am_cloud_loaded_for"] = None
            st.session_state["am_auth_error"] = (
                "Please verify your email address before signing in."
            )
            return False
        return True
    except requests.RequestException:
        return False


def _table_request(table, method="GET", payload=None, params=None, upsert=False):
    url, key = _settings()
    session = st.session_state.get("am_auth")
    if not session or not session.get("access_token"):
        raise RuntimeError("No authenticated learner")
    headers = {
        "apikey": key,
        "Authorization": "Bearer " + session["access_token"],
        "Content-Type": "application/json",
    }
    if upsert:
        headers["Prefer"] = "resolution=merge-duplicates,return=minimal"
    response = requests.request(
        method, url + "/rest/v1/" + table, headers=headers,
        params=params, json=payload, timeout=12,
    )
    if response.status_code >= 400:
        raise RuntimeError("Cloud save was not completed.")
    return response.json() if response.content and method == "GET" else None

def save_review_progress(surah_number, ayah_numbers):
    """Best-effort cloud revision record; never awards memorised status."""
    session = st.session_state.get("am_auth")
    if not session:
        return False
    rows = [
        {"user_id": session["user_id"], "surah_number": int(surah_number),
         "ayah_number": int(ayah), "practice_status": "reviewing"}
        for ayah in ayah_numbers
    ]
    if rows:
        _table_request("hifdh_progress", "POST", rows,
                       params={"on_conflict": "user_id,surah_number,ayah_number"}, upsert=True)
        # Next render reloads the authoritative cloud history and updated count.
        st.session_state["am_cloud_loaded_for"] = None
    return True


APP_REDIRECT_URL = "https://readandmemorisethequran-9uvtv8lpn9ozytdqtk6ceh.streamlit.app/"

@st.cache_data(ttl=30, show_spinner=False)
def _google_enabled(url, key):
    """Check the public provider status without accessing any private credentials."""
    try:
        response = requests.get(url + "/auth/v1/settings",
                                headers={"apikey": key}, timeout=5)
        if response.status_code == 200:
            return response.json().get("external", {}).get("google") is True
    except (requests.RequestException, ValueError, AttributeError):
        pass
    return False

GOOGLE_SIGNIN_JS = r"""
export default function({parentElement, data}) {
  const button = parentElement.querySelector("#am-google-signin");
  const message = parentElement.querySelector("#am-google-message");
  if (!button || !message) return;
  button.disabled = !data.enabled;
  message.textContent = data.enabled ? "" : "Google sign-in is being activated. Email and guest access remain available.";
  button.onclick = async () => {
    if (!data.enabled) return;
    button.disabled = true;
    message.textContent = "Connecting securely to Google…";
    try {
      const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, "");
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
      const url = new URL(data.authorize);
      url.searchParams.set("provider", "google");
      url.searchParams.set("redirect_to", data.redirect);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "s256");
      url.searchParams.set("prompt", "select_account");
      sessionStorage.setItem("al-muallim.google-pkce.v1", verifier);
      window.location.assign(url.href);
    } catch {
      message.textContent = "Google sign-in could not start. Please try again in this browser.";
      button.disabled = false;
    }
  };
}
"""

GOOGLE_SIGNIN_HTML = """
<div style="padding:4px 0 8px;text-align:center">
<button id="am-google-signin" type="button" disabled style="width:100%;min-height:54px;border:1px solid #D4AF6A;border-radius:13px;background:#F7F0DD;color:#0B2E25;font:600 16px system-ui;display:flex;align-items:center;justify-content:center;gap:12px;cursor:pointer">
<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.5-1.9 4.7-4.1 6.1v5.1h6.6c3.9-3.6 6.1-8.8 6.1-14.9z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.2 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3C9.1 39.5 16 44 24 44z"/><path fill="#FBBC05" d="M12.6 27.6c-.4-1.2-.6-2.4-.6-3.6s.2-2.5.6-3.6v-5.3H5.8C4.5 17.8 4 20.8 4 24s.5 6.2 1.8 8.9z"/><path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6 29.5 4 24 4 16 4 9.1 8.9 5.8 15.1l6.8 5.3C14.2 15.6 18.7 12 24 12z"/></svg>
Continue with Google</button>
<p id="am-google-message" role="status" aria-live="polite" style="font:12px system-ui;color:#BAA98A;margin:8px 0"></p></div>
"""

def render_google_signin():
    url, key = _settings()
    component = st.components.v2.component("am_google_signin_pkce_v1",
        html=GOOGLE_SIGNIN_HTML, js=GOOGLE_SIGNIN_JS)
    component(key="am_google_primary", data={
        "enabled": _google_enabled(url, key),
        "authorize": url + "/auth/v1/authorize",
        "redirect": APP_REDIRECT_URL,
    })

def render_account():
    st.markdown("""
<style>
div[data-testid="stDialog"] div[data-testid="stForm"] {border:1px solid rgba(214,186,128,.23);border-radius:17px;padding:20px;background:rgba(255,255,255,.025)}
div[data-testid="stDialog"] input {min-height:48px!important;border-radius:11px!important;background:rgba(255,255,255,.055)!important}
div[data-testid="stDialog"] button[kind="primaryFormSubmit"] {background:linear-gradient(110deg,#c99c51,#ead29b)!important;color:#211810!important;border:0!important;border-radius:11px!important;min-height:48px;font-weight:700!important}
.am-auth-hero {text-align:center;padding:5px 0 15px}
.am-auth-emblem {display:flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:14px;border:1px solid rgba(229,198,139,.35);margin:0 auto 14px;color:#e4c581;background:rgba(220,188,122,.07);font-size:25px}
.am-auth-overline {color:#d2b477;font-size:10px;letter-spacing:.18em;font-weight:700}
.am-auth-title {font-family:Georgia,serif;color:#eed9b2;font-size:clamp(26px,4vw,34px);margin:10px 0 5px;line-height:1.2}
.am-auth-subtitle {font-size:13px;color:#cfbea5;max-width:350px;margin:0 auto;line-height:1.6}
.am-auth-note {color:#c0ad90;font-size:12px;text-align:center;line-height:1.6;padding:8px 0}
@media(max-width:600px){div[data-testid="stDialog"] div[data-testid="stForm"]{padding:14px}.am-auth-hero{padding-top:0}}

.am-auth-letter,.am-auth-guide{border:1px solid #D4AF6A77;border-radius:24px;padding:20px;margin:12px 0;background:radial-gradient(ellipse at 50% 0%,#A4DEC32E,transparent 65%),linear-gradient(145deg,#103B34,#06231F);box-shadow:inset 0 1px 3px #F5EAD044,0 8px 26px #001A1833;color:#F5EAD0}
.am-auth-letter{text-align:center}.am-auth-letter h2,.am-auth-guide h3{font-family:Georgia,serif;color:#F5E0A0;margin:10px 0}.am-auth-letter p{font-size:14px;line-height:1.75;color:#D2E8DA}.am-auth-seal{width:64px;height:64px;margin:0 auto 15px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(180deg,#F5E0A0,#E8C97A 35%,#C9A227 70%,#A8862E);box-shadow:inset 0 2px 0 #FFFFFFCC,0 5px 25px #D4AF6A55;color:#06231F;font-size:32px}.am-auth-next{padding:14px;border:1px solid #D4AF6A66;border-radius:16px;background:#FFFFFF0D;line-height:1.6;font-size:13px}.am-auth-guide>div:not(.am-auth-overline){display:grid;gap:4px;padding:10px 0;border-bottom:1px solid #D4AF6A33}.am-auth-guide>div:last-child{border-bottom:0}.am-auth-guide b{color:#F5E0A0;font-size:13px}.am-auth-guide span{color:#D2E8DA;font-size:12px;line-height:1.5}
</style>
<div class="am-auth-hero">
<div class="am-auth-emblem" aria-hidden="true">✧</div>
<div class="am-auth-overline">AL-MU’ALLIM · YOUR QUR’AN COMPANION</div>
<div class="am-auth-title">Your journey, beautifully kept.</div>
<p class="am-auth-subtitle">Continue your Qur’an learning, memorisation and reflection from wherever you are.</p>
</div>
""", unsafe_allow_html=True)
    if not configured():
        st.info("Secure account sign-in is being prepared. Qur'an reading remains free without signing in.")
        return
    session = st.session_state.get("am_auth")
    if session:
        # Supabase, not Streamlit session state, is the account authority.
        if not ensure_session_valid():
            st.warning("Your session could not be verified. Please sign in again if needed.")
            return
        url, key = _settings()
        st.success("Your account is verified and signed in.")
        if session.get("email"):
            st.caption("Signed in as " + session["email"])
        st.caption("Membership: Free. Premium access is not yet linked to Stripe.")
        with st.form("am_cloud_profile"):
            display_name = st.text_input("Cloud profile name", value=st.session_state.get("name", ""), max_chars=80)
            save_profile = st.form_submit_button("Save name to my cloud account")
        if save_profile:
            try:
                _table_request("learner_profiles", "POST",
                    [{"user_id": session["user_id"], "display_name": display_name}],
                    params={"on_conflict": "user_id"}, upsert=True)
                st.session_state["name"] = display_name
                st.success("Your profile name has been saved.")
            except (RuntimeError, requests.RequestException):
                st.error("Could not save profile. Try again.")
        try:
            progress = _table_request("hifdh_progress", params={
                "select": "surah_number,ayah_number,practice_status",
                "order": "surah_number.asc,ayah_number.asc",
                "limit": "250",
            })
            st.caption(f"Verses recorded for cloud revision: {len(progress or [])}" +
                       (" (showing first 250)" if len(progress or []) == 250 else ""))
        except (RuntimeError, requests.RequestException):
            st.caption("Cloud revision count is temporarily unavailable.")
        if st.button("Sign out", key="am_signout"):
            try:
                requests.post(
                    url + "/auth/v1/logout",
                    headers={"apikey": key, "Authorization": "Bearer " + session["access_token"]},
                    timeout=8,
                )
            except requests.RequestException:
                pass
            st.session_state.pop("am_auth", None)
            st.session_state["am_auth_signout"] = True
            st.session_state["am_cloud_loaded_for"] = None
            st.session_state["am_cloud_review_rows"] = []
            st.session_state["am_profile_user"] = None
            st.session_state["name"] = ""
            st.session_state["results"] = {}
            st.rerun()
        return
    if st.session_state.get("am_auth_error"):
        st.warning(st.session_state.pop("am_auth_error"))

    st.caption("Recommended · Sign in or create your account in one secure step.")
    render_google_signin()
    if st.button("Explore as a guest", key="am_auth_guest", use_container_width=True):
        st.query_params["area"] = "home"
        st.rerun()
    with st.expander("Continue with email instead",
                     expanded=bool(st.session_state.get("am_pending_email"))):
        mode = st.segmented_control(
            "Account mode", options=["Sign in", "Create account"],
            default="Sign in", key="am_account_mode",
            label_visibility="collapsed", width="stretch",
        )
        if not mode:
            mode = "Sign in"
        st.markdown(
            "<div class='am-auth-note'>" +
            ("Welcome back. We'll send a secure sign-in link to your email."
             if mode == "Sign in" else
             "Create a free account to keep your Qur’an progress together.") +
            "</div>", unsafe_allow_html=True,
        )

        if st.session_state.get("am_pending_email") and st.session_state.get("am_pending_mode") == mode:
            st.markdown("""
    <div class="am-auth-letter"><div class="am-auth-seal" aria-hidden="true">✧</div>
    <div class="am-auth-overline">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>
    <h2>A beautiful beginning</h2>
    <p>May Allah bless your journey with the Qur’an, make its words easy to remember, and grant you understanding and steadfastness.</p>
    <p>One ayah, one sincere intention, one small step at a time.</p>
    <div class="am-auth-next"><b>Check your inbox</b><br>We have requested your secure sign-in email. Open the newest message and use its link, or enter its code below.</div></div>
    """, unsafe_allow_html=True)
            if st.button("Request a fresh link or change email", key="am_switch_email",
                         use_container_width=True):
                st.session_state.pop("am_pending_email", None)
                st.session_state.pop("am_pending_mode", None)
                st.rerun()
            st.caption("If no email arrives, check Spam/Junk. Sending is rate-limited; "
                       "please do not repeatedly tap the request button.")
            st.markdown("**Enter the verification code**")
            st.caption("If your email includes a six-digit code, enter it here instead "
                       "of opening the confirmation link. If the email only has a link, "
                       "use that link; code login needs the Supabase email template "
                       "to include its OTP token.")
            with st.form("am_verify_otp"):
                otp = st.text_input(
                    "Email verification code", max_chars=8,
                    placeholder="6-digit code",
                    key="am_email_otp_input",
                )
                verify = st.form_submit_button(
                    "Verify and sign in", use_container_width=True, type="primary")
            if verify:
                try:
                    verify_email_code(st.session_state["am_pending_email"], otp)
                    st.rerun()
                except ValueError as exc:
                    st.error(str(exc))
                except (requests.RequestException, RuntimeError):
                    st.error("Verification is temporarily unavailable. Please try again later.")
        else:
            with st.form("am_magic_link_request"):
                email = st.text_input("Email address", placeholder="name@example.com", key="am_auth_email")
                send = st.form_submit_button("Continue with email", use_container_width=True, type="primary")
            if send:
                try:
                    st.session_state["am_pending_email"] = request_magic_link(
                        email, create_account=(mode == "Create account"))
                    st.session_state["am_pending_mode"] = mode
                    st.rerun()
                except ValueError as exc:
                    st.error(str(exc))
                except (requests.RequestException, RuntimeError):
                    st.error("The email service is temporarily unavailable. Please try again later.")

    st.markdown("""<div class="am-auth-guide"><div class="am-auth-overline">YOUR FIRST STEPS</div><h3>One ayah at a time</h3><div><b>01 · Read &amp; listen</b><span>Choose a surah and follow your reciter.</span></div><div><b>02 · Memorise</b><span>Repeat ayahs, hide the text and practise reciting.</span></div><div><b>03 · Understand &amp; review</b><span>Explore meanings, practise words and revisit passages.</span></div><div><b>04 · My Journey</b><span>Set your Hifdh goal and follow your revision calendar.</span></div><div><b>05 · Sanctuary</b><span>Use earned coins to personalise your quiet space.</span></div></div>""", unsafe_allow_html=True)
    st.markdown(
        "<div class='am-auth-note'>No password required · Secure Google or email sign-in"
        "<br>Qur’an reading remains free without an account.</div>",
        unsafe_allow_html=True,
    )
