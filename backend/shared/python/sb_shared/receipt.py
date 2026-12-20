"""The purchase receipt emailed after a checkout: what was bought and what it cost.

SNS delivers email as plain text, so the receipt is laid out with spaces: item
names on their own line and every amount right-aligned to the rule width.
"""

from datetime import datetime
from typing import Any

STORE_NAME = "Rinjani"
RULE = "-" * 56
LABEL_WIDTH = 15


def money(cents: int) -> str:
    return f"${cents / 100:,.2f}"


def _row(left: str, right: str) -> str:
    """left and right on one line, right-aligned to the rule width."""
    gap = max(1, len(RULE) - len(left) - len(right))
    return f"{left}{' ' * gap}{right}"


def _field(label: str, value: str) -> str:
    return f"{label + ':':<{LABEL_WIDTH}}{value}"


def _item_name(line: dict[str, Any]) -> str:
    brand = f" ({line['brandName']})" if line.get("brandName") else ""
    return f"{line['name']}{brand}"


def _date(issued_at: datetime) -> str:
    return f"{issued_at.day} {issued_at:%B %Y, %H:%M} UTC"


def _purchased(bought: list[dict[str, Any]], total: int) -> list[str]:
    count = sum(l["quantity"] for l in bought)
    noun = "item" if count == 1 else "items"
    rows = ["Items purchased", RULE]
    for line in bought:
        unit = line["unitPriceCents"]
        rows += [
            _item_name(line),
            _row(f"  Qty {line['quantity']} x {money(unit)}", money(unit * line["quantity"])),
        ]
    return rows + [RULE, _row(f"Subtotal ({count} {noun})", money(total))]


def _unavailable(missed: list[dict[str, Any]]) -> list[str]:
    rows = ["", "Items not purchased", RULE]
    for line in missed:
        reason = line.get("reason") or line["status"].lower()
        rows += [_item_name(line), f"  Qty {line['quantity']}, not available: {reason}"]
    return rows + [RULE, "You were not charged for the items above."]


def build_receipt(result: dict[str, Any], customer: str, issued_at: datetime) -> tuple[str, str]:
    """(subject, body) for a checkout result as returned by the checkout Lambda."""
    order = result["checkoutId"]
    bought = [l for l in result["lines"] if l["status"] == "CONFIRMED"]
    missed = [l for l in result["lines"] if l["status"] != "CONFIRMED"]
    total = result["totalCents"]

    body = [
        STORE_NAME,
        "Order receipt",
        "",
        "Thank you for shopping with us. Here are the details of your order."
        if bought else "We could not complete your order. Details are below.",
        "",
        _field("Order number", order),
        _field("Order date", _date(issued_at)),
        _field("Customer", customer),
        "",
    ]
    body += _purchased(bought, total) if bought else ["No items were purchased, and you were not charged."]
    if missed:
        body += _unavailable(missed)
    body += [
        "",
        _row("Total paid", money(total)),
        _row("Payment", "Simulated (demo store)"),
        "",
        "You can view this order at any time under My orders.",
        f"Thank you for choosing {STORE_NAME}.",
    ]

    subject = (f"Your {STORE_NAME} receipt for order {order}" if bought
               else f"Your {STORE_NAME} order {order} could not be completed")
    return subject, "\n".join(body)
