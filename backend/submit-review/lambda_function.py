
import os
from datetime import datetime, timezone

import boto3
from botocore.exceptions import ClientError

from sb_shared.catalog import get_product
from sb_shared.http import (
    ApiError,
    claims,
    handler,
    json_body,
    path_param,
    require_int,
    require_text,
    response,
    user_id,
)
from sb_shared.reviews import product_reviews, public_review, reviews_table, summarize

dynamodb = boto3.resource("dynamodb")
inventory_table = dynamodb.Table(os.environ["INVENTORY_TABLE"])


def _author_name(event: dict) -> str:
    token = claims(event)
    name = token.get("name") or ""
    if isinstance(name, str) and name.strip():
        return name.strip()[:60]
    # Never publish any part of the email address.
    return "Switchback shopper"


@handler
def lambda_handler(event: dict) -> dict:
    uid = user_id(event)
    product_id = path_param(event, "productId")
    body = json_body(event)
    rating = require_int(body, "rating", 1, 5)
    title = require_text(body, "title", 120)
    text = require_text(body, "body", 2000)

    if not get_product(product_id):
        raise ApiError(404, "We could not find that product. It may have been removed.")

    item = {
        "productID": product_id,
        "userId": uid,
        "authorName": _author_name(event),
        "rating": rating,
        "title": title,
        "body": text,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    try:
        reviews_table().put_item(
            Item=item,
            ConditionExpression="attribute_not_exists(userId)",
        )
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise ApiError(409, "You already reviewed this product.")
        raise

    # Recalculate from every stored review, so the summary cannot drift.
    average, count = summarize(product_reviews(product_id))
    inventory_table.update_item(
        Key={"productID": product_id},
        UpdateExpression="SET avgRating = :avg, reviewCount = :count",
        ConditionExpression="attribute_exists(productID)",
        ExpressionAttributeValues={":avg": average, ":count": count},
    )

    return response(201, {
        "review": public_review(item),
        "avgRating": float(average),
        "reviewCount": count,
    })
