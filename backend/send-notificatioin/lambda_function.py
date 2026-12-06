
import os
import boto3

sns = boto3.client("sns")

def lambda_handler(event, context):

    order_id = event.get("orderId", "Unknown")
    status = event.get("status", "UNKNOWN")
    reason = event.get("reason", "")
    checkout_id = event.get("checkoutId", "")

    message = (
        f"Order ID: {order_id}\n"
        f"Checkout ID: {checkout_id or 'n/a'}\n"
        f"Order Status: {status}\n"
        f"Details: {reason or 'Order processing completed'}"
    )

    response = sns.publish(
        TopicArn=os.environ["SNS_TOPIC_ARN"],
        Subject=f"Order {order_id}: {status}",
        Message=message
    )

    # orderId, status and reason are always present in the output, because
    # this is the last task in every branch and the checkout Lambda reads them
    # from the execution output.
    return {
        **event,
        "orderId": order_id,
        "status": status,
        "reason": reason,
        "notificationSent": True,
        "snsMessageId": response["MessageId"]
    }
