
from sb_shared.cart import MAX_CART_LINES, MAX_LINE_QUANTITY, add_quantity, cart_view, read_cart
from sb_shared.catalog import get_product
from sb_shared.http import ApiError, handler, json_body, require_int, require_text, response, user_id


@handler
def lambda_handler(event: dict) -> dict:
    uid = user_id(event)
    body = json_body(event)
    product_id = require_text(body, "productId", 200)
    quantity = require_int(body, "quantity", 1, MAX_LINE_QUANTITY)

    product = get_product(product_id)
    if not product:
        raise ApiError(404, "We could not find that product. It may have been removed.")

    lines = read_cart(uid)
    existing = next((line for line in lines if line["productID"] == product_id), None)
    if existing is None and len(lines) >= MAX_CART_LINES:
        raise ApiError(409, f"Your cart holds up to {MAX_CART_LINES} different products. Remove one to add this.")

    new_quantity = quantity + (existing["quantity"] if existing else 0)
    if new_quantity > product["stock"]:
        in_cart = existing["quantity"] if existing else 0
        if product["stock"] == 0:
            raise ApiError(409, "This product is out of stock.")
        raise ApiError(
            409,
            f"Only {product['stock']} in stock and {in_cart} already in your cart. Lower the quantity to add it.",
        )
    if new_quantity > MAX_LINE_QUANTITY:
        raise ApiError(409, f"You can add up to {MAX_LINE_QUANTITY} of one product.")

    # The checks above give a clear message; this write enforces the same limit
    # atomically in case another request changed the line in between.
    if not add_quantity(uid, product_id, quantity, min(product["stock"], MAX_LINE_QUANTITY)):
        raise ApiError(409, f"Only {product['stock']} in stock. Refresh your cart and try again.")
    return response(200, cart_view(uid))
