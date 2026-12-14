"""Local example endpoints sharing the reviewed User contract."""
from django.conf import settings
from django.core.asgi import get_asgi_application
from django.http import JsonResponse
from django.urls import path
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from flask import Flask
from asgiref.wsgi import WsgiToAsgi
from jsonschema import ValidationError

from fae_contracts import validate


def user_response(user_id):
    if user_id == "missing":
        return {"code": "USER_NOT_FOUND"}, 404
    raw = {"id": user_id, "user_name": "小華", "email_address": f"{user_id}@example.com"}
    if user_id == "renamed":
        raw["email"] = raw.pop("email_address")
    if user_id == "wrong":
        raw["id"] = 42
    if user_id == "extra":
        raw["locale"] = "zh-TW"
    try:
        return validate("user", raw), 200
    except ValidationError:
        return {"code": "INVALID_USER_RAW"}, 500


app = FastAPI()


@app.get("/fastapi/users/{user_id}")
def fastapi_user(user_id: str):
    data, status = user_response(user_id)
    return JSONResponse(data, status_code=status)


flask_app = Flask(__name__)


@flask_app.get("/users/<user_id>")
def flask_user(user_id):
    return user_response(user_id)


def django_user(request, user_id):
    data, status = user_response(user_id)
    return JsonResponse(data, status=status)


settings.configure(ROOT_URLCONF=__name__, ALLOWED_HOSTS=["127.0.0.1", "localhost"],
                   SECRET_KEY="local-example-only", MIDDLEWARE=[])
urlpatterns = [path("users/<str:user_id>", django_user)]
app.mount("/django", get_asgi_application())
app.mount("/flask", WsgiToAsgi(flask_app))
