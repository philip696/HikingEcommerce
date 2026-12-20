
import json
import logging
import os
from decimal import Decimal

import boto3
from botocore.exceptions import ClientError, BotoCoreError

logger = logging.getLogger()
logger.setLevel(logging.INFO)

# SNS client
sns = boto3.client(
    "sns",
    region_name=os.environ.get("AWS_REGION", "us-east-1")
)

SNS_TOPIC_ARN = os.environ.get(
    "SNS_TOPIC_ARN",
    "arn:aws:sns:us-east-1:062143621373:switchback-order-notifications"
)


def money(cents):
    return f"${Decimal(str(cents)) / Decimal('100'):.2f}"


def lambda_handler(event, context):

    try:

        logger.info(
            "Received notification event: %s",
            json.dumps(event, default=str)
        )

        # 1. Extract order information.
        order_id = (
            event.get("orderId")
            or event.get("orderID")
            or "N/A"
        )

        brand_id = event.get("brandId", "MSR")

        checkout_id = event.get("checkoutId", "N/A")

        user_id = event.get("userId", "N/A")

        status = event.get("status", "N/A")

        created_at = event.get("createdAt", "N/A")

        confirmed_at = event.get("confirmedAt", "N/A")

        items = event.get("items", [])

        # 2. Validate order items.
        if not isinstance(items, list) or not items:
            raise ValueError(
                "Order must contain a non-empty items list"
            )

        lines = []

        grand_total = 0

        # 3. Receipt header.
        lines.extend([
            "========================================",
            "              ORDER RECEIPT",
            "========================================",
            "",
            f"ORDER ID      : {order_id}",
            f"BRAND ID      : {brand_id}",
            f"CHECKOUT ID   : {checkout_id}",
            f"USER ID       : {user_id}",
            f"STATUS        : {status}",
            f"CREATED AT    : {created_at}",
            f"CONFIRMED AT  : {confirmed_at}",
            "",
            "----------------------------------------",
            "ITEM DETAILS",
            "----------------------------------------",
            ""
        ])

        # 4. Add every product to the same receipt.
        for item in items:

            if not isinstance(item, dict):
                raise ValueError("Invalid product item")

            product_id = str(
                item.get("productId", "N/A")
            )

            product_name = str(
                item.get("productName", "Invalid")
            )

            quantity = item.get("quantity", 0)

            unit_price = item.get("unitPriceCents", 0)

            if type(quantity) is not int or quantity <= 0:
                raise ValueError(
                    f"Invalid quantity for {product_id}"
                )

            if type(unit_price) is not int or unit_price < 0:
                raise ValueError(
                    f"Invalid unit price for {product_id}"
                )

            if not product_name.strip():
                raise ValueError(
                    f"Missing product name for {product_id}"
                )

            item_total = quantity * unit_price

            grand_total += item_total

            lines.extend([
                f"PRODUCT ID   : {product_id}",
                f"PRODUCT NAME : {product_name}",
                f"QUANTITY     : {quantity}",
                f"UNIT PRICE   : {money(unit_price)}",
                f"ITEM TOTAL   : {money(item_total)}",
                ""
            ])

        # 5. Receipt footer.
        lines.extend([
            "========================================",
            f"GRAND TOTAL: {money(grand_total)}",
            "========================================",
            "",
            "       THANK YOU FOR YOUR ORDER!",
            "========================================"
        ])

        message = "\n".join(lines)

        # 6. Publish ONE SNS notification.
        response = sns.publish(
            TopicArn=SNS_TOPIC_ARN,
            Subject=f"Order Receipt - {order_id}"[:100],
            Message=message
        )

        message_id = response.get("MessageId")

        logger.info(
            "SNS notification sent for order %s. MessageId: %s",
            order_id,
            message_id
        )

        # 7. Return result.
        return {
            "statusCode": 200,
            "body": json.dumps({
                "message": "Order receipt sent successfully",
                "orderId": order_id,
                "notificationSent": True,
                "snsMessageId": message_id,
                "totalProducts": len(items),
                "grandTotal": money(grand_total),
                "receipt": message
            })
        }

    except (ValueError, TypeError):
        logger.exception("Invalid notification event")
        raise

    except (ClientError, BotoCoreError):
        logger.exception("SNS service error")
        raise

    except Exception:
        logger.exception("Unexpected notification error")
        raise
