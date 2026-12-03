from functools import wraps

from flask import g, jsonify, request

from models.seller import SellerApplication, SellerProfile

# Applications a reviewer still has to decide. Applicants in these states may
# build private draft products so they are ready to publish once approved.
APPLICANT_DRAFT_STATUSES = frozenset({"submitted", "under_review", "kyc_pending", "kyc_in_review", "needs_information"})


def seller_is_suspended(user):
    profile = SellerProfile.query.filter_by(user_id=user.id).first()
    return bool(profile and profile.is_suspended)


def require_operational_seller(user):
    if seller_is_suspended(user):
        raise ValueError("Seller account is suspended")
    return user


def applicant_can_author_drafts(user):
    application = SellerApplication.query.filter_by(user_id=user.id).first()
    return bool(application and application.status in APPLICANT_DRAFT_STATUSES)


def can_author_drafts(user):
    role = str(getattr(user, "user_type", "")).lower()
    if role == "admin":
        return True
    if role == "seller":
        return not seller_is_suspended(user)
    if role == "customer":
        return applicant_can_author_drafts(user)
    return False


def require_draft_author(methods=None):
    """Run after require_auth: customers pass only while their seller application is in review."""
    allowed_methods = {str(method).upper() for method in methods} if methods else None

    def decorator(view_func):
        @wraps(view_func)
        def wrapped(*args, **kwargs):
            if allowed_methods and request.method.upper() not in allowed_methods:
                return view_func(*args, **kwargs)
            user = getattr(g, "user", None)
            if not user or str(user.user_type).lower() != "customer":
                return view_func(*args, **kwargs)
            if not applicant_can_author_drafts(user):
                return jsonify({"error": "Submit a seller application to start building products"}), 403
            return view_func(*args, **kwargs)

        return wrapped

    return decorator
