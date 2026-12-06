
import os
import boto3

dynamodb = boto3.resource("dynamodb")
orders_table = dynamodb.Table(
    os.environ["ORDERS_TABLE"]
)

def lambda_handler(event, context):

    order_id = event["orderId"]
    reason = event.get(
        "reason",
        "Order processing failed"
    )

    orders_table.update_item(
        Key={
            "orderID": order_id
        },
        UpdateExpression=(
            "SET #status = :failed, "
            "failureReason = :reason"
        ),
        ConditionExpression=(
            "attribute_exists(orderID) "
            "AND #status = :pending"
        ),
        ExpressionAttributeNames={
            "#status": "status"
        },
        ExpressionAttributeValues={
            ":failed": "FAILED",
            ":pending": "PENDING",
            ":reason": reason
        }
    )

    return {
        "orderId": order_id,
        "status": "FAILED",
        "reason": reason,
        "message": "Order marked as failed"
    }
