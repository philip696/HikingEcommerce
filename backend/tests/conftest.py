import importlib.util
import json
import os
import sys
from pathlib import Path
from typing import Any, Callable

import boto3
import pytest
from moto import mock_aws

BACKEND = Path(__file__).resolve().parent.parent
# A small fixed catalog for the handler tests (the store itself loads the CSV).
FIXTURES = Path(__file__).resolve().parent / "fixtures"
sys.path.insert(0, str(BACKEND / "shared" / "python"))
sys.path.insert(0, str(BACKEND / "local"))
sys.path.insert(0, str(BACKEND / "seed"))

TABLES = {
    "INVENTORY_TABLE": "test-inventory",
    "ORDERS_TABLE": "test-orders",
    "BRANDS_TABLE": "test-brands",
    "CARTS_TABLE": "test-carts",
    "REVIEWS_TABLE": "test-reviews",
}

USER = "user-aaaa-1111"
OTHER_USER = "user-bbbb-2222"


def _set_env() -> None:
    os.environ.update({
        "AWS_DEFAULT_REGION": "us-east-1",
        "AWS_ACCESS_KEY_ID": "testing",
        "AWS_SECRET_ACCESS_KEY": "testing",
        "AWS_SECURITY_TOKEN": "testing",
        "AWS_SESSION_TOKEN": "testing",
        **TABLES,
        "STATE_MACHINE_ARN": "arn:aws:states:us-east-1:123456789012:stateMachine:test",
    })


def create_tables(dynamodb: Any) -> None:
    def gsi(name: str, hash_key: str, range_key: str | None = None) -> dict:
        schema = [{"AttributeName": hash_key, "KeyType": "HASH"}]
        if range_key:
            schema.append({"AttributeName": range_key, "KeyType": "RANGE"})
        return {"IndexName": name, "KeySchema": schema, "Projection": {"ProjectionType": "ALL"}}

    specs = [
        (TABLES["INVENTORY_TABLE"], [("productID", "HASH")], [("productID", "S"), ("brandId", "S")],
         [gsi("byBrand", "brandId")]),
        (TABLES["ORDERS_TABLE"], [("orderID", "HASH")],
         [("orderID", "S"), ("userId", "S"), ("createdAt", "S")], [gsi("byUser", "userId", "createdAt")]),
        (TABLES["BRANDS_TABLE"], [("brandId", "HASH")], [("brandId", "S"), ("slug", "S")],
         [gsi("bySlug", "slug")]),
        (TABLES["CARTS_TABLE"], [("userId", "HASH"), ("productID", "RANGE")],
         [("userId", "S"), ("productID", "S")], []),
        (TABLES["REVIEWS_TABLE"], [("productID", "HASH"), ("userId", "RANGE")],
         [("productID", "S"), ("userId", "S")], []),
    ]
    for name, keys, attrs, indexes in specs:
        kwargs: dict = {
            "TableName": name,
            "KeySchema": [{"AttributeName": a, "KeyType": t} for a, t in keys],
            "AttributeDefinitions": [{"AttributeName": a, "AttributeType": t} for a, t in attrs],
            "BillingMode": "PAY_PER_REQUEST",
        }
        if indexes:
            kwargs["GlobalSecondaryIndexes"] = indexes
        dynamodb.create_table(**kwargs)


@pytest.fixture
def aws():
    _set_env()
    with mock_aws():
        create_tables(boto3.client("dynamodb"))
        topic = boto3.client("sns").create_topic(Name="test-orders")
        os.environ["SNS_TOPIC_ARN"] = topic["TopicArn"]
        yield boto3.resource("dynamodb")


def _purge_shared() -> None:
    for name in list(sys.modules):
        if name == "sb_shared" or name.startswith("sb_shared."):
            del sys.modules[name]


@pytest.fixture
def load_lambda(aws) -> Callable[[str], Any]:
    """Import a Lambda's lambda_function.py fresh, inside the moto mock."""

    def load(folder: str) -> Any:
        _purge_shared()
        path = BACKEND / folder / "lambda_function.py"
        spec = importlib.util.spec_from_file_location(f"lambda_{folder.replace('-', '_')}", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    return load


@pytest.fixture
def seeded(aws):
    """The small fixture catalog (5 brands, 12 products), loaded through the real seed loader."""
    import load_seed

    load_seed.load(
        load_seed.read_json_list(FIXTURES / "brands.json"),
        load_seed.read_json_list(FIXTURES / "products.json"),
        base_dir=FIXTURES,
        inventory_table=aws.Table(TABLES["INVENTORY_TABLE"]),
        brands_table=aws.Table(TABLES["BRANDS_TABLE"]),
        upload=lambda path, key: f"https://images.test/{key}",
    )
    return aws


def api_event(
    *,
    route: str = "GET /",
    path: dict | None = None,
    query: dict | None = None,
    body: Any = None,
    user: str | None = None,
    claims: dict | None = None,
) -> dict:
    event: dict = {
        "routeKey": route,
        "pathParameters": path,
        "queryStringParameters": query,
        "requestContext": {},
    }
    if body is not None:
        event["body"] = body if isinstance(body, str) else json.dumps(body)
    if user:
        event["requestContext"]["authorizer"] = {
            "jwt": {"claims": {"sub": user, **(claims or {})}}
        }
    return event


def parse(response: dict) -> tuple[int, Any]:
    return response["statusCode"], json.loads(response["body"])


def stock_of(dynamodb: Any, product_id: str) -> int:
    item = dynamodb.Table(TABLES["INVENTORY_TABLE"]).get_item(Key={"productID": product_id})["Item"]
    return int(item["stock"])
