"""Local HTTP fixtures for the reviewed User and Order contracts."""
from django.conf import settings
from django.core.asgi import get_asgi_application
from django.http import JsonResponse
from django.urls import path
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from flask import Flask
from asgiref.wsgi import WsgiToAsgi
from jsonschema import ValidationError

from fae_contracts import diagnostic, validate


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
    except ValidationError as error:
        return {"code": "INVALID_USER_RAW", "diagnostic": diagnostic(error)}, 500


def order_response(order_id):
    if order_id == "missing":
        return {"code": "ORDER_NOT_FOUND"}, 404
    cents = "125" if order_id == "wrong" else 125
    raw = {"id": order_id, "items": [{"sku": "茶", "cents": cents}, {"sku": "B", "cents": 50}]}
    try:
        return validate("order", raw), 200
    except ValidationError as error:
        return {"code": "INVALID_ORDER_RAW", "diagnostic": diagnostic(error)}, 500


app = FastAPI()


@app.get("/fastapi/orders/{order_id}")
def fastapi_order(order_id: str):
    data, status = order_response(order_id)
    return JSONResponse(data, status_code=status)


@app.get("/fastapi/users/{user_id}")
def fastapi_user(user_id: str):
    data, status = user_response(user_id)
    return JSONResponse(data, status_code=status)


flask_app = Flask(__name__)
flask_app.add_url_rule("/orders/<order_id>", view_func=order_response)


@flask_app.get("/users/<user_id>")
def flask_user(user_id):
    return user_response(user_id)


def django_user(request, user_id):
    data, status = user_response(user_id)
    return JsonResponse(data, status=status)


settings.configure(ROOT_URLCONF=__name__, ALLOWED_HOSTS=["127.0.0.1", "localhost"],
                   SECRET_KEY="local-example-only", MIDDLEWARE=[])
def django_order(request, order_id):
    data, status = order_response(order_id)
    return JsonResponse(data, status=status)


urlpatterns = [path("users/<str:user_id>", django_user), path("orders/<str:order_id>", django_order)]
app.mount("/django", get_asgi_application())
app.mount("/flask", WsgiToAsgi(flask_app))
