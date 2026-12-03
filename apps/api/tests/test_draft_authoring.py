import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "src")))

from serializers.productSerializers import ProductInputError, ProductSerializer
from utils import seller as seller_utils


class DraftAuthoringTests(unittest.TestCase):
    def test_who_can_author_drafts(self):
        with patch.object(seller_utils, "applicant_can_author_drafts", return_value=True):
            self.assertTrue(seller_utils.can_author_drafts(SimpleNamespace(user_type="customer")))
        with patch.object(seller_utils, "applicant_can_author_drafts", return_value=False):
            self.assertFalse(seller_utils.can_author_drafts(SimpleNamespace(user_type="customer")))
        with patch.object(seller_utils, "seller_is_suspended", return_value=False):
            self.assertTrue(seller_utils.can_author_drafts(SimpleNamespace(user_type="seller")))
        with patch.object(seller_utils, "seller_is_suspended", return_value=True):
            self.assertFalse(seller_utils.can_author_drafts(SimpleNamespace(user_type="seller")))
        self.assertTrue(seller_utils.can_author_drafts(SimpleNamespace(user_type="admin")))
        self.assertFalse(seller_utils.can_author_drafts(SimpleNamespace(user_type="guest")))

    def test_review_statuses_exclude_draft_and_decided_applications(self):
        self.assertIn("kyc_pending", seller_utils.APPLICANT_DRAFT_STATUSES)
        self.assertIn("needs_information", seller_utils.APPLICANT_DRAFT_STATUSES)
        for status in ("draft", "approved", "rejected", "withdrawn", "kyc_failed"):
            self.assertNotIn(status, seller_utils.APPLICANT_DRAFT_STATUSES)

    def _prepare(self, payload, publish_error=None, draft_author=True):
        owner = SimpleNamespace(id=7, uuid="user::applicant", user_type="customer", is_active=True)
        user_model = MagicMock()
        user_model.query.filter_by.return_value.first.return_value = owner
        serializer = ProductSerializer()
        with patch.object(ProductSerializer, "validate_owner", side_effect=publish_error or ProductInputError("Only seller or admin users can own products")), \
                patch("serializers.productSerializers.User", user_model), \
                patch("serializers.productSerializers.can_author_drafts", return_value=draft_author):
            return serializer.prepare_create_data(dict(payload))

    def test_owner_who_cannot_publish_gets_a_private_inactive_draft(self):
        data = self._prepare({"owner_uuid": "user::applicant", "title": "Toolkit", "price": "499", "is_public": True, "is_active": True})
        self.assertFalse(data["is_public"])
        self.assertFalse(data["is_active"])
        self.assertEqual(data["owner_id"], 7)

    def test_owner_who_cannot_author_drafts_gets_the_original_error(self):
        with self.assertRaisesRegex(ProductInputError, "Only seller or admin"):
            self._prepare({"owner_uuid": "user::applicant", "title": "Toolkit", "price": "499"}, draft_author=False)

    def test_publish_rechecks_the_owner(self):
        product = SimpleNamespace(owner=SimpleNamespace(uuid="user::applicant"))
        serializer = ProductSerializer()
        with patch.object(ProductSerializer, "_get_owned_product", return_value=product), \
                patch.object(ProductSerializer, "validate_owner", side_effect=ProductInputError("Seller KYC and fund account validation are required before publishing products")):
            with self.assertRaisesRegex(ProductInputError, "KYC"):
                ProductSerializer.publish.__wrapped__(serializer, "product::1")


if __name__ == "__main__":
    unittest.main()
