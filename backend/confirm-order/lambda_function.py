import json
import logging
import os
from collections import defaultdict
from datetime import datetime, timezone

import boto3
from botocore.exceptions import ClientError, BotoCoreError

logger = logging.getLogger()
logger.setLevel(logging.INFO)

dynamodb = boto3.client("dynamodb")
lambda_client = boto3.client("lambda")

ORDERS_TABLE = os.environ["ORDERS_TABLE"]
INVENTORY_TABLE = os.environ["INVENTORY_TABLE"]

# Set this environment variable to the exact deployed notification Lambda name
# or its ARN. The default matches the function name shown in your CloudWatch log.
NOTIFICATION_FUNCTION_NAME = os.environ.get(
    "NOTIFICATION_FUNCTION_NAME", "send-notificatioin"
)


class TransactionConflict(Exception):
    """A transaction conflict that the surrounding workflow may safely retry."""


def _is_conflict_only(err):
    if err.response.get("Error", {}).get("Code") != "TransactionCanceledException":
        return False
    codes = {
        reason.get("Code")
        for reason in err.response.get("CancellationReasons", [])
    }
    return "TransactionConflict" in codes and "ConditionalCheckFailed" not in codes


def _normalise_items(event):
    """Read a multi-item checkout; retain compatibility with old single-item events."""
    items = event.get("items")

    if not items:
        if event.get("productId") and event.get("quantity") is not None:
            items = [{
                "productId": event["productId"],
                "productName": event.get("productName", "Invalid"),
                "quantity": event["quantity"],
                "unitPriceCents": event.get("unitPriceCents", 0),
            }]
        else:
            raise ValueError("Order must contain a non-empty items list")

    if not isinstance(items, list) or not items:
        raise ValueError("'items' must be a non-empty list")

    normalised = []
    quantities_by_product = defaultdict(int)

    for index, item in enumerate(items):
        if not isinstance(item, dict):
            raise ValueError(f"Item {index} must be an object")

        product_id = item.get("productId")
        quantity = item.get("quantity")

        if not isinstance(product_id, str) or not product_id.strip():
            raise ValueError(f"Item {index} has an invalid productId")

        if type(quantity) is not int or quantity <= 0:
            raise ValueError(
                f"Item {index} quantity must be a positive integer"
            )

        unit_price = item.get("unitPriceCents", 0)
        if type(unit_price) is not int or unit_price < 0:
            raise ValueError(
                f"Item {index} unitPriceCents must be a non-negative integer"
            )

        clean_item = {
            "productId": product_id,
            "productName": item.get("productName") or item.get("name"),  # None if missing
            "quantity": quantity,
            "unitPriceCents": unit_price,
        }

        normalised.append(clean_item)
        quantities_by_product[product_id] += quantity

    return normalised, quantities_by_product


def lambda_handler(event, context):
    logger.info("Received confirmation event: %s", json.dumps(event, default=str))

    order_id = event.get("orderId") or event.get("orderID")
    if not isinstance(order_id, str) or not order_id.strip():
        raise ValueError("A valid orderId is required")

    if event.get("paymentSuccessful") is not True:
        raise ValueError("Payment must be successful")

    items, quantities_by_product = _normalise_items(event)
    items = _fill_missing_names(items)
    confirmed_at = datetime.now(timezone.utc).isoformat()

    try:
        _write(order_id, quantities_by_product, confirmed_at)
    except ClientError as err:
        if _is_conflict_only(err):
            raise TransactionConflict(str(err)) from err
        logger.exception("Order confirmation transaction failed")
        raise

    # Notify only after the inventory deduction and order status update commit.
    notification_event = {
        **event,
        "orderId": order_id,
        "status": "CONFIRMED",
        "confirmedAt": confirmed_at,
        "items": items,
    }


    return {
        **event,
        "orderId": order_id,
        "items": items,
        "status": "CONFIRMED",
        "confirmedAt": confirmed_at,
        "message": "Order confirmed and inventory updated",
    }

def _fill_missing_names(items):
    missing = {i["productId"] for i in items if not i["productName"]}
    if missing:
        try:
            resp = dynamodb.batch_get_item(RequestItems={
                INVENTORY_TABLE: {
                    "Keys": [{"productID": {"S": p}} for p in missing],
                    "ProjectionExpression": "productID, #n",
                    "ExpressionAttributeNames": {"#n": "name"},
                }
            })
            names = {
                r["productID"]["S"]: r["name"]["S"]
                for r in resp["Responses"].get(INVENTORY_TABLE, [])
                if "name" in r
            }
        except (ClientError, BotoCoreError):
            logger.exception("Product name lookup failed")
            names = {}
        for i in items:
            if not i["productName"]:
                i["productName"] = names.get(i["productId"], "Invalid")
    return items

def _write(order_id, quantities_by_product, confirmed_at):
    transact_items = []

    # One update per distinct product. Duplicate product rows are aggregated
    # so DynamoDB does not receive multiple transaction actions for one key.
    for product_id, quantity in quantities_by_product.items():
        transact_items.append({
            "Update": {
                "TableName": INVENTORY_TABLE,
                "Key": {
                    "productID": {"S": product_id}
                },
                "UpdateExpression": "SET #stock = #stock - :qty",
                "ConditionExpression": (
                    "attribute_exists(productID) AND #stock >= :qty"
                ),
                "ExpressionAttributeNames": {
                    "#stock": "stock"
                },
                "ExpressionAttributeValues": {
                    ":qty": {"N": str(quantity)}
                },
            }
        })

    transact_items.append({
        "Update": {
            "TableName": ORDERS_TABLE,
            "Key": {
                "orderID": {"S": order_id}
            },
            "UpdateExpression": (
                "SET #status = :confirmed, confirmedAt = :time"
            ),
            "ConditionExpression": (
                "attribute_exists(orderID) AND #status = :pending"
            ),
            "ExpressionAttributeNames": {
                "#status": "status"
            },
            "ExpressionAttributeValues": {
                ":confirmed": {"S": "CONFIRMED"},
                ":pending": {"S": "PENDING"},
                ":time": {"S": confirmed_at},
            },
        }
    })

    dynamodb.transact_write_items(TransactItems=transact_items)
