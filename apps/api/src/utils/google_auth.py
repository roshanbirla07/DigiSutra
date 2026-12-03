import secrets
import uuid

import jwt
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from werkzeug.security import generate_password_hash

from configuration import variables
from configuration.db_routing import db, session_rollback
from models.user import User
from utils.auth import AuthError
from utils.constants import USER_TYPE


google_keys = jwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", timeout=5)


def google_client_id():
    return getattr(variables, "CLIENT_ID", "")


def verify_google_token(credential):
    if not google_client_id():
        raise AuthError("Google sign-in is not configured")
    if not isinstance(credential, str) or not credential or len(credential) > 8192:
        raise AuthError("Invalid Google credential")
    try:
        key = google_keys.get_signing_key_from_jwt(credential).key
        claims = jwt.decode(
            credential, key, algorithms=["RS256"], audience=google_client_id(),
            issuer=["https://accounts.google.com", "accounts.google.com"],
            options={"require": ["sub", "exp", "iat", "iss", "aud", "email"]},
        )
    except (jwt.PyJWTError, ValueError, TypeError) as exc:
        raise AuthError("Invalid or expired Google credential") from exc
    subject = claims["sub"]
    if not isinstance(subject, str) or not subject.strip() or len(subject) > 255:
        raise AuthError("Invalid Google account ID")
    if claims.get("email_verified") is not True:
        raise AuthError("Google email must be verified")
    email = claims["email"]
    if not isinstance(email, str) or not email or len(email) > 254:
        raise AuthError("Google email is unsupported")
    return claims


def _active_user(user):
    if str(user.is_active).lower() in {"false", "0", "inactive"}:
        raise AuthError("User is inactive")
    return user


@session_rollback(db)
def google_user(claims):
    subject = claims["sub"]
    user = User.query.filter_by(google_sub=subject).first()
    if user:
        return _active_user(user)
    email = claims["email"].lower()
    existing = User.query.filter(func.lower(User.email) == email).first()
    if existing:
        if existing.google_sub == subject:
            return _active_user(existing)
        raise AuthError("Sign in with your password, then link Google in account settings.")
    user = User(
        uuid=f"user::{uuid.uuid4()}", google_sub=subject,
        username=f"google_{secrets.token_hex(12)}", email=email,
        first_name=str(claims.get("given_name") or claims.get("name") or "Google user")[:50],
        last_name=str(claims.get("family_name") or "")[:50],
        password=generate_password_hash(secrets.token_urlsafe(48)),
        user_type=USER_TYPE.CUSTOMER.value, is_active="true",
    )
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        # Another first sign-in may have created the same Google identity.
        user = User.query.filter_by(google_sub=subject).first()
        if not user:
            raise AuthError("Google sign-in could not be completed. Please retry.") from exc
    return _active_user(user)


@session_rollback(db)
def link_google(user, claims):
    # Lock the local account too: two different Google accounts must not replace
    # one another when linking requests arrive concurrently.
    user = User.query.filter_by(id=user.id).populate_existing().with_for_update().one()
    _active_user(user)
    if user.google_sub and user.google_sub != claims["sub"]:
        raise AuthError("This account already has a different Google sign-in")
    user.google_sub = claims["sub"]
    try:
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        raise AuthError("This Google account is already linked") from exc
    return user
