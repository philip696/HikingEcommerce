
import base64
import json
import logging
import os
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Callable

import boto3
from botocore.config import Config

from sb_shared.cart import acquire_checkout_lock, read_cart, release_checkout_lock
from sb_shared.catalog import batch_products, load_brands
from sb_shared.http import ApiError, claims, handler, response, user_id
from sb_shared.receipt import build_receipt

logger = logging.getLogger()

STATE_MACHINE_ARN = os.environ["STATE_MACHINE_ARN"]
ORDERS_TABLE = os.environ["ORDERS_TABLE"]
CARTS_TABLE = os.environ["CARTS_TABLE"]
# Order notifications topic; the purchase receipt goes to the same subscribers.
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")
MAX_PARALLEL = 10
FALLBACK_REASON = "Order could not be processed"
FINAL_STATUSES = ("CONFIRMED", "FAILED", "REJECTED")
# Longer than the Lambda timeout, so a crashed run cannot block the next checkout for long.
LOCK_SECONDS = 60

# No SDK retries: a retried StartSyncExecution would run the same order twice.
# The read timeout stays under the 28 s Lambda timeout.
sfn = boto3.client(
    "stepfunctions",
    config=Config(read_timeout=20, connect_timeout=3, retries={"max_attempts": 1, "mode": "standard"}),
)
# Low-level client: safe to share between the worker threads.
dynamodb = boto3.client("dynamodb")
sns = boto3.client("sns")


def new_checkout_id() -> str:
    # 8 characters of base32: short enough to read out, unique enough for a demo.
    return "SB-" + base64.b32encode(secrets.token_bytes(5)).decode("ascii")


def start_sync(order_input: dict) -> dict:
    """Run one workflow execution and return {status, output} from Step Functions."""
    result = sfn.start_sync_execution(
        stateMachineArn=STATE_MACHINE_ARN,
        name=order_input["orderId"],
        input=json.dumps(order_input),
    )
    output = json.loads(result["output"]) if result.get("output") else {}
    return {"status": result.get("status", "FAILED"), "output": output}


# The local dev server swaps this for an in-process workflow runner.
run_execution: Callable[[dict], dict] = start_sync


def _stored_order(order_id: str) -> dict:
    item = dynamodb.get_item(
        TableName=ORDERS_TABLE, Key={"orderID": {"S": order_id}}, ConsistentRead=True
    ).get("Item") or {}
    return {
        "status": item.get("status", {}).get("S"),
        "reason": item.get("failureReason", {}).get("S"),
        "unitPriceCents": int(item["unitPriceCents"]["N"]) if "unitPriceCents" in item else None,
        "name": item.get("productName", {}).get("S"),
    }


def _remove_from_cart(uid: str, product_id: str) -> None:
    try:
        dynamodb.delete_item(
            TableName=CARTS_TABLE, Key={"userId": {"S": uid}, "productID": {"S": product_id}}
        )
    except Exception:
        # The order is confirmed either way; a leftover cart line is visible and removable.
        logger.exception("Could not remove %s from the cart of %s", product_id, uid)


def _run_line(order_input: dict) -> dict:
    """Run one line and settle it: final status, reason, and the stored order data."""
    status = reason = None
    try:
        result = run_execution(order_input)
        output = result.get("output") or {}
        if result.get("status") == "SUCCEEDED" and output.get("status") in FINAL_STATUSES:
            status, reason = output["status"], output.get("reason") or None
        else:
            logger.error("Workflow ended without a final status: %s", json.dumps(result, default=str))
    except Exception:
        logger.exception("Workflow call failed for %s", order_input["orderId"])

    stored = {"status": None, "reason": None, "unitPriceCents": None, "name": None}
    try:
        stored = _stored_order(order_input["orderId"])
    except Exception:
        logger.exception("Could not read order %s", order_input["orderId"])

    if status is None:
        # No answer from the workflow: trust only what the order record says.
        if stored["status"] == "CONFIRMED":
            status, reason = "CONFIRMED", None
        else:
            status, reason = "FAILED", stored["reason"] or FALLBACK_REASON

    if status == "CONFIRMED":
        # Remove it now, so a later failure in this request cannot leave a paid line in the cart.
        _remove_from_cart(order_input["userId"], order_input["productId"])
    return {"status": status, "reason": reason, "stored": stored}


def _catalog(product_ids: list[str]) -> tuple[dict, dict]:
    """Names and brands for the response. Best effort: the orders are already settled."""
    try:
        products = batch_products(product_ids)
    except Exception:
        logger.exception("Could not load products for the checkout response")
        products = {}
    try:
        brand_names = {b["brandId"]: b["name"] for b in load_brands()}
    except Exception:
        logger.exception("Could not load brands for the checkout response")
        brand_names = {}
    return products, brand_names


def _checkout(uid: str) -> dict:
    cart = read_cart(uid)
    if not cart:
        raise ApiError(409, "Your cart is empty. Add a product before checking out.")

    checkout_id = new_checkout_id()
    inputs = [
        {
            "orderId": f"{checkout_id}-{index + 1}",
            "productId": line["productID"],
            "quantity": int(line["quantity"]),
            "userId": uid,
            "checkoutId": checkout_id,
        }
        for index, line in enumerate(cart)
    ]

    with ThreadPoolExecutor(max_workers=min(MAX_PARALLEL, len(inputs))) as pool:
        outcomes = list(pool.map(_run_line, inputs))

    products, brand_names = _catalog([i["productId"] for i in inputs])
    lines: list[dict[str, Any]] = []
    total = 0
    for order_input, outcome in zip(inputs, outcomes):
        status, reason, stored = outcome["status"], outcome["reason"], outcome["stored"]
        product = products.get(order_input["productId"])
        # The price charged is the one create-order stored, not today's catalog price.
        unit = stored["unitPriceCents"]
        if unit is None:
            unit = product["priceCents"] if product else 0
        if status == "CONFIRMED":
            total += unit * order_input["quantity"]
        lines.append({
            "orderId": order_input["orderId"],
            "productID": order_input["productId"],
            "name": stored["name"] or (product["name"] if product else "Unavailable product"),
            "brandName": brand_names.get(product["brandId"], "") if product else "",
            "quantity": order_input["quantity"],
            "unitPriceCents": unit,
            "status": status,
            **({"reason": reason} if reason and status != "CONFIRMED" else {}),
        })
    return {"checkoutId": checkout_id, "lines": lines, "totalCents": total}


def _customer(event: dict, uid: str) -> tuple[str, str]:
    """(how the receipt names the shopper, their lowercased email or "")."""
    token = claims(event)
    email = str(token.get("email") or "").strip().lower()
    name = str(token.get("name") or "").strip()
    if name and email:
        return f"{name} <{email}>", email
    return email or uid, email


def send_receipt(result: dict, customer: str, email: str) -> None:
    """Email the receipt to the ops subscribers and to the shopper.

    One publish reaches both: ops subscriptions have no filter, and the
    shopper's own subscription (made at sign-up) only accepts messages whose
    "shopper" attribute is their email. Best effort: a failed email never
    fails the checkout.
    """
    if not SNS_TOPIC_ARN:
        return
    try:
        subject, body = build_receipt(result, customer, datetime.now(timezone.utc))
        extra = {"MessageAttributes": {"shopper": {"DataType": "String", "StringValue": email}}} if email else {}
        sns.publish(TopicArn=SNS_TOPIC_ARN, Subject=subject[:100], Message=body, **extra)
    except Exception:  # noqa: BLE001 - the purchase already happened
        logger.exception("Could not send the receipt for %s", result.get("checkoutId"))


@handler
def lambda_handler(event: dict) -> dict:
    uid = user_id(event)
    if not acquire_checkout_lock(uid, LOCK_SECONDS):
        raise ApiError(409, "Your cart is already being checked out. Wait a moment, then check My orders.")
    try:
        result = _checkout(uid)
        send_receipt(result, *_customer(event, uid))
        return response(200, result)
    finally:
        release_checkout_lock(uid)
