"""Cart storage (one item per user and product) and the cart view the UI shows."""

import os
import time
from datetime import datetime, timezone
from typing import Any

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from sb_shared.catalog import batch_products, load_brands

MAX_LINE_QUANTITY = 99
MAX_CART_LINES = 25
LOCK_KEY = "#checkout-lock"

_dynamodb = boto3.resource("dynamodb")


def carts_table() -> Any:
    return _dynamodb.Table(os.environ["CARTS_TABLE"])


def read_cart(user_id: str) -> list[dict]:
    table = carts_table()
    kwargs: dict = {"KeyConditionExpression": Key("userId").eq(user_id), "ConsistentRead": True}
    items: list[dict] = []
    while True:
        page = table.query(**kwargs)
        items.extend(page.get("Items", []))
        if not page.get("LastEvaluatedKey"):
            break
        kwargs = {**kwargs, "ExclusiveStartKey": page["LastEvaluatedKey"]}
    lines = [
        {
            "productID": i["productID"],
            "quantity": int(i["quantity"]),
            "addedAt": i.get("addedAt", ""),
        }
        for i in items
        if i["productID"] != LOCK_KEY
    ]
    return sorted(lines, key=lambda line: line["addedAt"])


def add_quantity(user_id: str, product_id: str, quantity: int, limit: int) -> bool:
    """Atomically add to a line, only if the new total stays within limit."""
    try:
        carts_table().update_item(
            Key={"userId": user_id, "productID": product_id},
            UpdateExpression="ADD quantity :q SET addedAt = if_not_exists(addedAt, :now)",
            ConditionExpression="attribute_not_exists(quantity) OR quantity <= :room",
            ExpressionAttributeValues={
                ":q": quantity,
                ":room": limit - quantity,
                ":now": datetime.now(timezone.utc).isoformat(),
            },
        )
        return True
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise


def set_quantity(user_id: str, product_id: str, quantity: int) -> bool:
    """Set a line's quantity only if the line still exists."""
    try:
        carts_table().update_item(
            Key={"userId": user_id, "productID": product_id},
            UpdateExpression="SET quantity = :q",
            ConditionExpression="attribute_exists(productID)",
            ExpressionAttributeValues={":q": quantity},
        )
        return True
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise


def acquire_checkout_lock(user_id: str, seconds: int) -> bool:
    """One checkout per user at a time. The lock expires on its own if a run dies."""
    now = int(time.time())
    try:
        carts_table().put_item(
            Item={"userId": user_id, "productID": LOCK_KEY, "expiresAt": now + seconds},
            ConditionExpression="attribute_not_exists(productID) OR expiresAt < :now",
            ExpressionAttributeValues={":now": now},
        )
        return True
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise


def release_checkout_lock(user_id: str) -> None:
    delete_line(user_id, LOCK_KEY)


def delete_line(user_id: str, product_id: str) -> None:
    carts_table().delete_item(Key={"userId": user_id, "productID": product_id})


def cart_view(user_id: str) -> dict:
    lines = read_cart(user_id)
    products = batch_products(line["productID"] for line in lines)
    brand_names = {b["brandId"]: b["name"] for b in load_brands()} if lines else {}

    view_lines = []
    total = 0
    can_checkout = bool(lines)
    for line in lines:
        product = products.get(line["productID"])
        if product is None:
            issue = "unavailable"
        elif line["quantity"] > product["stock"]:
            issue = "over-stock"
        else:
            issue = None
        if issue:
            can_checkout = False
        line_total = product["priceCents"] * line["quantity"] if product else 0
        total += line_total
        view_lines.append({
            "productID": line["productID"],
            "quantity": line["quantity"],
            "name": product["name"] if product else "Unavailable product",
            "brandId": product["brandId"] if product else "",
            "brandName": brand_names.get(product["brandId"], "") if product else "",
            "category": product["category"] if product else "",
            "image": (product["images"][0] if product and product["images"] else None),
            "unitPriceCents": product["priceCents"] if product else 0,
            "lineTotalCents": line_total,
            "stock": product["stock"] if product else 0,
            "issue": issue,
        })

    return {
        "lines": view_lines,
        "itemCount": sum(line["quantity"] for line in lines),
        "totalCents": total,
        "canCheckout": can_checkout,
    }
