"""Review storage and the rating summary kept on each product."""

import hashlib
import os
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

import boto3
from boto3.dynamodb.conditions import Key

_dynamodb = boto3.resource("dynamodb")


def reviews_table() -> Any:
    return _dynamodb.Table(os.environ["REVIEWS_TABLE"])


def product_reviews(product_id: str) -> list[dict]:
    table = reviews_table()
    kwargs: dict = {"KeyConditionExpression": Key("productID").eq(product_id), "ConsistentRead": True}
    items: list[dict] = []
    while True:
        page = table.query(**kwargs)
        items.extend(page.get("Items", []))
        if not page.get("LastEvaluatedKey"):
            return items
        kwargs = {**kwargs, "ExclusiveStartKey": page["LastEvaluatedKey"]}


def author_key(user_id: str) -> str:
    """A stable, non-reversible id so a shopper's own review can be recognised."""
    return hashlib.sha256(user_id.encode("utf-8")).hexdigest()


def public_review(item: dict) -> dict:
    return {
        "authorKey": author_key(item["userId"]),
        "authorName": item.get("authorName", "Switchback shopper"),
        "rating": int(item["rating"]),
        "title": item.get("title", ""),
        "body": item.get("body", ""),
        "createdAt": item.get("createdAt", ""),
    }


def summarize(reviews: list[dict]) -> tuple[Decimal, int]:
    count = len(reviews)
    if count == 0:
        return Decimal("0"), 0
    total = sum(int(r["rating"]) for r in reviews)
    average = (Decimal(total) / Decimal(count)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return average, count
