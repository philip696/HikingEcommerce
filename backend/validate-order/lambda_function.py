
def lambda_handler(event, context):

    order_id = event.get("orderId")
    product_id = event.get("productId")
    quantity = event.get("quantity")

    if (
        not isinstance(order_id, str)
        or not order_id.strip()
        or not isinstance(product_id, str)
        or not product_id.strip()
        or type(quantity) is not int
        or quantity <= 0
    ):
        return {
            **event,
            "valid": False,
            "message": "Invalid order information"
        }

    return {
        **event,
        "valid": True,
        "message": "Order validation successful"
    }
