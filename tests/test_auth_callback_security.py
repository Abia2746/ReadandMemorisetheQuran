"""Security regressions for Supabase email callback validation.

Pure tests extract _verify_credentials from its AST so the Streamlit UI
dependency is not needed in the lightweight GitHub Actions test runner.
"""
import ast
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
SOURCE = (ROOT / "auth_callback.py").read_text(encoding="utf-8")
TREE = ast.parse(SOURCE)
FUNC = next(n for n in TREE.body if isinstance(n, ast.FunctionDef) and
            n.name == "_verify_credentials")


class Response:
    def __init__(self, code, payload=None):
        self.status_code = code
        self.payload = payload or {}

    def json(self):
        return self.payload


class FakeRequests:
    def __init__(self, replies):
        self.replies = iter(replies)
        self.calls = []

    def get(self, url, **kwargs):
        self.calls.append(("GET", url))
        return next(self.replies)

    def post(self, url, **kwargs):
        self.calls.append(("POST", url))
        return next(self.replies)


def call_verify(responses, refresh='r' * 50):
    transport = FakeRequests(responses)
    fn_ast = ast.Module(body=[FUNC], type_ignores=[])
    scope = {"requests": transport}
    exec(compile(fn_ast, "auth_callback.py", "exec"), scope)
    fake_config = types.ModuleType("supabase_auth")
    fake_config._settings = lambda: ("https://example.supabase.co", "publishable")
    with patch.dict(sys.modules, {"supabase_auth": fake_config}):
        result = scope["_verify_credentials"]("a" * 50, refresh)
    return result, transport.calls


class VerifyCredentialsTests(unittest.TestCase):
    def test_verified_account_accepted(self):
        account, calls = call_verify([
            Response(200, {
                "id": "user-1", "email": "example@example.com",
                "email_confirmed_at": "2026-11-24T00:00:00Z",
            })
        ])
        self.assertEqual(account["user_id"], "user-1")
        self.assertEqual(len(calls), 1)

    def test_short_opaque_refresh_token_accepted_after_server_verification(self):
        account, calls = call_verify([
            Response(200, {"id": "user-1", "email_confirmed_at": "2026-12-05",
                           "user_metadata": {"full_name": "Example Learner"}})
        ], refresh="abc123xyz789")
        self.assertEqual(account["refresh_token"], "abc123xyz789")
        self.assertEqual(account["display_name"], "Example Learner")
        self.assertEqual(len(calls), 1)

    def test_short_rotated_refresh_token_accepted(self):
        account, calls = call_verify([
            Response(401),
            Response(200, {"access_token": "n" * 60, "refresh_token": "short123456"}),
            Response(200, {"id": "user-2", "email_confirmed_at": "2026-12-05"}),
        ])
        self.assertEqual(account["refresh_token"], "short123456")
        self.assertEqual([method for method, _ in calls], ["GET", "POST", "GET"])

    def test_empty_refresh_token_rejected(self):
        account, calls = call_verify([], refresh="")
        self.assertIsNone(account)
        self.assertEqual(calls, [])

    def test_unconfirmed_email_denied(self):
        account, calls = call_verify([
            Response(200, {"id": "user-1", "email_confirmed_at": None})
        ])
        self.assertIsNone(account)
        self.assertEqual(len(calls), 1)

    def test_refresh_rotation_reverified(self):
        account, calls = call_verify([
            Response(401),
            Response(200, {"access_token": "n" * 60, "refresh_token": "q" * 60}),
            Response(200, {"id": "user-2", "email_confirmed_at": "2026-11-24"}),
        ])
        self.assertEqual(account["access_token"], "n" * 60)
        self.assertEqual(account["refresh_token"], "q" * 60)
        self.assertEqual([method for method, _ in calls], ["GET", "POST", "GET"])

    def test_failed_refresh_denied(self):
        account, calls = call_verify([Response(401), Response(400)])
        self.assertIsNone(account)
        self.assertEqual(len(calls), 2)

    def test_no_auth_tokens_written_to_query_parameters(self):
        self.assertIn("window.history.replaceState", SOURCE)
        self.assertIn("setTriggerValue(\"tokens\"", SOURCE)
        self.assertIn("am_auth_clear_storage", SOURCE)
        self.assertNotIn("window.location.search + \"?access_token", SOURCE)



class AuthNavigationTests(unittest.TestCase):
    def test_social_link_preserves_pkce_and_uses_standard_provider_flow(self):
        import base64
        import hashlib
        import secrets
        from urllib.parse import urlencode, urlsplit, parse_qs
        source = (ROOT / "supabase_auth.py").read_text(encoding="utf-8")
        node = next(n for n in ast.parse(source).body
                    if isinstance(n, ast.FunctionDef) and n.name == "_social_link")
        scope = dict(base64=base64, hashlib=hashlib, secrets=secrets,
                     urlencode=urlencode, APP_REDIRECT_URL="https://example.streamlit.app/")
        exec(compile(ast.Module(body=[node],type_ignores=[]),"supabase_auth.py","exec"),scope)
        link, verifier = scope["_social_link"]("https://example.supabase.co","google")
        parsed = urlsplit(link)
        params = parse_qs(parsed.query)
        self.assertEqual(parsed.path,"/auth/v1/authorize")
        self.assertEqual(params["provider"],["google"])
        self.assertEqual(params["code_challenge_method"],["s256"])
        self.assertEqual(params["redirect_to"],["https://example.streamlit.app/"])
        self.assertEqual(params["code_challenge"][0],base64.urlsafe_b64encode(
            hashlib.sha256(verifier.encode("ascii")).digest()).decode("ascii").rstrip("="))
        self.assertNotIn("prompt",params)

    def test_email_request_and_pending_state_keep_account_route(self):
        source = (ROOT / "supabase_auth.py").read_text(encoding="utf-8")
        app = (ROOT / "app.py").read_text(encoding="utf-8")
        self.assertIn('st.session_state["am_pending_mode"] = mode\n                    st.query_params["area"] = "profile"',source)
        self.assertIn('if st.session_state.get("am_pending_email") and not st.session_state.get("am_auth"):',app)
        self.assertNotIn('@st.dialog("Welcome to Al-Mu’allim"',app)

    def test_callback_marks_email_link_as_fresh_login(self):
        self.assertIn('source: "email_link"',SOURCE)
        self.assertIn('payload.get("source") == "email_link"',SOURCE)
        self.assertIn('if fresh_login:\n        st.session_state["am_auth_return_home"] = True',SOURCE)


    def test_temporary_user_endpoint_error_does_not_invalidate_saved_session(self):
        with self.assertRaises(RuntimeError):
            call_verify([Response(503)])

    def test_temporary_refresh_error_does_not_invalidate_saved_session(self):
        with self.assertRaises(RuntimeError):
            call_verify([Response(401),Response(503)])

    def test_restore_handshake_and_storage_acknowledgement(self):
        self.assertIn('report("persisted")',SOURCE)
        self.assertIn('if (store.getItem(key) !== next) throw Error("storage not saved")',SOURCE)
        self.assertIn('elif ready != "persisted":',SOURCE)
        self.assertIn('payload.get("ticket") == ticket',SOURCE)
        self.assertIn('st.info("Checking your saved session…")',SOURCE)
        self.assertIn('st.session_state["am_auth_return_home"] = True',SOURCE)


if __name__ == "__main__":
    unittest.main()
