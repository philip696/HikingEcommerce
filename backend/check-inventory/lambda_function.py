
import os
import boto3

dynamodb = boto3.resource("dynamodb")

inventory_table = dynamodb.Table(
    os.environ["INVENTORY_TABLE"]
)

def lambda_handler(event, context):

    product_id = event["productId"]
    quantity = event["quantity"]

    response = inventory_table.get_item(
        Key={
            "productID": product_id
        }
    )

    item = response.get("Item")

    # Check whether the product exists
    if not item:
        return {
            **event,
            "available": False,
            "reason": "Product not found"
        }

    stock = int(item["stock"])

    # Check whether sufficient stock is available
    if stock >= quantity:
        return {
            **event,
            "available": True,
            "stock": stock,
            "message": "Sufficient inventory"
        }

    return {
        **event,
        "available": False,
        "stock": stock,
        "reason": "Insufficient inventory"
    }
