
from sb_shared.cart import cart_view, delete_line
from sb_shared.http import handler, path_param, response, user_id


@handler
def lambda_handler(event: dict) -> dict:
    uid = user_id(event)
    delete_line(uid, path_param(event, "productId"))
    return response(200, cart_view(uid))
