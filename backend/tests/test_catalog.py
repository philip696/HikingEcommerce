"""list-brands, get-brand, list-products, get-product."""

import pytest

from conftest import api_event, parse


@pytest.fixture
def api(seeded, load_lambda):
    return {name: load_lambda(name).lambda_handler for name in
            ("list-brands", "get-brand", "list-products", "get-product")}


def call(api, name, **kwargs):
    return parse(api[name](api_event(**kwargs), None))


def ids(page):
    return [p["productID"] for p in page["items"]]


def test_list_brands_sorted_with_logo_urls(api):
    status, body = call(api, "list-brands")
    assert status == 200
    names = [b["name"] for b in body["brands"]]
    assert names == sorted(names, key=str.lower)
    assert len(names) == 5
    assert body["brands"][0]["logoUrl"].startswith("https://images.test/brands/")
    counts = {b["slug"]: b["productCount"] for b in body["brands"]}
    assert counts == {"basalt": 2, "fernhollow": 3, "kettle-peak": 2, "northfold": 2, "ridgeline": 3}


def test_get_brand_returns_brand_products_and_count(api):
    status, body = call(api, "get-brand", path={"slug": "ridgeline"}, query={"pageSize": "2"})
    assert status == 200
    assert body["brand"]["name"] == "Ridgeline Works"
    assert body["productCount"] == 3
    assert body["products"]["total"] == 3
    assert body["products"]["totalPages"] == 2
    assert len(body["products"]["items"]) == 2


def test_get_brand_sorts_and_filters(api):
    _, body = call(api, "get-brand", path={"slug": "ridgeline"},
                   query={"sort": "price-asc", "maxPrice": "20000"})
    assert ids(body["products"]) == ["ridgeline-day-loop-22", "ridgeline-ascent-38"]


def test_get_brand_unknown_is_404(api):
    status, body = call(api, "get-brand", path={"slug": "nobody"})
    assert status == 404
    assert "could not find" in body["error"]


def test_list_products_text_search_ranks_name_matches(api):
    _, body = call(api, "list-products", query={"q": "pack"})
    found = ids(body["products"])
    # Name matches rank above a description-only match ("Packs into its own pocket").
    assert set(found[:3]) == {"ridgeline-ascent-38", "ridgeline-traverse-55", "ridgeline-day-loop-22"}
    assert found[3:] == ["fernhollow-drift-shell"]


def test_list_products_search_matches_brand_name(api):
    _, body = call(api, "list-products", query={"q": "northfold"})
    assert set(ids(body["products"])) == {"northfold-ridge-2", "northfold-lark-1"}


def test_list_products_search_requires_every_term(api):
    _, body = call(api, "list-products", query={"q": "titanium tent"})
    assert ids(body["products"]) == []
    _, body = call(api, "list-products", query={"q": "titanium stove"})
    assert ids(body["products"]) == ["kettle-peak-ti-pot-750"]


def test_list_products_filters_by_brand_category_and_price(api):
    _, body = call(api, "list-products", query={"brand": "fernhollow", "category": "apparel",
                                                "minPrice": "9000"})
    assert set(ids(body["products"])) == {"fernhollow-drift-shell", "fernhollow-canopy-fleece"}


def test_list_products_sort_price_desc_and_pagination(api):
    _, first = call(api, "list-products", query={"sort": "price-desc", "pageSize": "5"})
    _, second = call(api, "list-products", query={"sort": "price-desc", "pageSize": "5", "page": "2"})
    assert first["products"]["total"] == 12
    assert ids(first["products"])[0] == "northfold-ridge-2"
    assert not set(ids(first["products"])) & set(ids(second["products"]))


def test_list_products_returns_category_facets(api):
    _, body = call(api, "list-products")
    assert {c["name"] for c in body["categories"]} == {
        "Apparel", "Backpacks", "Cooking", "Footwear", "Shelter"}


@pytest.mark.parametrize("query,message", [
    ({"sort": "random"}, "sort must be one of"),
    ({"minPrice": "abc"}, "minPrice must be a whole number"),
    ({"minPrice": "500", "maxPrice": "100"}, "minPrice must not be greater"),
    ({"pageSize": "500"}, "pageSize must be between"),
    ({"q": "x" * 101}, "100 characters"),
])
def test_list_products_validates_query(api, query, message):
    status, body = call(api, "list-products", query=query)
    assert status == 400
    assert message in body["error"]


def test_list_products_unknown_brand_is_404(api):
    status, _ = call(api, "list-products", query={"brand": "nobody"})
    assert status == 404


def test_get_product_includes_brand_stock_and_more_from_brand(api):
    status, body = call(api, "get-product", path={"productId": "ridgeline-ascent-38"})
    assert status == 200
    assert body["product"]["stock"] == 14
    assert body["product"]["priceCents"] == 18900
    assert body["brand"]["slug"] == "ridgeline"
    more = [p["productID"] for p in body["moreFromBrand"]]
    assert "ridgeline-ascent-38" not in more
    assert set(more) == {"ridgeline-traverse-55", "ridgeline-day-loop-22"}


def test_get_product_missing_is_404(api):
    status, _ = call(api, "get-product", path={"productId": "nope"})
    assert status == 404


def test_get_product_missing_path_param_is_400(api):
    status, _ = call(api, "get-product", path=None)
    assert status == 400
