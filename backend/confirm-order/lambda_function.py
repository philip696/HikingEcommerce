
import os
import boto3
from botocore.exceptions import ClientError
from datetime import datetime, timezone

dynamodb = boto3.client("dynamodb")

ORDERS_TABLE = os.environ["ORDERS_TABLE"]
INVENTORY_TABLE = os.environ["INVENTORY_TABLE"]


class TransactionConflict(Exception):
    """Another transaction touched the same items at the same time.

    Safe to retry (the workflow does). A failed stock or status condition is
    not a conflict and is re-raised as the original TransactionCanceledException.
    """


def _is_conflict_only(err):
    if err.response.get("Error", {}).get("Code") != "TransactionCanceledException":
        return False
    codes = {r.get("Code") for r in err.response.get("CancellationReasons", [])}
    return "TransactionConflict" in codes and "ConditionalCheckFailed" not in codes


def lambda_handler(event, context):

    order_id = event["orderId"]
    product_id = event["productId"]
    quantity = int(event["quantity"])

    if quantity <= 0:
        raise ValueError("Quantity must be positive")

    if event.get("paymentSuccessful") is not True:
        raise ValueError("Payment must be successful")

    confirmed_at = datetime.now(timezone.utc).isoformat()

    try:
        _write(order_id, product_id, quantity, confirmed_at)
    except ClientError as err:
        if _is_conflict_only(err):
            raise TransactionConflict(str(err)) from err
        raise

    return {
        **event,
        "status": "CONFIRMED",
        "message": "Order confirmed and inventory updated"
    }


def _write(order_id, product_id, quantity, confirmed_at):
    dynamodb.transact_write_items(
        TransactItems=[
            {
                "Update": {
                    "TableName": INVENTORY_TABLE,
                    "Key": {
                        "productID": {"S": product_id}
                    },
                    "UpdateExpression": "SET #stock = #stock - :qty",
                    "ConditionExpression": (
                        "attribute_exists(productID) "
                        "AND #stock >= :qty"
                    ),
                    "ExpressionAttributeNames": {
                        "#stock": "stock"
                    },
                    "ExpressionAttributeValues": {
                        ":qty": {"N": str(quantity)}
                    }
                }
            },
            {
                "Update": {
                    "TableName": ORDERS_TABLE,
                    "Key": {
                        "orderID": {"S": order_id}
                    },
                    "UpdateExpression": (
                        "SET #status = :confirmed, "
                        "confirmedAt = :time"
                    ),
                    "ConditionExpression": (
                        "attribute_exists(orderID) "
                        "AND #status = :pending "
                        "AND productId = :product "
                        "AND quantity = :qty"
                    ),
                    "ExpressionAttributeNames": {
                        "#status": "status"
                    },
                    "ExpressionAttributeValues": {
                        ":confirmed": {"S": "CONFIRMED"},
                        ":pending": {"S": "PENDING"},
                        ":product": {"S": product_id},
                        ":qty": {"N": str(quantity)},
                        ":time": {"S": confirmed_at}
                    }
                }
            }
        ]
    )
