"""HTTP helpers shared by the API Lambdas (API Gateway HTTP API, payload v2)."""

import json
import logging
from decimal import Decimal
from typing import Any, Callable

logger = logging.getLogger()
logger.setLevel(logging.INFO)


class ApiError(Exception):
    """An error with a status code and a message that is safe to show users."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def _default(value: Any) -> Any:
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, set):
        return sorted(value)
    raise TypeError(f"Not JSON serializable: {type(value).__name__}")


def response(status: int, body: Any) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, default=_default),
    }


def error_response(status: int, message: str) -> dict:
    return response(status, {"error": message})


def user_id(event: dict) -> str:
    """The Cognito user id (sub) from the verified JWT. Never from the body."""
    claims = (
        event.get("requestContext", {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    )
    sub = claims.get("sub")
    if not isinstance(sub, str) or not sub:
        raise ApiError(401, "Sign in to continue.")
    return sub


def claims(event: dict) -> dict:
    return (
        event.get("requestContext", {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    )


def json_body(event: dict) -> dict:
    raw = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        import base64

        raw = base64.b64decode(raw).decode("utf-8")
    try:
        body = json.loads(raw)
    except (ValueError, TypeError):
        raise ApiError(400, "The request body must be valid JSON.")
    if not isinstance(body, dict):
        raise ApiError(400, "The request body must be a JSON object.")
    return body


def path_param(event: dict, name: str) -> str:
    value = (event.get("pathParameters") or {}).get(name)
    if not isinstance(value, str) or not value.strip() or len(value) > 200:
        raise ApiError(400, f"Missing or invalid {name}.")
    return value.strip()


def query(event: dict) -> dict:
    return event.get("queryStringParameters") or {}


def int_param(
    params: dict, name: str, default: int | None, minimum: int, maximum: int
) -> int | None:
    raw = params.get(name)
    if raw is None or raw == "":
        return default
    try:
        value = int(raw)
    except (ValueError, TypeError):
        raise ApiError(400, f"{name} must be a whole number.")
    if value < minimum or value > maximum:
        raise ApiError(400, f"{name} must be between {minimum} and {maximum}.")
    return value


def require_int(body: dict, name: str, minimum: int, maximum: int) -> int:
    value = body.get(name)
    if type(value) is not int or value < minimum or value > maximum:
        raise ApiError(400, f"{name} must be a whole number from {minimum} to {maximum}.")
    return value


def require_text(body: dict, name: str, max_length: int) -> str:
    value = body.get(name)
    if not isinstance(value, str) or not value.strip():
        raise ApiError(400, f"{name} is required.")
    value = value.strip()
    if len(value) > max_length:
        raise ApiError(400, f"{name} must be {max_length} characters or fewer.")
    return value


def handler(fn: Callable[[dict], dict]) -> Callable[[dict, Any], dict]:
    """Wrap a handler: ApiError becomes a clean response, anything else a 500."""

    def wrapped(event: dict, context: Any) -> dict:
        try:
            return fn(event)
        except ApiError as err:
            return error_response(err.status, err.message)
        except Exception:
            logger.exception("Unhandled error for %s", event.get("routeKey"))
            return error_response(500, "Something went wrong on our side. Try again.")

    return wrapped
