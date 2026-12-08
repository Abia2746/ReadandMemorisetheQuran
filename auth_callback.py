"""Streamlit Components v2 bridge for Supabase email authentication.

Preview-only persistence: browser localStorage has XSS exposure and must be
replaced with HttpOnly cookie sessions before taking real payments.
Supabase Auth validates every received token before the browser persists it.
Do not log email callback fragments or bearer/refresh tokens.
"""
import re
import hashlib
import secrets
import requests
import streamlit as st

MAGIC_LINK_JS = r"""
export default function({setTriggerValue, data}) {
  const key = "al-muallim.preview-auth.v1";
  const pkceKey = "al-muallim.google-pkce.v1";
  const active = data?.session;
  const clear = !!data?.clear;
  const ticket = data?.ticket;
  function report(status) {
    const marker = ticket + ":" + status;
    if (window.__amAuthStatus === marker) return;
    window.__amAuthStatus = marker;
    setTriggerValue("auth_status", {ticket, status});
  }
  function storage() {
    try { return window.localStorage; } catch { return null; }
  }
  const store = storage();
  if (clear) {
    try { store?.removeItem(key); } catch {}
    try { sessionStorage.removeItem(pkceKey); } catch {}
    window.__amAuthPending = null;
    window.__amRestoreAttempted = null;
    report("cleared");
    return;
  }
  // Never announce authenticated readiness until the verified pair has
  // actually been written and read back from durable same-origin storage.
  if (active?.access_token && active?.refresh_token) {
    try {
      if (!store) throw Error("storage unavailable");
      const next = JSON.stringify({access_token: active.access_token, refresh_token: active.refresh_token});
      if (store.getItem(key) !== next) store.setItem(key, next);
      if (store.getItem(key) !== next) throw Error("storage not saved");
      window.__amAuthPending = null;
      report("persisted");
    } catch { report("storage_unavailable"); }
    return;
  }
  try {
    const current = new URL(window.location.href);
    const code = current.searchParams.get("code");
    if (code || current.searchParams.has("error")) {
      let verifier = null;
      try { verifier = sessionStorage.getItem(pkceKey); sessionStorage.removeItem(pkceKey); } catch {}
      for (const name of ["code", "error", "error_code", "error_description"]) current.searchParams.delete(name);
      window.history.replaceState(null, "", current.pathname + current.search + current.hash);
      if (code && verifier && /^[A-Za-z0-9_-]{43}$/.test(verifier)) {
        window.__amAuthPending = {kind:"oauth_code", payload:{code, verifier}};
      } else { window.__amAuthPending = {kind:"auth_error", payload:"oauth_failed"}; }
    }
    const hash = window.location.hash;
    if (hash && (hash.includes("access_token=") || hash.includes("error="))) {
      const p = new URLSearchParams(hash.slice(1));
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      if (p.get("error")) {
        window.__amAuthPending = {kind:"auth_error",payload:p.get("error_code")==="otp_expired"?"expired":"failed"};
      } else if (p.get("access_token") && p.get("refresh_token") && (p.get("token_type")||"").toLowerCase()==="bearer") {
        window.__amAuthPending = {kind:"tokens",payload:{access_token:p.get("access_token"),refresh_token:p.get("refresh_token"),source: "email_link"}};
      }
    }
    // A stale/expired link must not erase an existing saved session.
    // Attempt restoration first, then validate with Supabase before use.
    if (window.__amAuthPending?.kind==="auth_error" && store?.getItem(key)) {
      window.__amAuthPending=null;
    }
    // Fresh valid callback credentials remain in page memory until verified.
    if (window.__amAuthPending) {
      if (window.__amRestoreAttempted === ticket) return;
      window.__amRestoreAttempted = ticket;
      const pending = window.__amAuthPending;
      setTriggerValue(pending.kind, pending.kind === "auth_error" ? {ticket, reason:pending.payload} : {...pending.payload,ticket});
      return;
    }
    if (!store) { report("storage_unavailable"); return; }
    const raw = store.getItem(key);
    if (!raw) { report("empty"); return; }
    let tokens;
    try { tokens = JSON.parse(raw); } catch { store.removeItem(key); report("empty"); return; }
    if (!tokens?.access_token || !tokens?.refresh_token) {
      store.removeItem(key); report("empty"); return;
    }
    if (window.__amRestoreAttempted === ticket) return;
    window.__amRestoreAttempted = ticket;
    setTriggerValue("tokens", {...tokens,ticket});
  } catch { report("storage_unavailable"); }
}
"""


def _verify_credentials(access, refresh):
    """Resolve session to a verified Supabase account, refreshing if necessary."""
    from supabase_auth import _settings
    if not (isinstance(access, str) and isinstance(refresh, str)
            and 20 < len(access) < 8192 and 0 < len(refresh) < 8192):
        return None
    url, key = _settings()
    headers = {"apikey": key, "Authorization": "Bearer " + access}
    response = requests.get(url + "/auth/v1/user", headers=headers, timeout=12)
    if response.status_code == 401:
        renewed = requests.post(
            url + "/auth/v1/token", params={"grant_type": "refresh_token"},
            headers={"apikey": key, "Content-Type": "application/json"},
            json={"refresh_token": refresh}, timeout=12,
        )
        if renewed.status_code >= 500 or renewed.status_code == 429:
            raise RuntimeError("Session renewal temporarily unavailable")
        if renewed.status_code != 200:
            return None
        tokens = renewed.json()
        access, refresh = tokens.get("access_token"), tokens.get("refresh_token")
        if not (isinstance(access, str) and isinstance(refresh, str)
                and 20 < len(access) < 8192 and 0 < len(refresh) < 8192):
            return None
        response = requests.get(
            url + "/auth/v1/user",
            headers={"apikey": key, "Authorization": "Bearer " + access},
            timeout=12,
        )
    if response.status_code >= 500 or response.status_code == 429:
        raise RuntimeError("Session verification temporarily unavailable")
    if response.status_code != 200:
        return None
    user = response.json()
    if not isinstance(user.get("id"), str) or not user.get("id"):
        return None
    if not user.get("email_confirmed_at"):
        # An unconfirmed identity must not be silently treated as verified.
        return None
    metadata = user.get("user_metadata")
    display_name = ""
    if isinstance(metadata, dict):
        for field in ("full_name", "name"):
            if isinstance(metadata.get(field), str) and metadata[field].strip():
                display_name = metadata[field].strip()[:80]
                break
    return {"access_token": access, "refresh_token": refresh,
            "user_id": user["id"], "email": user.get("email", ""),
            "display_name": display_name}


def _exchange_google_code(payload):
    """Exchange a one-use OAuth code, then verify the Supabase identity."""
    from supabase_auth import _settings
    code, verifier = payload.get("code"), payload.get("verifier")
    if not isinstance(code, str) or not re.fullmatch(r"[A-Za-z0-9_-]{16,512}", code):
        return None
    if not isinstance(verifier, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", verifier):
        return None
    url, key = _settings()
    response = requests.post(
        url + "/auth/v1/token", params={"grant_type": "pkce"},
        headers={"apikey": key, "Content-Type": "application/json"},
        json={"auth_code": code, "code_verifier": verifier}, timeout=15,
    )
    if response.status_code != 200:
        return None
    tokens = response.json()
    return _verify_credentials(tokens.get("access_token"), tokens.get("refresh_token"))


def accept_magic_link_tokens():
    """Wait for browser restoration/persistence before rendering account controls."""
    callback = st.components.v2.component(
        "al_muallim_auth_bridge_verified_v4",
        html="<div aria-hidden='true' style='height:0'></div>",
        js=MAGIC_LINK_JS,
    )
    session = st.session_state.get("am_auth")
    clear = bool(st.session_state.get("am_auth_signout")
                 or st.session_state.get("am_auth_clear_storage"))
    nonce = st.session_state.get("am_auth_handshake_nonce")
    if not nonce:
        nonce = secrets.token_hex(16)
        st.session_state["am_auth_handshake_nonce"] = nonce
    revision = hashlib.sha256((session.get("access_token","") + session.get("refresh_token","")).encode()).hexdigest() if session else "guest"
    ticket = nonce + ":" + ("clear" if clear else revision)
    result = callback(
        key="am_auth_verified_callback_v4",
        data={"session": {"access_token": session.get("access_token"),
                          "refresh_token": session.get("refresh_token")} if session else None,
              "clear": clear, "ticket": ticket},
        on_tokens_change=lambda: None,
        on_oauth_code_change=lambda: None,
        on_auth_error_change=lambda: None,
        on_auth_status_change=lambda: None,
    )
    status = result.auth_status
    if isinstance(status, dict) and status.get("ticket") == ticket:
        st.session_state["am_auth_browser_status"] = status
    ack = st.session_state.get("am_auth_browser_status") or {}
    ready = ack.get("status") if ack.get("ticket") == ticket else None
    if clear:
        if ready == "cleared":
            st.session_state["am_auth_signout"] = False
            st.session_state["am_auth_clear_storage"] = False
            st.session_state.pop("am_auth_handshake_nonce", None)
            st.session_state.pop("am_auth_browser_status", None)
            st.rerun()
        st.info("Signing out securely…")
        st.stop()
    if session:
        if ready == "storage_unavailable":
            st.warning("You are signed in for this visit, but your browser blocked persistent website storage. Allow website data to stay signed in.")
        elif ready != "persisted":
            st.info("Securing your session…")
            st.stop()
        if st.session_state.pop("am_auth_return_home", False):
            st.query_params["area"] = "home"
        return
    error = result.auth_error
    if isinstance(error, dict) and error.get("ticket") == ticket:
        st.session_state["am_auth_error"] = (
            "This email link has expired or was already used. Request a new link."
            if error.get("reason") == "expired" else "Sign-in could not be completed. Please try again."
        )
        st.session_state["am_auth_clear_storage"] = True
        st.rerun()
    oauth, payload = result.oauth_code, result.tokens
    oauth = oauth if isinstance(oauth, dict) and oauth.get("ticket") == ticket else None
    payload = payload if isinstance(payload, dict) and payload.get("ticket") == ticket else None
    if not isinstance(oauth, dict) and not isinstance(payload, dict):
        if ready in ("empty", "storage_unavailable"):
            if ready == "storage_unavailable":
                st.warning("Persistent browser storage is unavailable. Sign-in may not survive closing this browser.")
            return
        st.info("Checking your saved session…")
        st.stop()
    try:
        if isinstance(oauth, dict):
            verified = _exchange_google_code(oauth)
        else:
            verified = _verify_credentials(payload.get("access_token"), payload.get("refresh_token"))
    except (requests.RequestException, RuntimeError, ValueError):
        st.warning("The sign-in service is temporarily unavailable. Your saved session has not been deleted.")
        if st.button("Retry secure connection",key="am_auth_retry_restore"):
            st.session_state.pop("am_auth_handshake_nonce", None)
            st.rerun()
        st.stop()
    if not verified:
        st.session_state["am_auth_error"] = "Your session is no longer valid. Please sign in again."
        st.session_state["am_auth_clear_storage"] = True
        st.rerun()
    st.session_state["am_auth"] = verified
    st.session_state["am_auth_signout"] = False
    st.session_state["am_auth_clear_storage"] = False
    st.session_state["am_cloud_loaded_for"] = None
    fresh_login = isinstance(oauth, dict) or (isinstance(payload, dict) and payload.get("source") == "email_link")
    st.session_state["am_new_login"] = fresh_login
    if fresh_login:
        st.session_state["am_auth_return_home"] = True
    st.session_state.pop("am_pending_email", None)
    st.session_state.pop("am_pending_mode", None)
    st.session_state.pop("am_auth_error", None)
    st.rerun()
