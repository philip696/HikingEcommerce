"""checkout (with the real workflow running in process) and list-my-orders."""

import json

import pytest

import workflow_runner
from conftest import OTHER_USER, TABLES, USER, api_event, parse, stock_of


@pytest.fixture
def stack(seeded, load_lambda):
    handlers = {f: load_lambda(f).lambda_handler for f in workflow_runner.SUBSTITUTIONS.values()}
    definition = workflow_runner.load_definition()
    api = {name: load_lambda(name) for name in ("cart-add", "cart-get", "list-my-orders", "checkout")}
    api["checkout"].run_execution = lambda payload: workflow_runner.run(definition, handlers, payload)
    return api


def add(stack, product_id, quantity, user=USER):
    status, body = parse(stack["cart-add"].lambda_handler(api_event(
        body={"productId": product_id, "quantity": quantity}, user=user), None))
    assert status == 200, body


def checkout(stack, user=USER):
    return parse(stack["checkout"].lambda_handler(api_event(route="POST /checkout", user=user), None))


def cart_lines(stack, user=USER):
    _, body = parse(stack["cart-get"].lambda_handler(api_event(user=user), None))
    return [(line["productID"], line["quantity"]) for line in body["lines"]]


def test_checkout_requires_sign_in(stack):
    status, _ = parse(stack["checkout"].lambda_handler(api_event(), None))
    assert status == 401


def test_checkout_empty_cart_is_409(stack):
    status, body = checkout(stack)
    assert status == 409
    assert "cart is empty" in body["error"]


def test_checkout_two_brands_all_confirmed(stack, seeded):
    add(stack, "ridgeline-ascent-38", 2)
    add(stack, "kettle-peak-pocket-stove", 1)
    status, body = checkout(stack)

    assert status == 200
    assert body["checkoutId"].startswith("SB-")
    assert [line["status"] for line in body["lines"]] == ["CONFIRMED", "CONFIRMED"]
    assert body["totalCents"] == 2 * 18900 + 5900
    assert all("reason" not in line for line in body["lines"])
    assert body["lines"][0]["orderId"] == f"{body['checkoutId']}-1"
    assert stock_of(seeded, "ridgeline-ascent-38") == 12
    assert stock_of(seeded, "kettle-peak-pocket-stove") == 29
    assert cart_lines(stack) == []


def test_checkout_partial_success_keeps_failed_lines(stack, seeded):
    add(stack, "ridgeline-ascent-38", 1)
    add(stack, "ridgeline-day-loop-22", 3)
    # Someone else buys the last daypacks after this cart was filled.
    add(stack, "ridgeline-day-loop-22", 1, user=OTHER_USER)
    _, first = checkout(stack, user=OTHER_USER)
    assert first["lines"][0]["status"] == "CONFIRMED"

    status, body = checkout(stack)
    assert status == 200
    by_id = {line["productID"]: line for line in body["lines"]}
    assert by_id["ridgeline-ascent-38"]["status"] == "CONFIRMED"
    assert by_id["ridgeline-day-loop-22"]["status"] == "FAILED"
    assert by_id["ridgeline-day-loop-22"]["reason"] == "Insufficient inventory"
    assert body["totalCents"] == 18900
    assert cart_lines(stack) == [("ridgeline-day-loop-22", 3)]
    assert stock_of(seeded, "ridgeline-day-loop-22") == 2


def test_checkout_reports_product_not_found(stack, seeded):
    add(stack, "kettle-peak-ti-pot-750", 1)
    seeded.Table(TABLES["INVENTORY_TABLE"]).delete_item(Key={"productID": "kettle-peak-ti-pot-750"})
    _, body = checkout(stack)
    assert body["lines"][0]["status"] == "FAILED"
    assert body["lines"][0]["reason"] == "Product not found"
    assert body["totalCents"] == 0


def test_checkout_never_sends_payment_should_fail(stack):
    seen = []
    original = stack["checkout"].run_execution
    stack["checkout"].run_execution = lambda payload: seen.append(payload) or original(payload)
    add(stack, "ridgeline-ascent-38", 1)
    checkout(stack)
    assert seen and all("paymentShouldFail" not in p for p in seen)
    assert seen[0]["userId"] == USER


def test_checkout_falls_back_to_order_record_when_workflow_errors(stack):
    add(stack, "ridgeline-ascent-38", 1)

    def broken(payload):
        raise RuntimeError("throttled")

    stack["checkout"].run_execution = broken
    status, body = checkout(stack)
    assert status == 200
    assert body["lines"][0]["status"] == "FAILED"
    assert body["lines"][0]["reason"] == "Order could not be processed"
    assert cart_lines(stack) == [("ridgeline-ascent-38", 1)]


def test_checkout_trusts_confirmed_order_record_if_output_is_lost(stack, seeded):
    add(stack, "ridgeline-ascent-38", 1)
    original = stack["checkout"].run_execution

    def lost_output(payload):
        original(payload)
        return {"status": "FAILED", "error": "States.Timeout"}

    stack["checkout"].run_execution = lost_output
    _, body = checkout(stack)
    assert body["lines"][0]["status"] == "CONFIRMED"
    assert cart_lines(stack) == []


def test_start_sync_parses_step_functions_response(stack, monkeypatch):
    module = stack["checkout"]
    calls = []

    class FakeSfn:
        def start_sync_execution(self, **kwargs):
            calls.append(kwargs)
            return {"status": "SUCCEEDED", "output": json.dumps({"orderId": "x", "status": "CONFIRMED"})}

    monkeypatch.setattr(module, "sfn", FakeSfn())
    result = module.start_sync({"orderId": "SB-1-1", "productId": "p", "quantity": 1})
    assert result == {"status": "SUCCEEDED", "output": {"orderId": "x", "status": "CONFIRMED"}}
    assert calls[0]["name"] == "SB-1-1"
    assert calls[0]["stateMachineArn"].endswith(":test")


def test_list_my_orders_groups_by_checkout(stack):
    add(stack, "ridgeline-ascent-38", 1)
    add(stack, "kettle-peak-pocket-stove", 2)
    _, result = checkout(stack)
    add(stack, "ridgeline-day-loop-22", 1, user=OTHER_USER)
    checkout(stack, user=OTHER_USER)

    status, body = parse(stack["list-my-orders"].lambda_handler(api_event(user=USER), None))
    assert status == 200
    assert len(body["checkouts"]) == 1
    group = body["checkouts"][0]
    assert group["checkoutId"] == result["checkoutId"]
    assert group["totalCents"] == 18900 + 2 * 5900
    assert [line["status"] for line in group["lines"]] == ["CONFIRMED", "CONFIRMED"]
    assert group["lines"][0]["name"] == "Ascent 38 pack"


def test_list_my_orders_requires_sign_in(stack):
    status, _ = parse(stack["list-my-orders"].lambda_handler(api_event(), None))
    assert status == 401


# ------------------------------------------------------------------ review fixes

def test_second_checkout_while_one_runs_is_refused(stack):
    add(stack, "ridgeline-ascent-38", 1)
    module = stack["checkout"]
    original = module.run_execution
    inner = {}

    def run_and_try_again(payload):
        inner["result"] = checkout(stack)
        return original(payload)

    module.run_execution = run_and_try_again
    status, body = checkout(stack)
    assert status == 200 and body["lines"][0]["status"] == "CONFIRMED"
    assert inner["result"][0] == 409
    assert "already being checked out" in inner["result"][1]["error"]
    # The lock is released afterwards and never shows up as a cart line.
    module.run_execution = original
    assert cart_lines(stack) == []
    add(stack, "ridgeline-ascent-38", 1)
    assert checkout(stack)[0] == 200


def test_confirmed_lines_leave_the_cart_even_if_a_later_line_crashes(stack):
    add(stack, "ridgeline-ascent-38", 1)
    add(stack, "kettle-peak-pocket-stove", 1)
    module = stack["checkout"]
    original = module.run_execution

    def second_line_explodes(payload):
        if payload["productId"] == "kettle-peak-pocket-stove":
            raise RuntimeError("timeout")
        return original(payload)

    module.run_execution = second_line_explodes
    _, body = checkout(stack)
    assert [line["status"] for line in body["lines"]] == ["CONFIRMED", "FAILED"]
    assert cart_lines(stack) == [("kettle-peak-pocket-stove", 1)]


def test_checkout_uses_order_record_prices_and_survives_catalog_errors(stack, seeded, monkeypatch):
    add(stack, "ridgeline-ascent-38", 2)
    module = stack["checkout"]
    original = module.run_execution

    def run_then_change_price(payload):
        result = original(payload)
        seeded.Table(TABLES["INVENTORY_TABLE"]).update_item(
            Key={"productID": payload["productId"]}, UpdateExpression="SET priceCents = :p",
            ExpressionAttributeValues={":p": 1})
        return result

    module.run_execution = run_then_change_price

    def broken_brands():
        raise RuntimeError("brands table unavailable")

    monkeypatch.setattr(module, "load_brands", broken_brands)
    status, body = checkout(stack)
    assert status == 200
    assert body["lines"][0]["unitPriceCents"] == 18900
    assert body["lines"][0]["name"] == "Ascent 38 pack"
    assert body["totalCents"] == 2 * 18900
