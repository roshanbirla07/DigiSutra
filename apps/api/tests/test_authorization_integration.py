import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from flask import Flask

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "src")))

from utils.auth import AuthError
from v1.routers.routes import v1


class AuthorizationIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.register_blueprint(v1)
        self.client = self.app.test_client()

    def test_protected_collection_requires_authentication(self):
        response = self.client.get("/v1/users/")

        self.assertEqual(response.status_code, 401)

    def test_all_protected_route_groups_require_authentication(self):
        protected_routes = [
            ("GET", "/v1/users/"),
            ("POST", "/v1/products/"),
            ("POST", "/v1/assets/upload-target/"),
            ("POST", "/v1/assets/asset::1/deliver/"),
            ("POST", "/v1/assets/asset::1/downloads/"),
            ("GET", "/v1/ledger/orders/"),
            ("GET", "/v1/ledger/purchases/"),
            ("GET", "/v1/ledger/orders/order::1/"),
            ("POST", "/v1/payments/orders/"),
            ("POST", "/v1/payments/confirm/"),
            ("GET", "/v1/payouts/"),
            ("POST", "/v1/payouts/"),
            ("POST", "/v1/payouts/batch/"),
            ("POST", "/v1/payouts/payout::1/retry/"),
            ("GET", "/v1/payouts/reconciliation-summary/"),
            ("GET", "/v1/dashboard/summary/"),
            ("GET", "/v1/ops/reconciliation-summary/"),
            ("GET", "/v1/support/tickets/"),
            ("POST", "/v1/support/tickets/"),
            ("POST", "/v1/support/tickets/ticket::1/resolve/"),
            ("POST", "/v1/moderation/products/product::1/flags/"),
            ("POST", "/v1/moderation/product-flags/flag::1/resolve/"),
            ("POST", "/v1/moderation/users/user::1/suspend/"),
            ("POST", "/v1/moderation/users/user::1/activate/"),
            ("GET", "/v1/seller-applications/"),
            ("POST", "/v1/seller-applications/submit/"),
            ("PATCH", "/v1/seller-applications/"),
            ("POST", "/v1/seller-applications/application::1/withdraw/"),
            ("GET", "/v1/admin/seller-applications/"),
            ("GET", "/v1/admin/seller-applications/application::1/"),
            ("POST", "/v1/admin/seller-applications/application::1/request-information/"),
            ("POST", "/v1/admin/seller-applications/application::1/reject/"),
            ("POST", "/v1/admin/seller-applications/application::1/approve/"),
            ("GET", "/v1/products/mine/"),
            ("GET", "/v1/payouts/summary/"),
            ("GET", "/v1/ledger/orders/order::1/invoice/"),
            ("POST", "/v1/moderation/sellers/user::1/suspend/"),
            ("POST", "/v1/moderation/sellers/user::1/activate/"),
            ("POST", "/v1/moderation/sellers/user::1/payout-readiness/"),
            ("POST", "/v1/users/session/refresh/"),
        ]

        for method, path in protected_routes:
            response = self.client.open(path, method=method)
            self.assertEqual(response.status_code, 401, f"{method} {path}")

    def test_session_refresh_reissues_token_with_current_role(self):
        approved_seller = SimpleNamespace(
            uuid="user::1", username="maker", email="maker@example.com", first_name="Priya",
            last_name="S", phone_number=None, user_type="seller", is_active=True,
            created_on=None, modified_on=None,
        )
        with patch("utils.auth.verify_access_token", return_value=(approved_seller, {"role": "customer"})), \
                patch("controllers.user.create_access_token", return_value="fresh-token") as issue:
            response = self.client.post(
                "/v1/users/session/refresh/",
                json={"user_type": "admin"},
                headers={"Authorization": "Bearer stale-customer-token"},
            )

        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(body["token"], "fresh-token")
        self.assertEqual(body["user_type"], "seller")
        issue.assert_called_once_with(approved_seller)

    def test_protected_collection_rejects_non_admin(self):
        customer = SimpleNamespace(user_type="customer")

        with patch("utils.auth.verify_access_token", return_value=(customer, {})):
            response = self.client.get(
                "/v1/users/",
                headers={"Authorization": "Bearer customer-token"},
            )

        self.assertEqual(response.status_code, 403)

    def test_admin_application_endpoints_reject_customer(self):
        customer = SimpleNamespace(user_type="customer")

        with patch("utils.auth.verify_access_token", return_value=(customer, {})):
            response = self.client.get(
                "/v1/admin/seller-applications/",
                headers={"Authorization": "Bearer customer-token"},
            )

        self.assertEqual(response.status_code, 403)

    def test_buyer_cannot_process_own_refund(self):
        buyer = SimpleNamespace(id=7, user_type="customer")
        order = SimpleNamespace(buyer_id=7, seller_id=8)
        with patch("utils.auth.verify_access_token", return_value=(buyer, {})), \
                patch("controllers.ledger.LedgerSerializer") as serializer:
            serializer.return_value.get_by_uuid.return_value = order
            response = self.client.post(
                "/v1/ledger/orders/order::1/",
                json={"status": "processed", "amount": "100.00"},
                headers={"Authorization": "Bearer buyer-token"},
            )
            self.assertEqual(response.status_code, 403)
            serializer.return_value.create_refund.assert_not_called()

    def test_admin_application_collection_uses_summary_and_no_store(self):
        admin = SimpleNamespace(user_type="admin")
        with patch("utils.auth.verify_access_token", return_value=(admin, {})), \
                patch("controllers.seller.SellerApplicationSerializer") as serializer:
            serializer.list_applications.return_value = [object()]
            serializer.serialize_application_summary.return_value = {"uuid": "application::1"}
            response = self.client.get(
                "/v1/admin/seller-applications/",
                headers={"Authorization": "Bearer admin-token"},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), [{"uuid": "application::1"}])
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        serializer.serialize_application.assert_not_called()

    def test_public_signup_cannot_assign_privileged_role(self):
        created_user = SimpleNamespace(uuid="user::customer")
        serializer = MagicMock()
        serializer.create.return_value = created_user

        with patch("controllers.user.UserSerializer", return_value=serializer) as serializer_factory:
            response = self.client.post(
                "/v1/users/",
                json={
                    "firstname": "New",
                    "lastname": "Seller",
                    "email": "new@example.com",
                    "password": "password",
                    "user_type": "admin",
                },
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(serializer_factory.call_args.args[0]["user_type"], "customer")

    def test_seller_cannot_create_product_for_another_owner(self):
        seller = SimpleNamespace(id=1, uuid="user::seller-a", user_type="seller")
        serializer = MagicMock()
        serializer.create.return_value = object()
        with patch("utils.auth.verify_access_token", return_value=(seller, {})), \
                patch("controllers.product.require_operational_seller"), \
                patch("controllers.product.ProductSerializer", return_value=serializer) as factory, \
                patch("controllers.product.serialize_product", return_value={"uuid": "product::1"}):
            response = self.client.post(
                "/v1/products/",
                json={"owner_uuid": "user::seller-b", "title": "Example", "price": "100"},
                headers={"Authorization": "Bearer seller-token"},
            )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(factory.call_args.args[0]["owner_uuid"], seller.uuid)
        self.assertNotEqual(factory.call_args.args[0]["owner_uuid"], "user::seller-b")

    def test_customer_without_seller_application_cannot_build_products(self):
        customer = SimpleNamespace(id=7, uuid="user::buyer", user_type="customer")
        routes = [
            ("POST", "/v1/products/"),
            ("GET", "/v1/products/mine/"),
            ("POST", "/v1/assets/upload-target/"),
            ("POST", "/v1/products/product::1/preview-upload-target/"),
        ]
        with patch("utils.auth.verify_access_token", return_value=(customer, {})), \
                patch("utils.seller.applicant_can_author_drafts", return_value=False):
            for method, path in routes:
                with self.subTest(path=path):
                    response = self.client.open(path, method=method, json={}, headers={"Authorization": "Bearer customer-token"})
                    self.assertEqual(response.status_code, 403)

    def test_applicant_in_review_can_create_a_draft_for_themselves(self):
        applicant = SimpleNamespace(id=7, uuid="user::applicant", user_type="customer")
        serializer = MagicMock()
        serializer.create.return_value = object()
        with patch("utils.auth.verify_access_token", return_value=(applicant, {})), \
                patch("utils.seller.applicant_can_author_drafts", return_value=True), \
                patch("controllers.product.ProductSerializer", return_value=serializer) as factory, \
                patch("controllers.product.serialize_product", return_value={"uuid": "product::1"}):
            response = self.client.post(
                "/v1/products/",
                json={"owner_uuid": "user::someone-else", "title": "Example", "price": "100"},
                headers={"Authorization": "Bearer applicant-token"},
            )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(factory.call_args.args[0]["owner_uuid"], applicant.uuid)

    def test_applicant_in_review_still_cannot_publish(self):
        applicant = SimpleNamespace(id=7, uuid="user::applicant", user_type="customer")
        with patch("utils.auth.verify_access_token", return_value=(applicant, {})), \
                patch("utils.seller.applicant_can_author_drafts", return_value=True):
            response = self.client.post("/v1/products/product::1/publish/", headers={"Authorization": "Bearer applicant-token"})
        self.assertEqual(response.status_code, 403)

    def test_download_log_passes_verified_claims_to_serializer(self):
        buyer = SimpleNamespace(uuid="user::buyer", user_type="customer")
        claims = {
            "jti": "delivery::1",
            "sub": buyer.uuid,
            "asset_uuid": "asset::1",
            "order_uuid": "order::1",
            "download_url": "https://cdn.example.com/asset.pdf",
            "iat": 1,
            "exp": 9999999999,
        }
        download = object()

        serializer = MagicMock()
        serializer.log_download.return_value = download
        serializer.serialize_download.return_value = {"uuid": "download::1"}

        with patch("utils.auth.verify_access_token", return_value=(buyer, {})), \
                patch("controllers.asset.verify_delivery_token", return_value=claims), \
                patch("controllers.asset.AssetSerializer", return_value=serializer):
            response = self.client.post(
                "/v1/assets/asset::1/downloads/",
                json={
                    "order_uuid": "attacker-supplied-order",
                    "download_url": "https://attacker.example/file",
                },
                headers={
                    "Authorization": "Bearer buyer-token",
                    "X-Asset-Delivery-Token": "delivery-token",
                },
            )

        self.assertEqual(response.status_code, 201)
        logged_payload = serializer.log_download.call_args.args[1]
        self.assertEqual(logged_payload["_delivery_claims"], claims)

    def test_invalid_delivery_token_returns_401(self):
        buyer = SimpleNamespace(uuid="user::buyer", user_type="customer")

        with patch("utils.auth.verify_access_token", return_value=(buyer, {})), \
                patch("controllers.asset.verify_delivery_token", side_effect=AuthError("invalid token")):
            response = self.client.post(
                "/v1/assets/asset::1/downloads/",
                json={},
                headers={
                    "Authorization": "Bearer buyer-token",
                    "X-Asset-Delivery-Token": "invalid-token",
                },
            )

        self.assertEqual(response.status_code, 401)

if __name__ == "__main__":
    unittest.main()
