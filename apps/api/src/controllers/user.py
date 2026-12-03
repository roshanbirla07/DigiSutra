import logging
import json
from flask import g, request, Response
from flask.views import View
from serializers.userSerializers import UserSerializer
from utils.auth import create_access_token, require_auth
from utils.constants import USER_TYPE
from utils.user import schema_validation

class SignUp(View):
    methods = ['POST']

    @schema_validation('UserCreate')
    def dispatch_request(self, *args, **kwargs):
        data = request.get_json()
        data["user_type"] = USER_TYPE.CUSTOMER.value
        serializer = UserSerializer(data)

        try:
            user = serializer.create()
        except Exception as e:
            logging.error("event=%s error_type=%s", 'User Signup Error creating user on service', type(e).__name__)

            return Response(
                response=json.dumps({"error": "Request could not be completed"}),
                status=400,
                mimetype="application/json"
            )

        return Response(
            response=json.dumps({'uuid': user.uuid}),
            status=201,
            mimetype='application/json'
        )


class Login(View):
    methods = ['POST']

    @schema_validation('UserLogin')
    def dispatch_request(self, *args, **kwargs):
        data = request.get_json()
        serializer = UserSerializer(data)

        try:
            user, token = serializer.login_with_token()
        except Exception as e:
            logging.error("event=%s error_type=%s", 'User Login Error on service', type(e).__name__)
            return Response(
                response=json.dumps({"error": "Request could not be completed"}),
                status=400,
                mimetype="application/json"
            )

        return Response(
            response=json.dumps(session_payload(user, token)),
            status=200,
            mimetype='application/json'
        )


def serialize_user(user):
    return {
        'uuid': user.uuid,
        'username': user.username,
        'email': user.email,
        'first_name': user.first_name,
        'last_name': user.last_name,
        'phone_number': user.phone_number,
        'user_type': user.user_type,
        'is_active': user.is_active,
        'created_on': user.created_on.isoformat() if user.created_on else None,
        'modified_on': user.modified_on.isoformat() if user.modified_on else None,
    }


def session_payload(user, token):
    """The session the web client stores after login or a session refresh."""
    return {**serialize_user(user), 'token': token}


class SessionRefresh(View):
    """Re-issue the caller's access token from their current account record.

    Lets the web client pick up a role change (for example an approved seller
    application) without signing out and back in. The role comes from the
    database through require_auth, never from the request body.
    """
    methods = ['POST']

    @require_auth()
    def dispatch_request(self, *args, **kwargs):
        user = g.user
        return Response(
            response=json.dumps(session_payload(user, create_access_token(user))),
            status=200,
            mimetype='application/json'
        )


class UserList(View):
    methods = ['GET']

    @require_auth(roles=["admin"], methods=["GET"])
    def dispatch_request(self, *args, **kwargs):
        serializer = UserSerializer()
        users = serializer.list_users()

        return Response(
            response=json.dumps([serialize_user(user) for user in users]),
            status=200,
            mimetype='application/json'
        )
