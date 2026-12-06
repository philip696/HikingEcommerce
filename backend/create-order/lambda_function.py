
import os
import boto3
from datetime import datetime, timezone

dynamodb = boto3.resource("dynamodb")
orders_table = dynamodb.Table(os.environ["ORDERS_TABLE"])
inventory_table = dynamodb.Table(os.environ["INVENTORY_TABLE"])


def lambda_handler(event, context):

    order_id = event["orderId"]
    product_id = event["productId"]
    quantity = event["quantity"]

    # The price always comes from the product table, never from the caller.
    # A missing product is not an error here: check-inventory reports
    # "Product not found" in the next state.
    product = inventory_table.get_item(
        Key={
            "productID": product_id
        }
    ).get("Item") or {}

    item = {
        "orderID": order_id,
        "productId": product_id,
        "quantity": quantity,
        "status": "PENDING",
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "unitPriceCents": int(product.get("priceCents", 0)),
        "productName": product.get("name", "Unavailable product"),
        "brandId": product.get("brandId", "")
    }

    if event.get("userId"):
        item["userId"] = event["userId"]
    if event.get("checkoutId"):
        item["checkoutId"] = event["checkoutId"]

    orders_table.put_item(
        Item=item,
        ConditionExpression="attribute_not_exists(orderID)"
    )

    return {
        **event,
        "status": "PENDING",
        "unitPriceCents": item["unitPriceCents"],
        "message": "Order created successfully"
    }
