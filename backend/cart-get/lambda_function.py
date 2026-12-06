
from sb_shared.cart import cart_view
from sb_shared.http import handler, response, user_id


@handler
def lambda_handler(event: dict) -> dict:
    return response(200, cart_view(user_id(event)))
