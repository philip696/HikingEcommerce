"""The existing order workflow Lambdas, one by one and run together through the ASL definition."""

from decimal import Decimal

import pytest
from botocore.exceptions import ClientError

import workflow_runner
from conftest import TABLES, stock_of

WORKFLOW_FOLDERS = list(workflow_runner.SUBSTITUTIONS.values())


@pytest.fixture
def handlers(seeded, load_lambda):
    return {folder: load_lambda(folder).lambda_handler for folder in WORKFLOW_FOLDERS}


@pytest.fixture
def run(handlers):
    definition = workflow_runner.load_definition()
    return lambda payload: workflow_runner.run(definition, handlers, payload)


def order(seeded, order_id):
    return seeded.Table(TABLES["ORDERS_TABLE"]).get_item(Key={"orderID": order_id}).get("Item")


# ------------------------------------------------------------------ single Lambdas

@pytest.mark.parametrize("payload", [
    {"orderId": "", "productId": "p", "quantity": 1},
    {"orderId": "o", "productId": " ", "quantity": 1},
    {"orderId": "o", "productId": "p", "quantity": 0},
    {"orderId": "o", "productId": "p", "quantity": "2"},
    {"orderId": "o", "productId": "p", "quantity": True},
    {"productId": "p", "quantity": 1},
])
def test_validate_order_rejects_bad_input(handlers, payload):
    assert handlers["validate-order"](payload, None)["valid"] is False


def test_validate_order_accepts_good_input(handlers):
    result = handlers["validate-order"]({"orderId": "o", "productId": "p", "quantity": 2}, None)
    assert result["valid"] is True


def test_create_order_reads_price_from_product_table(handlers, seeded):
    handlers["create-order"]({
        "orderId": "o-1", "productId": "ridgeline-ascent-38", "quantity": 2,
        "userId": "u-1", "checkoutId": "SB-1", "priceCents": 1,
    }, None)
    item = order(seeded, "o-1")
    assert item["unitPriceCents"] == 18900
    assert item["status"] == "PENDING"
    assert item["userId"] == "u-1"
    assert item["checkoutId"] == "SB-1"
    assert item["productName"] == "Ascent 38 pack"


def test_create_order_blocks_duplicate_order_ids(handlers):
    payload = {"orderId": "dup", "productId": "ridgeline-ascent-38", "quantity": 1}
    handlers["create-order"](payload, None)
    with pytest.raises(ClientError) as err:
        handlers["create-order"](payload, None)
    assert err.value.response["Error"]["Code"] == "ConditionalCheckFailedException"


def test_create_order_tolerates_unknown_product(handlers, seeded):
    handlers["create-order"]({"orderId": "o-2", "productId": "nope", "quantity": 1}, None)
    assert order(seeded, "o-2")["unitPriceCents"] == 0


def test_check_inventory_reasons(handlers):
    check = handlers["check-inventory"]
    assert check({"productId": "nope", "quantity": 1}, None)["reason"] == "Product not found"
    low = check({"productId": "ridgeline-day-loop-22", "quantity": 4}, None)
    assert (low["available"], low["reason"]) == (False, "Insufficient inventory")
    assert check({"productId": "ridgeline-day-loop-22", "quantity": 3}, None)["available"] is True


def test_simulate_payment(handlers):
    assert handlers["simulate-payment"]({}, None)["paymentSuccessful"] is True
    failed = handlers["simulate-payment"]({"paymentShouldFail": True}, None)
    assert failed["paymentSuccessful"] is False


def test_confirm_order_requires_payment_and_positive_quantity(handlers):
    with pytest.raises(ValueError):
        handlers["confirm-order"]({"orderId": "o", "productId": "p", "quantity": 0}, None)
    with pytest.raises(ValueError):
        handlers["confirm-order"]({"orderId": "o", "productId": "p", "quantity": 1}, None)


def test_fail_order_marks_pending_order(handlers, seeded):
    handlers["create-order"]({"orderId": "o-3", "productId": "ridgeline-ascent-38", "quantity": 1}, None)
    result = handlers["fail-order"]({"orderId": "o-3", "reason": "Insufficient inventory"}, None)
    assert result["status"] == "FAILED"
    item = order(seeded, "o-3")
    assert (item["status"], item["failureReason"]) == ("FAILED", "Insufficient inventory")


def test_send_notification_always_returns_order_id_status_and_reason(handlers):
    result = handlers["send-notificatioin"]({"orderId": "o-4", "status": "CONFIRMED"}, None)
    assert result["orderId"] == "o-4"
    assert result["status"] == "CONFIRMED"
    assert result["reason"] == ""
    assert result["notificationSent"] is True


# ------------------------------------------------------------------ whole workflow

def test_workflow_confirms_order_and_drops_stock(run, seeded):
    before = stock_of(seeded, "ridgeline-ascent-38")
    result = run({"orderId": "w-1", "productId": "ridgeline-ascent-38", "quantity": 2,
                  "userId": "u", "checkoutId": "SB-W"})
    assert result["status"] == "SUCCEEDED"
    assert result["output"]["status"] == "CONFIRMED"
    assert result["output"]["orderId"] == "w-1"
    assert stock_of(seeded, "ridgeline-ascent-38") == before - 2
    assert order(seeded, "w-1")["status"] == "CONFIRMED"


@pytest.mark.parametrize("product_id,quantity,reason", [
    ("ridgeline-day-loop-22", 99, "Insufficient inventory"),
    ("does-not-exist", 1, "Product not found"),
])
def test_workflow_fails_with_real_reason(run, seeded, product_id, quantity, reason):
    result = run({"orderId": "w-2", "productId": product_id, "quantity": quantity})
    assert result["output"]["status"] == "FAILED"
    assert result["output"]["reason"] == reason
    assert order(seeded, "w-2")["failureReason"] == reason


def test_workflow_rejects_invalid_input(run):
    result = run({"orderId": "w-3", "productId": "ridgeline-ascent-38", "quantity": -1})
    assert result["output"]["status"] == "REJECTED"
    assert result["output"]["reason"] == "Invalid order information"


def test_workflow_payment_failure_is_reported(run):
    result = run({"orderId": "w-4", "productId": "ridgeline-ascent-38", "quantity": 1,
                  "paymentShouldFail": True})
    assert result["output"]["status"] == "FAILED"
    assert result["output"]["reason"] == "Simulated payment failure"


def test_workflow_stock_race_at_confirm_is_reported_as_insufficient(handlers, seeded):
    """Stock drops between check-inventory and confirm-order: the catch reports it."""
    original_payment = handlers["simulate-payment"]

    def payment_then_someone_buys(event, context):
        seeded.Table(TABLES["INVENTORY_TABLE"]).update_item(
            Key={"productID": "ridgeline-day-loop-22"},
            UpdateExpression="SET #s = :zero",
            ExpressionAttributeNames={"#s": "stock"},
            ExpressionAttributeValues={":zero": Decimal(0)},
        )
        return original_payment(event, context)

    patched = {**handlers, "simulate-payment": payment_then_someone_buys}
    result = workflow_runner.run(
        workflow_runner.load_definition(), patched,
        {"orderId": "w-5", "productId": "ridgeline-day-loop-22", "quantity": 1},
    )
    assert result["output"]["status"] == "FAILED"
    assert result["output"]["reason"] == "Insufficient inventory"
    assert order(seeded, "w-5")["status"] == "FAILED"


def test_workflow_still_confirms_when_notification_fails(handlers, seeded):
    def broken_notify(event, context):
        raise RuntimeError("SNS down")

    patched = {**handlers, "send-notificatioin": broken_notify}
    result = workflow_runner.run(
        workflow_runner.load_definition(), patched,
        {"orderId": "w-6", "productId": "ridgeline-ascent-38", "quantity": 1},
    )
    assert result["status"] == "SUCCEEDED"
    assert result["output"]["status"] == "CONFIRMED"


def test_definition_uses_every_substitution_once_per_task():
    definition = workflow_runner.load_definition()
    resources = {s["Resource"] for s in definition["States"].values() if s["Type"] == "Task"}
    assert resources == {"${%s}" % key for key in workflow_runner.SUBSTITUTIONS}


# ------------------------------------------------------------------ transaction conflicts

def _cancelled(*codes):
    from botocore.exceptions import ClientError

    return ClientError(
        {
            "Error": {"Code": "TransactionCanceledException", "Message": "Transaction cancelled"},
            "CancellationReasons": [{"Code": code} for code in codes],
        },
        "TransactWriteItems",
    )


class _FailingClient:
    def __init__(self, error):
        self.error = error

    def transact_write_items(self, **kwargs):
        raise self.error


CONFIRM_INPUT = {"orderId": "c-1", "productId": "ridgeline-ascent-38", "quantity": 1,
                 "paymentSuccessful": True}


def test_confirm_order_marks_conflicts_as_retryable(load_lambda, seeded, monkeypatch):
    module = load_lambda("confirm-order")
    monkeypatch.setattr(module, "dynamodb", _FailingClient(_cancelled("None", "TransactionConflict")))
    with pytest.raises(module.TransactionConflict):
        module.lambda_handler(CONFIRM_INPUT, None)


def test_confirm_order_keeps_condition_failures_as_cancelled(load_lambda, seeded, monkeypatch):
    module = load_lambda("confirm-order")
    error = _cancelled("ConditionalCheckFailed", "TransactionConflict")
    monkeypatch.setattr(module, "dynamodb", _FailingClient(error))
    with pytest.raises(ClientError) as raised:
        module.lambda_handler(CONFIRM_INPUT, None)
    assert raised.value is error


def test_workflow_retries_a_transaction_conflict(handlers, seeded):
    calls = {"n": 0}
    confirm = handlers["confirm-order"]

    class TransactionConflict(Exception):
        pass

    def flaky_confirm(event, context):
        calls["n"] += 1
        if calls["n"] < 3:
            raise TransactionConflict("busy")
        return confirm(event, context)

    patched = {**handlers, "confirm-order": flaky_confirm}
    result = workflow_runner.run(
        workflow_runner.load_definition(), patched,
        {"orderId": "w-7", "productId": "ridgeline-ascent-38", "quantity": 1},
    )
    assert calls["n"] == 3
    assert result["output"]["status"] == "CONFIRMED"


def test_workflow_gives_up_after_repeated_conflicts(handlers, seeded):
    class TransactionConflict(Exception):
        pass

    def always_conflict(event, context):
        raise TransactionConflict("busy")

    patched = {**handlers, "confirm-order": always_conflict}
    result = workflow_runner.run(
        workflow_runner.load_definition(), patched,
        {"orderId": "w-8", "productId": "ridgeline-ascent-38", "quantity": 1},
    )
    assert result["output"]["status"] == "FAILED"
    assert result["output"]["reason"] == "Order could not be confirmed"


def test_workflow_marks_order_failed_when_a_middle_task_crashes(handlers, seeded):
    def broken_inventory(event, context):
        raise RuntimeError("DynamoDB throttled")

    patched = {**handlers, "check-inventory": broken_inventory}
    result = workflow_runner.run(
        workflow_runner.load_definition(), patched,
        {"orderId": "w-9", "productId": "ridgeline-ascent-38", "quantity": 1},
    )
    assert result["output"]["status"] == "FAILED"
    assert result["output"]["reason"] == "Order could not be processed"
    assert order(seeded, "w-9")["status"] == "FAILED"


# ------------------------------------------------------------------ notification email

def test_notification_message_lists_order_details(load_lambda):
    notify = load_lambda("send-notificatioin")
    message = notify.build_message(
        {"orderId": "o-9", "checkoutId": "SB-9", "status": "CONFIRMED", "reason": ""},
        {"productId": "ridgeline-ascent-38", "productName": "Ascent 38 pack", "quantity": 2,
         "unitPriceCents": 18900, "userId": "user-123"},
    )
    assert message.splitlines() == [
        "Order ID: o-9",
        "Checkout ID: SB-9",
        "Order Status: CONFIRMED",
        "Details: Order processing completed",
        "Product: Ascent 38 pack (ridgeline-ascent-38)",
        "Quantity: 2",
        "Unit price: $189.00",
        "Shopper ID: user-123",
    ]


def test_notification_message_marks_unknown_details(load_lambda):
    notify = load_lambda("send-notificatioin")
    message = notify.build_message({"orderId": "o-10", "status": "REJECTED",
                                    "reason": "Invalid order information"}, {})
    assert "Product: n/a" in message
    assert "Quantity: n/a" in message
    assert "Unit price: n/a" in message
    assert "Shopper ID: n/a" in message


def test_failed_order_email_still_has_product_details(handlers, seeded, monkeypatch):
    sent = []
    notify = handlers["send-notificatioin"].__globals__
    monkeypatch.setattr(notify["sns"], "publish", lambda **kw: sent.append(kw) or {"MessageId": "m"})
    definition = workflow_runner.load_definition()
    workflow_runner.run(definition, handlers, {
        "orderId": "w-mail", "productId": "ridgeline-day-loop-22", "quantity": 99,
        "userId": "user-7", "checkoutId": "SB-M"})
    body = sent[-1]["Message"]
    assert "Order Status: FAILED" in body
    assert "Details: Insufficient inventory" in body
    assert "(ridgeline-day-loop-22)" in body
    assert "Quantity: 99" in body
    assert "Shopper ID: user-7" in body
