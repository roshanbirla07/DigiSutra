import json
import logging

from flask import g, Response, request
from flask.views import View
from werkzeug.exceptions import HTTPException

from serializers.assetSerializers import AssetSerializer
from utils.auth import require_auth, verify_delivery_token
from utils.seller import require_draft_author
from utils.user import schema_validation
from utils.seller import require_operational_seller


class AssetUploadTarget(View):
    methods = ["POST"]

    @require_auth(roles=["seller", "admin", "customer"], methods=["POST"])
    @require_draft_author(methods=["POST"])
    @schema_validation("ProductAssetCreate", methods=["POST"])
    def dispatch_request(self, *args, **kwargs):
        payload = request.get_json(silent=True) or {}
        if getattr(g, "user", None) and str(g.user.user_type).lower() == "seller":
            require_operational_seller(g.user)
        serializer = AssetSerializer(payload)
        try:
            asset, presigned = serializer.create_upload_target(payload)
        except Exception as e:
            logging.error("event=%s error_type=%s", 'Asset upload target error', type(e).__name__)
            return Response(
                response=json.dumps({"error": "Request could not be completed"}),
                status=400,
                mimetype="application/json",
            )

        response_data = serializer.serialize_asset(asset)
        response_data["presigned_upload"] = presigned
        return Response(
            response=json.dumps(response_data),
            status=201,
            mimetype="application/json",
        )


class AssetDownloadLog(View):
    methods = ["POST"]

    @require_auth(methods=["POST"])
    def dispatch_request(self, asset_uuid, *args, **kwargs):
        payload = request.get_json(silent=True) or {}
        delivery_token = request.headers.get("X-Asset-Delivery-Token")
        serializer = AssetSerializer(payload)
        try:
            delivery_claims = verify_delivery_token(delivery_token)
            if delivery_claims.get("sub") != g.user.uuid:
                raise ValueError("Delivery token user mismatch")
            if delivery_claims.get("asset_uuid") != asset_uuid:
                raise ValueError("Delivery token asset mismatch")
            payload = dict(payload)
            payload["_delivery_claims"] = delivery_claims
            download = serializer.log_download(asset_uuid, payload)
        except Exception as e:
            logging.error("event=%s error_type=%s", 'Asset download log error', type(e).__name__)
            return Response(
                response=json.dumps({"error": "Request could not be completed"}),
                status=e.code if isinstance(e, HTTPException) else 400,
                mimetype="application/json",
            )

        return Response(
            response=json.dumps(serializer.serialize_download(download)),
            status=201,
            mimetype="application/json",
        )


class AssetDownloadAuthorize(View):
    methods = ["POST"]

    @require_auth(methods=["POST"])
    def dispatch_request(self, asset_uuid, *args, **kwargs):
        payload = request.get_json(silent=True) or {}
        serializer = AssetSerializer(payload)
        try:
            delivery = serializer.authorize_download(asset_uuid, payload)
        except Exception as e:
            logging.error("event=%s error_type=%s", 'Asset download authorize error', type(e).__name__)
            return Response(
                response=json.dumps({"error": "Request could not be completed"}),
                status=400,
                mimetype="application/json",
            )

        return Response(
            response=json.dumps(delivery),
            status=200,
            mimetype="application/json",
        )


class AssetUploadComplete(View):
    methods = ["POST"]

    @require_auth(roles=["seller", "admin", "customer"], methods=["POST"])
    @require_draft_author(methods=["POST"])
    @schema_validation("ProductAssetComplete", methods=["POST"])
    def dispatch_request(self, asset_uuid, *args, **kwargs):
        payload = request.get_json(silent=True) or {}
        serializer = AssetSerializer(payload)
        try:
            asset = serializer.complete_upload(asset_uuid, payload)
        except Exception as e:
            logging.error("event=%s error_type=%s", 'Asset upload completion error', type(e).__name__)
            return Response(response=json.dumps({"error": f"Error completing upload {str(e)}"}), status=400, mimetype="application/json")
        return Response(response=json.dumps(serializer.serialize_asset(asset)), status=200, mimetype="application/json")
