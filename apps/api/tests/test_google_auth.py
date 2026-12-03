import os
import sys
import time
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import jwt
from cryptography.hazmat.primitives.asymmetric.rsa import generate_private_key
from flask import Flask

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "src")))

from configuration.db_routing import db
from controllers.user import GoogleLogin, GoogleLink
from models.user import User
from utils.auth import AuthError
from utils.google_auth import google_client_id, google_user, link_google, verify_google_token


class GoogleTokenTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.key = generate_private_key(public_exponent=65537, key_size=2048)

    def test_client_id_configuration_name(self):
        with patch("utils.google_auth.variables.CLIENT_ID", "configured-client", create=True):
            self.assertEqual(google_client_id(), "configured-client")

    def test_token_validates_signature_claims_and_input_limits(self):
        claims = dict(sub="123456", email="buyer@gmail.com", email_verified=True,
                      iss="https://accounts.google.com", aud="client-id",
                      iat=int(time.time()), exp=int(time.time()) + 300)
        cases = [{"aud": "other-client"}, {"iss": "https://attacker.example"},
                 {"exp": int(time.time()) - 1}, {"iat": int(time.time()) + 300},
                 {"email_verified": False}, {"email_verified": "true"},
                 {"sub": ""}, {"sub": "x" * 256}, {"email": "x" * 255},
                 {"email": []}]
        with patch("utils.google_auth.google_client_id", return_value="client-id"), \
                patch("utils.google_auth.google_keys.get_signing_key_from_jwt",
                      return_value=SimpleNamespace(key=self.key.public_key())) as lookup:
            self.assertEqual(verify_google_token(jwt.encode(claims, self.key, algorithm="RS256"))["sub"], "123456")
            for changes in cases:
                with self.subTest(changes=changes), self.assertRaises(AuthError):
                    verify_google_token(jwt.encode({**claims, **changes}, self.key, algorithm="RS256"))
            for missing in ("exp", "iat", "sub", "iss", "aud", "email"):
                with self.subTest(missing=missing), self.assertRaises(AuthError):
                    verify_google_token(jwt.encode({k: v for k, v in claims.items() if k != missing},
                                                  self.key, algorithm="RS256"))
            other_key = generate_private_key(public_exponent=65537, key_size=2048)
            with self.assertRaises(AuthError):
                verify_google_token(jwt.encode(claims, other_key, algorithm="RS256"))
            with self.assertRaises(AuthError):
                verify_google_token(jwt.encode(claims, "attacker-key", algorithm="HS256"))
            lookup.reset_mock()
            for credential in (None, [], "", "x" * 8193):
                with self.subTest(credential_type=type(credential).__name__), self.assertRaises(AuthError):
                    verify_google_token(credential)
            lookup.assert_not_called()

    def test_key_fetch_failure_is_an_authentication_error(self):
        with patch("utils.google_auth.google_client_id", return_value="client-id"), \
                patch("utils.google_auth.google_keys.get_signing_key_from_jwt",
                      side_effect=jwt.PyJWKClientConnectionError("unavailable")), \
                self.assertRaises(AuthError):
            verify_google_token("credential")


class GoogleAccountTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite://"
        db.init_app(self.app)
        self.context = self.app.app_context()
        self.context.push()
        self.addCleanup(self.context.pop)
        self.addCleanup(db.session.remove)
        User.__table__.create(db.engine)
        self.claims = {"sub": "123456", "email": "buyer@gmail.com", "given_name": "Buyer"}

    def password_user(self, **values):
        data = dict(uuid="user::password", username="password-buyer", password="unused",
                    email=self.claims["email"], first_name="Buyer", is_active="true", user_type="customer")
        user = User(**{**data, **values})
        db.session.add(user)
        db.session.commit()
        return user

    def test_google_identity_is_separate_and_survives_email_changes(self):
        user = google_user(self.claims)
        self.assertTrue(user.uuid.startswith("user::"))
        self.assertEqual(user.google_sub, self.claims["sub"])
        self.assertEqual(user.user_type, "customer")
        self.assertEqual(google_user({**self.claims, "email": "changed@gmail.com"}).id, user.id)
        self.assertEqual(User.query.count(), 1)
        user.is_active = "false"
        db.session.commit()
        with self.assertRaises(AuthError):
            google_user(self.claims)

    def test_long_email_is_persisted_without_truncation(self):
        email = "buyer@" + "a" * 63 + "." + "b" * 63 + "." + "c" * 63 + ".example"
        self.assertGreater(len(email), 50)
        self.assertEqual(google_user({**self.claims, "email": email}).email, email)

    def test_password_user_can_explicitly_link_without_changing_identity(self):
        user = self.password_user()
        original_id, original_uuid, original_password = user.id, user.uuid, user.password
        with self.assertRaises(AuthError):
            google_user(self.claims)
        link_google(user, self.claims)
        linked = google_user(self.claims)
        self.assertEqual((linked.id, linked.uuid, linked.password),
                         (original_id, original_uuid, original_password))
        self.assertEqual(link_google(user, self.claims).id, user.id)
        self.assertEqual(User.query.count(), 1)

    def test_google_identity_cannot_move_or_replace_another_identity(self):
        first = self.password_user()
        second = self.password_user(uuid="user::second", username="second", email="second@gmail.com")
        link_google(first, self.claims)
        with self.assertRaises(AuthError):
            link_google(second, self.claims)
        with self.assertRaises(AuthError):
            link_google(first, {**self.claims, "sub": "other-sub"})
        self.assertEqual(User.query.filter_by(id=first.id).one().google_sub, self.claims["sub"])
        self.assertIsNone(User.query.filter_by(id=second.id).one().google_sub)

    def test_inactive_user_cannot_link_google(self):
        user = self.password_user(is_active="false")
        with self.assertRaises(AuthError):
            link_google(user, self.claims)
        self.assertIsNone(user.google_sub)

    def test_concurrent_first_login_recovers_unique_constraint_winner(self):
        original_commit = db.session.commit

        def concurrent_commit():
            with db.engine.begin() as connection:
                connection.execute(User.__table__.insert().values(
                    uuid="user::winner", username="winner", password="unused", first_name="Buyer",
                    email=self.claims["email"], google_sub=self.claims["sub"], is_active="true"))
            original_commit()

        with patch.object(db.session, "commit", side_effect=concurrent_commit):
            user = google_user(self.claims)
        self.assertEqual(user.uuid, "user::winner")
        self.assertEqual(User.query.count(), 1)

    def test_unrelated_unique_constraint_failure_is_not_a_500(self):
        original_commit = db.session.commit

        def conflicting_commit():
            candidate = next(iter(db.session.new))
            with db.engine.begin() as connection:
                connection.execute(User.__table__.insert().values(
                    uuid="user::other", username=candidate.username, password="unused", first_name="Other"))
            original_commit()

        with patch.object(db.session, "commit", side_effect=conflicting_commit), self.assertRaises(AuthError):
            google_user(self.claims)


class GoogleEndpointTests(unittest.TestCase):
    def setUp(self):
        app = Flask(__name__)
        app.add_url_rule("/google", view_func=GoogleLogin.as_view("google"))
        app.add_url_rule("/link", view_func=GoogleLink.as_view("link"))
        self.client = app.test_client()
        self.user = SimpleNamespace(uuid="user::123", username="buyer", email="buyer@gmail.com",
                                    first_name="Buyer", last_name="", phone_number=None,
                                    user_type="customer", is_active="true", google_sub="123",
                                    created_on=None, modified_on=None)

    def test_configuration_input_and_session_response(self):
        self.assertEqual(self.client.get("/google").status_code, 405)
        with patch("controllers.user.google_client_id", return_value=""):
            self.assertEqual(self.client.post("/google", json={}).status_code, 503)
        with patch("controllers.user.google_client_id", return_value="client-id"):
            for data in ({}, [], {"credential": 42}, {"credential": "x" * 8193}):
                self.assertEqual(self.client.post("/google", json=data).status_code, 400)
            with patch("controllers.user.verify_google_token", side_effect=AuthError("Invalid credential")):
                self.assertEqual(self.client.post("/google", json={"credential": "invalid"}).status_code, 401)
            with patch("controllers.user.verify_google_token", return_value={}), \
                    patch("controllers.user.google_user", return_value=self.user), \
                    patch("controllers.user.create_access_token", return_value="app-token"):
                response = self.client.post("/google", json={"credential": "google-token"})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json["token"], "app-token")
                self.assertEqual(response.json["uuid"], "user::123")
                self.assertTrue(response.json["google_linked"])

    def test_link_requires_both_local_authentication_and_google_verification(self):
        with patch("controllers.user.link_google") as link:
            self.assertEqual(self.client.post("/link", json={"credential": "token"}).status_code, 401)
            link.assert_not_called()
        headers = {"Authorization": "Bearer local-token"}
        with patch("utils.auth.verify_access_token", return_value=(self.user, {})), \
                patch("controllers.user.google_client_id", return_value="client-id"), \
                patch("controllers.user.verify_google_token", side_effect=AuthError("Invalid Google credential")), \
                patch("controllers.user.link_google") as link:
            self.assertEqual(self.client.post("/link", headers=headers, json={"credential": "bad"}).status_code, 400)
            link.assert_not_called()
        with patch("utils.auth.verify_access_token", return_value=(self.user, {})), \
                patch("controllers.user.google_client_id", return_value="client-id"), \
                patch("controllers.user.verify_google_token", return_value={"sub": "123"}), \
                patch("controllers.user.link_google", return_value=self.user):
            response = self.client.post("/link", headers=headers, json={"credential": "good"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json, {"google_linked": True})
