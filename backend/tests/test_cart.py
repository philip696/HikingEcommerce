"""cart-get, cart-add, cart-update, cart-remove."""

from decimal import Decimal

import pytest

from conftest import OTHER_USER, TABLES, USER, api_event, parse


@pytest.fixture
def cart(seeded, load_lambda):
    return {name: load_lambda(name).lambda_handler for name in
            ("cart-get", "cart-add", "cart-update", "cart-remove")}


def add(cart, product_id, quantity, user=USER):
    return parse(cart["cart-add"](api_event(
        route="POST /cart/items", body={"productId": product_id, "quantity": quantity}, user=user), None))


def get(cart, user=USER):
    return parse(cart["cart-get"](api_event(route="GET /cart", user=user), None))


def test_every_cart_route_requires_a_user(cart):
    for name in cart:
        status, body = parse(cart[name](api_event(path={"productId": "x"}, body={}), None))
        assert status == 401
        assert body["error"] == "Sign in to continue."


def test_empty_cart(cart):
    status, body = get(cart)
    assert status == 200
    assert body == {"lines": [], "itemCount": 0, "totalCents": 0, "canCheckout": False}


def test_add_builds_cart_with_server_prices(cart):
    add(cart, "ridgeline-ascent-38", 2)
    status, body = add(cart, "basalt-talus-runner", 1)
    assert status == 200
    assert body["itemCount"] == 3
    assert body["totalCents"] == 2 * 18900 + 14500
    assert body["canCheckout"] is True
    line = body["lines"][0]
    assert line["brandName"] == "Ridgeline Works"
    assert line["category"] == "Backpacks"
    assert line["stock"] == 14
    assert line["issue"] is None


def test_add_same_product_merges_quantity(cart):
    add(cart, "ridgeline-ascent-38", 2)
    _, body = add(cart, "ridgeline-ascent-38", 3)
    assert [line["quantity"] for line in body["lines"]] == [5]


def test_add_rejects_more_than_stock(cart):
    add(cart, "ridgeline-day-loop-22", 2)
    status, body = add(cart, "ridgeline-day-loop-22", 2)
    assert status == 409
    assert body["error"].startswith("Only 3 in stock and 2 already in your cart")


def test_add_rejects_out_of_stock_and_unknown(cart):
    assert add(cart, "fernhollow-canopy-fleece", 1) == (409, {"error": "This product is out of stock."})
    assert add(cart, "nope", 1)[0] == 404


@pytest.mark.parametrize("body", [
    {"productId": "ridgeline-ascent-38", "quantity": 0},
    {"productId": "ridgeline-ascent-38", "quantity": 100},
    {"productId": "ridgeline-ascent-38", "quantity": "1"},
    {"productId": "", "quantity": 1},
])
def test_add_validates_body(cart, body):
    status, _ = parse(cart["cart-add"](api_event(body=body, user=USER), None))
    assert status == 400


def test_add_rejects_invalid_json(cart):
    status, body = parse(cart["cart-add"](api_event(body="{nope", user=USER), None))
    assert status == 400
    assert "valid JSON" in body["error"]


def test_carts_are_per_user(cart):
    add(cart, "ridgeline-ascent-38", 1, user=USER)
    _, other = get(cart, user=OTHER_USER)
    assert other["lines"] == []


def test_update_sets_quantity_and_flags_over_stock(cart):
    add(cart, "ridgeline-day-loop-22", 1)
    status, body = parse(cart["cart-update"](api_event(
        path={"productId": "ridgeline-day-loop-22"}, body={"quantity": 5}, user=USER), None))
    assert status == 200
    assert body["lines"][0]["quantity"] == 5
    assert body["lines"][0]["issue"] == "over-stock"
    assert body["canCheckout"] is False


def test_update_missing_line_is_404(cart):
    status, _ = parse(cart["cart-update"](api_event(
        path={"productId": "ridgeline-ascent-38"}, body={"quantity": 1}, user=USER), None))
    assert status == 404


def test_remove_deletes_line(cart):
    add(cart, "ridgeline-ascent-38", 1)
    add(cart, "kettle-peak-pocket-stove", 1)
    status, body = parse(cart["cart-remove"](api_event(
        path={"productId": "ridgeline-ascent-38"}, user=USER), None))
    assert status == 200
    assert [line["productID"] for line in body["lines"]] == ["kettle-peak-pocket-stove"]


def test_cart_flags_product_that_disappeared(cart, seeded):
    add(cart, "ridgeline-ascent-38", 1)
    seeded.Table(TABLES["INVENTORY_TABLE"]).delete_item(Key={"productID": "ridgeline-ascent-38"})
    _, body = get(cart)
    assert body["lines"][0]["issue"] == "unavailable"
    assert body["lines"][0]["name"] == "Unavailable product"
    assert body["canCheckout"] is False


def test_cart_flags_stock_that_dropped_after_adding(cart, seeded):
    add(cart, "ridgeline-ascent-38", 4)
    seeded.Table(TABLES["INVENTORY_TABLE"]).update_item(
        Key={"productID": "ridgeline-ascent-38"}, UpdateExpression="SET #s = :s",
        ExpressionAttributeNames={"#s": "stock"}, ExpressionAttributeValues={":s": Decimal(2)})
    _, body = get(cart)
    assert body["lines"][0]["issue"] == "over-stock"
    assert body["lines"][0]["stock"] == 2


def test_update_does_not_bring_back_a_removed_line(cart):
    add(cart, "ridgeline-ascent-38", 1)
    original = cart["cart-update"]
    # Simulate the line being removed between the read and the write.
    from conftest import TABLES as T
    import boto3
    table = boto3.resource("dynamodb").Table(T["CARTS_TABLE"])
    table.delete_item(Key={"userId": USER, "productID": "ridgeline-ascent-38"})
    status, _ = parse(original(api_event(
        path={"productId": "ridgeline-ascent-38"}, body={"quantity": 2}, user=USER), None))
    assert status == 404
    assert get(cart)[1]["lines"] == []


def test_add_is_atomic_against_stock(cart, seeded):
    add(cart, "ridgeline-day-loop-22", 3)
    status, body = add(cart, "ridgeline-day-loop-22", 1)
    assert status == 409
    assert get(cart)[1]["lines"][0]["quantity"] == 3
