import json
import logging

from flask import g, Response, request
from flask.views import View
from utils.auth import require_auth

from models.product import Product
from serializers.productSerializers import ProductSerializer
from utils.user import schema_validation
from utils.seller import require_draft_author, require_operational_seller


def serialize_product(product):
    preview_uri = ProductSerializer().preview_url(product)
    return {
        "uuid": product.uuid,
        "title": product.title,
        "description": product.description,
        "price": str(product.price),
        "currency": product.currency,
        "category": product.category,
        "image_uri": preview_uri,
        "image_alt": product.image_alt,
        "image_provider": product.image_provider,
        "image_key": product.image_key,
        "image_mime_type": product.image_mime_type,
        "image_size_bytes": product.image_size_bytes,
        "image_width": product.image_width,
        "image_height": product.image_height,
        "image_sort_order": product.image_sort_order,
        "image_is_primary": product.image_is_primary,
        "is_active": product.is_active,
        "is_public": product.is_public,
        "owner_uuid": product.owner.uuid if product.owner else None,
        "owner_username": product.owner.username if product.owner else None,
        "created_on": product.created_on.isoformat() if product.created_on else None,
        "modified_on": product.modified_on.isoformat() if product.modified_on else None,
    }


class ProductCollection(View):
    methods = ["GET", "POST"]

    @require_auth(roles=["seller", "admin", "customer"], methods=["POST"])
    @require_draft_author(methods=["POST"])
    @schema_validation("ProductCreate", methods=["POST"])
    def dispatch_request(self, *args, **kwargs):
        if request.method == "POST":
            payload = request.get_json(silent=True) or {}
            user = getattr(g, "user", None)
            if user and str(user.user_type).lower() == "seller":
                require_operational_seller(user)
            # Ownership comes from the authenticated principal, never from request data.
            payload["owner_uuid"] = user.uuid
            serializer = ProductSerializer(payload)
            try:
                product = serializer.create()
            except Exception as e:
                logging.error("event=%s error_type=%s", 'Product create error', type(e).__name__)
                return Response(
                    response=json.dumps({"error": f"Error creating product {str(e)}"}),
                    status=400,
                    mimetype="application/json",
                )

            return Response(
                response=json.dumps(serialize_product(product)),
                status=201,
                mimetype="application/json",
            )

        serializer = ProductSerializer()
        products = serializer.list_public()
        return Response(
            response=json.dumps([serialize_product(product) for product in products]),
            status=200,
            mimetype="application/json",
        )


class OwnedProductCollection(View):
    methods = ["GET"]

    @require_auth(roles=["seller", "admin", "customer"], methods=["GET"])
    @require_draft_author(methods=["GET"])
    def dispatch_request(self, *args, **kwargs):
        serializer = ProductSerializer()
        user = getattr(g, "user", None)
        if user and str(user.user_type).lower() == "seller":
            require_operational_seller(user)
        products = Product.query.filter_by(owner_id=user.id).order_by(Product.created_on.desc()).all()
        return Response(response=json.dumps([serialize_product(product) for product in products]), status=200, mimetype="application/json")


class ProductDetail(View):
    methods = ["GET", "DELETE"]

    @require_auth(roles=["seller", "admin"], methods=["DELETE"])
    def dispatch_request(self, product_uuid, *args, **kwargs):
        serializer = ProductSerializer()
        try:
            product = serializer.get_by_uuid(product_uuid)
        except Exception as e:
            return Response(
                response=json.dumps({"error": str(e)}),
                status=404,
                mimetype="application/json",
            )

        if not product.is_active or not product.is_public:
            return Response(
                response=json.dumps({"error": "Product not found"}),
                status=404,
                mimetype="application/json",
            )

        if request.method == "DELETE":
            user = getattr(g, "user", None)
            if str(user.user_type).lower() != "admin" and product.owner_id != user.id:
                return Response(
                    response=json.dumps({"error": "You do not own this product"}),
                    status=403,
                    mimetype="application/json",
                )
            try:
                serializer.delete(product_uuid)
            except Exception as e:
                return Response(
                    response=json.dumps({"error": str(e)}),
                    status=400,
                    mimetype="application/json",
                )
            return Response(
                response=json.dumps({"deleted": True, "uuid": product_uuid}),
                status=200,
                mimetype="application/json",
            )

        return Response(
            response=json.dumps(serialize_product(product)),
            status=200,
            mimetype="application/json",
        )


class ProductPreviewUploadTarget(View):
    methods = ["POST"]

    @require_auth(roles=["seller", "admin", "customer"], methods=["POST"])
    @require_draft_author(methods=["POST"])
    @schema_validation("ProductPreviewUpload", methods=["POST"])
    def dispatch_request(self, product_uuid, *args, **kwargs):
        serializer = ProductSerializer()
        try:
            product, presigned = serializer.create_preview_upload_target(
                product_uuid, request.get_json(silent=True) or {}
            )
        except Exception as exc:
            logging.error("event=%s error_type=%s", 'Product preview target error', type(exc).__name__)
            return Response(
                response=json.dumps({"error": str(exc)}),
                status=400,
                mimetype="application/json",
            )
        return Response(
            response=json.dumps({"product": serialize_product(product), "presigned_upload": presigned}),
            status=201,
            mimetype="application/json",
        )


class ProductPreviewUploadComplete(View):
    methods = ["POST"]

    @require_auth(roles=["seller", "admin", "customer"], methods=["POST"])
    @require_draft_author(methods=["POST"])
    @schema_validation("ProductPreviewComplete", methods=["POST"])
    def dispatch_request(self, product_uuid, *args, **kwargs):
        serializer = ProductSerializer()
        try:
            product = serializer.complete_preview_upload(
                product_uuid, request.get_json(silent=True) or {}
            )
        except Exception as exc:
            logging.error("event=%s error_type=%s", 'Product preview completion error', type(exc).__name__)
            return Response(
                response=json.dumps({"error": str(exc)}),
                status=400,
                mimetype="application/json",
            )
        return Response(
            response=json.dumps(serialize_product(product)),
            status=200,
            mimetype="application/json",
        )


class ProductPublish(View):
    methods = ["POST"]

    @require_auth(roles=["seller", "admin"], methods=["POST"])
    def dispatch_request(self, product_uuid, *args, **kwargs):
        try:
            product = ProductSerializer().publish(product_uuid)
            return Response(response=json.dumps(serialize_product(product)), status=200, mimetype="application/json")
        except Exception as exc:
            logging.error("event=product_publish_failed error_type=%s", type(exc).__name__)
            return Response(response=json.dumps({"error": str(exc)}), status=400, mimetype="application/json")
