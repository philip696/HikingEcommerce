
from sb_shared.cart import MAX_LINE_QUANTITY, cart_view, set_quantity
from sb_shared.http import ApiError, handler, json_body, path_param, require_int, response, user_id


@handler
def lambda_handler(event: dict) -> dict:
    uid = user_id(event)
    product_id = path_param(event, "productId")
    quantity = require_int(json_body(event), "quantity", 1, MAX_LINE_QUANTITY)

    # Stock is not enforced here: the cart view flags lines above stock and
    # blocks checkout until the quantity is lowered.
    if not set_quantity(uid, product_id, quantity):
        raise ApiError(404, "That product is not in your cart. Refresh the cart and try again.")
    return response(200, cart_view(uid))
