"""Local dev stack: the real Lambda handlers behind a tiny HTTP router.

    backend/.venv/bin/python backend/local/server.py        # http://localhost:4000

What it does:
  * Starts moto in process, creates the five tables and the SNS topic, and
    loads seed/hiking_gear_products.csv (brands come from its Brand column,
    logos from seed/logos/).
  * Routes the same paths as the HTTP API to the same lambda_function.py files,
    with the same JWT rule: user routes need "Authorization: Bearer <id token>".
  * Runs checkout through statemachine/order-workflow.asl.json in process
    (local/workflow_runner.py) instead of StartSyncExecution.
  * Stands in for Cognito's SignUp and InitiateAuth (USER_PASSWORD_AUTH and
    REFRESH_TOKEN_AUTH) at /cognito, auto-confirming like the pre-sign-up
    trigger. Tokens are HS256 and only valid against this server.
  * Serves seed logos and images at /assets/.

Everything is in memory and resets on restart. For development only.
"""

import hashlib
import importlib.util
import json
import logging
import mimetypes
import os
import re
import secrets
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, unquote, urlsplit

import boto3
import jwt
from moto import mock_aws
from moto.core.botocore_stubber import BotocoreStubber

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND / "shared" / "python"))
sys.path.insert(0, str(BACKEND / "local"))
sys.path.insert(0, str(BACKEND / "seed"))

import load_seed  # noqa: E402
import workflow_runner  # noqa: E402

PORT = int(os.environ.get("LOCAL_API_PORT", "4000"))
ORIGIN = os.environ.get("LOCAL_FRONTEND_ORIGIN", "http://localhost:3000")
CLIENT_ID = "local-client"
ISSUER = f"http://localhost:{PORT}/cognito"
TOKEN_SECONDS = 3600
SECRET = secrets.token_bytes(32)
ASSETS = BACKEND / "seed"

ROUTES: list[tuple[str, str, str, bool]] = [
    # method, path pattern, lambda folder, needs auth
    ("GET", r"/brands", "list-brands", False),
    ("GET", r"/brands/(?P<slug>[^/]+)", "get-brand", False),
    ("GET", r"/products", "list-products", False),
    ("GET", r"/products/(?P<productId>[^/]+)", "get-product", False),
    ("GET", r"/products/(?P<productId>[^/]+)/reviews", "list-reviews", False),
    ("POST", r"/products/(?P<productId>[^/]+)/reviews", "submit-review", True),
    ("GET", r"/cart", "cart-get", True),
    ("POST", r"/cart/items", "cart-add", True),
    ("PATCH", r"/cart/items/(?P<productId>[^/]+)", "cart-update", True),
    ("DELETE", r"/cart/items/(?P<productId>[^/]+)", "cart-remove", True),
    ("GET", r"/orders", "list-my-orders", True),
    ("POST", r"/checkout", "checkout", True),
]

TABLES = {
    "INVENTORY_TABLE": "local-inventory",
    "ORDERS_TABLE": "local-orders",
    "BRANDS_TABLE": "local-brands",
    "CARTS_TABLE": "local-carts",
    "REVIEWS_TABLE": "local-reviews",
}

# moto's in-memory backends are not thread-safe, and this server handles
# requests (and checkout's parallel workflow runs) on several threads. Serialize
# every mocked AWS call; DynamoDB itself handles this concurrency for real.
_moto_lock = threading.Lock()
_process_request = BotocoreStubber.process_request


def _locked_process_request(self: BotocoreStubber, request: Any) -> Any:
    with _moto_lock:
        return _process_request(self, request)


BotocoreStubber.process_request = _locked_process_request  # type: ignore[method-assign]

users: dict[str, dict] = {}
refresh_tokens: dict[str, str] = {}
users_lock = threading.Lock()


# ------------------------------------------------------------------ setup

def _load_module(folder: str) -> Any:
    path = BACKEND / folder / "lambda_function.py"
    spec = importlib.util.spec_from_file_location(f"local_{folder.replace('-', '_')}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _create_tables() -> None:
    sys.path.insert(0, str(BACKEND / "tests"))
    from conftest import create_tables  # same schema as the unit tests

    os.environ.update(TABLES)
    import conftest

    conftest.TABLES.update(TABLES)
    create_tables(boto3.client("dynamodb"))


def build() -> dict[str, Any]:
    os.environ.update({
        "AWS_DEFAULT_REGION": "us-east-1",
        "AWS_ACCESS_KEY_ID": "local",
        "AWS_SECRET_ACCESS_KEY": "local",
        "STATE_MACHINE_ARN": "arn:aws:states:us-east-1:000000000000:stateMachine:local",
        **TABLES,
    })
    _create_tables()
    os.environ["SNS_TOPIC_ARN"] = boto3.client("sns").create_topic(Name="local-orders")["TopicArn"]

    dynamodb = boto3.resource("dynamodb")
    seed_dir = BACKEND / "seed"
    # SEED_PRODUCTS: comma-separated .json/.csv files; default is the CSV catalog.
    # SEED_BRANDS: optional brands JSON file (needed only for JSON product files).
    product_files = (
        [Path(p.strip()) for p in os.environ["SEED_PRODUCTS"].split(",") if p.strip()]
        if os.environ.get("SEED_PRODUCTS")
        else [seed_dir / "hiking_gear_products.csv"]
    )
    brands_file = Path(os.environ["SEED_BRANDS"]) if os.environ.get("SEED_BRANDS") else None
    brands, products = load_seed.read_catalog(
        brands_file, product_files, load_seed.DEFAULT_STOCK, seed_dir / "logos"
    )
    result = load_seed.load(
        brands,
        products,
        base_dir=seed_dir,
        inventory_table=dynamodb.Table(TABLES["INVENTORY_TABLE"]),
        brands_table=dynamodb.Table(TABLES["BRANDS_TABLE"]),
        upload=lambda path, key: f"http://localhost:{PORT}/assets/{path.relative_to(seed_dir).as_posix()}",
        skip_missing_images=True,
    )
    print(f"Seeded {result.brands} brands and {result.products_created} products.")
    if result.images_missing:
        print(f"{result.images_missing} product photos are missing; run seed/fetch_images.py to get them.")

    workflow = {f: _load_module(f).lambda_handler for f in workflow_runner.SUBSTITUTIONS.values()}
    definition = workflow_runner.load_definition()
    modules = {folder: _load_module(folder) for _, _, folder, _ in ROUTES}
    modules["checkout"].run_execution = lambda payload: workflow_runner.run(definition, workflow, payload)
    return modules


# ------------------------------------------------------------------ Cognito stand-in

def _hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)


def _tokens(user: dict, with_refresh: bool) -> dict:
    now = int(time.time())
    base = {"sub": user["sub"], "iss": ISSUER, "iat": now, "exp": now + TOKEN_SECONDS}
    id_token = jwt.encode({**base, "aud": CLIENT_ID, "token_use": "id", "email": user["email"],
                           "name": user["name"]}, SECRET, algorithm="HS256")
    access = jwt.encode({**base, "client_id": CLIENT_ID, "token_use": "access"}, SECRET, algorithm="HS256")
    result = {"IdToken": id_token, "AccessToken": access, "ExpiresIn": TOKEN_SECONDS, "TokenType": "Bearer"}
    if with_refresh:
        refresh = secrets.token_urlsafe(32)
        refresh_tokens[refresh] = user["email"]
        result["RefreshToken"] = refresh
    return result


def _cognito_error(kind: str, message: str) -> tuple[int, dict]:
    return 400, {"__type": kind, "message": message}


def cognito(target: str, body: dict) -> tuple[int, dict]:
    if body.get("ClientId") != CLIENT_ID:
        return _cognito_error("ResourceNotFoundException", "User pool client does not exist.")
    if target.endswith(".SignUp"):
        email = str(body.get("Username", "")).strip().lower()
        password = str(body.get("Password", ""))
        attrs = {a.get("Name"): a.get("Value") for a in body.get("UserAttributes", [])}
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            return _cognito_error("InvalidParameterException", "Invalid email address format.")
        if len(password) < 8 or not re.search(r"[a-z]", password) or not re.search(r"\d", password):
            return _cognito_error(
                "InvalidPasswordException",
                "Password did not conform with policy: Password must have lowercase characters and numbers",
            )
        with users_lock:
            if email in users:
                return _cognito_error("UsernameExistsException", "An account with the given email already exists.")
            salt = secrets.token_bytes(16)
            users[email] = {"sub": str(uuid.uuid4()), "email": email, "name": attrs.get("name") or "",
                            "salt": salt, "hash": _hash(password, salt)}
        return 200, {"UserConfirmed": True, "UserSub": users[email]["sub"]}

    if target.endswith(".InitiateAuth"):
        params = body.get("AuthParameters", {})
        if body.get("AuthFlow") == "USER_PASSWORD_AUTH":
            user = users.get(str(params.get("USERNAME", "")).strip().lower())
            if not user or not secrets.compare_digest(_hash(str(params.get("PASSWORD", "")), user["salt"]),
                                                      user["hash"]):
                return _cognito_error("NotAuthorizedException", "Incorrect username or password.")
            return 200, {"AuthenticationResult": _tokens(user, with_refresh=True)}
        if body.get("AuthFlow") == "REFRESH_TOKEN_AUTH":
            email = refresh_tokens.get(str(params.get("REFRESH_TOKEN", "")))
            if not email:
                return _cognito_error("NotAuthorizedException", "Invalid Refresh Token")
            return 200, {"AuthenticationResult": _tokens(users[email], with_refresh=False)}
        return _cognito_error("InvalidParameterException", "Unsupported AuthFlow.")
    return _cognito_error("UnknownOperationException", "Unsupported operation.")


def verify(header: str | None) -> dict | None:
    if not header or not header.startswith("Bearer "):
        return None
    try:
        claims = jwt.decode(header[7:], SECRET, algorithms=["HS256"], audience=CLIENT_ID, issuer=ISSUER)
    except jwt.PyJWTError:
        return None
    return {k: str(v) for k, v in claims.items()}


# ------------------------------------------------------------------ HTTP

class Handler(BaseHTTPRequestHandler):
    modules: dict[str, Any] = {}

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("%s %s\n" % (self.command, self.path))

    def _send(self, status: int, body: bytes, content_type: str = "application/json") -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", ORIGIN)
        self.send_header("Access-Control-Allow-Headers", "authorization, content-type, x-amz-target")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status: int, data: Any) -> None:
        self._send(status, json.dumps(data).encode())

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._send(204, b"")

    def do_GET(self) -> None:  # noqa: N802
        self._dispatch()

    def do_POST(self) -> None:  # noqa: N802
        self._dispatch()

    def do_PATCH(self) -> None:  # noqa: N802
        self._dispatch()

    def do_DELETE(self) -> None:  # noqa: N802
        self._dispatch()

    def _body(self) -> str:
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length).decode("utf-8") if length else ""

    def _dispatch(self) -> None:
        url = urlsplit(self.path)
        path = url.path.rstrip("/") or "/"
        if path.startswith("/assets/"):
            return self._asset(unquote(path[len("/assets/"):]))
        if path == "/cognito" and self.command == "POST":
            try:
                body = json.loads(self._body() or "{}")
            except ValueError:
                return self._json(400, {"__type": "SerializationException", "message": "Bad JSON"})
            status, data = cognito(self.headers.get("X-Amz-Target", ""), body)
            return self._send(status, json.dumps(data).encode(), "application/x-amz-json-1.1")
        if path == "/health":
            return self._json(200, {"ok": True})

        for method, pattern, folder, needs_auth in ROUTES:
            match = re.fullmatch(pattern, path)
            if method != self.command or not match:
                continue
            claims = verify(self.headers.get("Authorization"))
            if needs_auth and claims is None:
                return self._json(401, {"message": "Unauthorized"})
            event = {
                "routeKey": f"{method} {pattern}",
                "rawPath": path,
                "pathParameters": {k: unquote(v) for k, v in match.groupdict().items()} or None,
                "queryStringParameters": dict(parse_qsl(url.query)) or None,
                "body": self._body() or None,
                "requestContext": {"authorizer": {"jwt": {"claims": claims}}} if needs_auth else {},
            }
            result = self.modules[folder].lambda_handler(event, None)
            return self._send(result["statusCode"], result["body"].encode())
        self._json(404, {"message": "Not Found"})

    def _asset(self, relative: str) -> None:
        target = (ASSETS / relative).resolve()
        if ASSETS.resolve() not in target.parents or not target.is_file():
            return self._json(404, {"message": "Not Found"})
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self._send(200, target.read_bytes(), content_type)


def main() -> None:
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    with mock_aws():
        Handler.modules = build()
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
        print(f"Switchback local API on http://localhost:{PORT} (CORS origin {ORIGIN})")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
