"""list-reviews and submit-review."""

import pytest

from conftest import OTHER_USER, TABLES, USER, api_event, parse

PRODUCT = "basalt-scree-mid"


@pytest.fixture
def reviews(seeded, load_lambda):
    return {name: load_lambda(name).lambda_handler for name in ("list-reviews", "submit-review")}


def submit(reviews, body, user=USER, claims=None, product=PRODUCT):
    return parse(reviews["submit-review"](api_event(
        route="POST /products/{productId}/reviews", path={"productId": product},
        body=body, user=user, claims=claims), None))


GOOD = {"rating": 4, "title": "Solid on scree", "body": "Stiff enough for loose rock."}


def test_submit_requires_sign_in(reviews):
    status, _ = parse(reviews["submit-review"](api_event(path={"productId": PRODUCT}, body=GOOD), None))
    assert status == 401


def test_submit_and_recalculate_summary(reviews, seeded):
    status, body = submit(reviews, GOOD, claims={"name": "Rae"})
    assert status == 201
    assert body["review"]["authorName"] == "Rae"
    submit(reviews, {**GOOD, "rating": 5}, user=OTHER_USER, claims={"email": "kim@example.com"})

    product = seeded.Table(TABLES["INVENTORY_TABLE"]).get_item(Key={"productID": PRODUCT})["Item"]
    assert float(product["avgRating"]) == 4.5
    assert int(product["reviewCount"]) == 2

    status, listing = parse(reviews["list-reviews"](api_event(path={"productId": PRODUCT}), None))
    assert status == 200
    assert listing["reviewCount"] == 2
    assert listing["avgRating"] == 4.5
    assert {r["authorName"] for r in listing["reviews"]} == {"Rae", "Switchback shopper"}


def test_one_review_per_user_per_product(reviews):
    submit(reviews, GOOD)
    status, body = submit(reviews, GOOD)
    assert status == 409
    assert body["error"] == "You already reviewed this product."


@pytest.mark.parametrize("body", [
    {**GOOD, "rating": 0},
    {**GOOD, "rating": 6},
    {**GOOD, "rating": 4.5},
    {**GOOD, "title": "  "},
    {**GOOD, "body": "x" * 2001},
])
def test_submit_validates(reviews, body):
    status, _ = submit(reviews, body)
    assert status == 400


def test_submit_for_unknown_product_is_404(reviews):
    status, _ = submit(reviews, GOOD, product="nope")
    assert status == 404


def test_list_reviews_empty(reviews):
    _, body = parse(reviews["list-reviews"](api_event(path={"productId": PRODUCT}), None))
    assert body == {"reviews": [], "avgRating": 0.0, "reviewCount": 0}


def test_public_reviews_hide_user_ids_and_emails(reviews):
    import hashlib

    submit(reviews, GOOD, claims={"email": "kim.private@example.com"})
    _, listing = parse(reviews["list-reviews"](api_event(path={"productId": PRODUCT}), None))
    review = listing["reviews"][0]
    assert "userId" not in review
    assert review["authorKey"] == hashlib.sha256(USER.encode()).hexdigest()
    assert review["authorName"] == "Switchback shopper"
