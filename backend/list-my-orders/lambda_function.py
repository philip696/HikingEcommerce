
import os

import boto3
from boto3.dynamodb.conditions import Key

from sb_shared.http import handler, int_param, query, response, user_id

dynamodb = boto3.resource("dynamodb")
orders_table = dynamodb.Table(os.environ["ORDERS_TABLE"])
USER_INDEX = "byUser"


def _public_order(item: dict) -> dict:
    quantity = int(item.get("quantity", 0))
    unit = int(item.get("unitPriceCents", 0))
    return {
        "orderId": item["orderID"],
        "checkoutId": item.get("checkoutId", ""),
        "productID": item.get("productId", ""),
        "name": item.get("productName", "Unavailable product"),
        "quantity": quantity,
        "unitPriceCents": unit,
        "lineTotalCents": quantity * unit,
        "status": item.get("status", "PENDING"),
        "reason": item.get("failureReason") or None,
        "createdAt": item.get("createdAt", ""),
    }


@handler
def lambda_handler(event: dict) -> dict:
    uid = user_id(event)
    limit = int_param(query(event), "limit", 100, 1, 200)

    result = orders_table.query(
        IndexName=USER_INDEX,
        KeyConditionExpression=Key("userId").eq(uid),
        ScanIndexForward=False,
        Limit=limit,
    )
    orders = [_public_order(i) for i in result.get("Items", [])]

    # Group lines by checkout, newest checkout first.
    checkouts: dict[str, dict] = {}
    for order in orders:
        key = order["checkoutId"] or order["orderId"]
        group = checkouts.setdefault(key, {
            "checkoutId": key,
            "createdAt": order["createdAt"],
            "lines": [],
            "totalCents": 0,
        })
        group["lines"].append(order)
        group["createdAt"] = min(group["createdAt"], order["createdAt"])
        if order["status"] == "CONFIRMED":
            group["totalCents"] += order["lineTotalCents"]

    groups = sorted(checkouts.values(), key=lambda g: g["createdAt"], reverse=True)
    for group in groups:
        group["lines"].sort(key=lambda line: line["orderId"])
    return response(200, {"checkouts": groups})
