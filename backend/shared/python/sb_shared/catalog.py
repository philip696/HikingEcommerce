"""Catalog reads shared by list-products, get-brand, get-product and the cart.

The catalog is small (hundreds of products), so listing scans or queries the
whole set once and filters, sorts and pages in memory. That keeps text search
and multi-field sorting simple without a search service.
"""

import os
from decimal import Decimal
from typing import Any, Iterable

import boto3
from boto3.dynamodb.conditions import Key

from sb_shared.http import ApiError, int_param

SORTS = ("relevance", "price-asc", "price-desc", "rating")
MAX_PAGE_SIZE = 48
BRAND_INDEX = "byBrand"
SLUG_INDEX = "bySlug"

_dynamodb = boto3.resource("dynamodb")


def inventory_table() -> Any:
    return _dynamodb.Table(os.environ["INVENTORY_TABLE"])


def brands_table() -> Any:
    return _dynamodb.Table(os.environ["BRANDS_TABLE"])


def _drain(call: Any, **kwargs: Any) -> list[dict]:
    items: list[dict] = []
    while True:
        page = call(**kwargs)
        items.extend(page.get("Items", []))
        last = page.get("LastEvaluatedKey")
        if not last:
            return items
        kwargs = {**kwargs, "ExclusiveStartKey": last}


def public_product(item: dict) -> dict:
    return {
        "productID": item["productID"],
        "name": item.get("name", "Unnamed product"),
        "brandId": item.get("brandId", ""),
        "category": item.get("category", "Other"),
        "priceCents": int(item.get("priceCents", 0)),
        "description": item.get("description", ""),
        "specs": item.get("specs", {}),
        "images": list(item.get("images", [])),
        "avgRating": float(item.get("avgRating", Decimal("0"))),
        "reviewCount": int(item.get("reviewCount", 0)),
        "stock": int(item.get("stock", 0)),
    }


def public_brand(item: dict) -> dict:
    return {
        "brandId": item["brandId"],
        "name": item.get("name", ""),
        "slug": item.get("slug", ""),
        "logoUrl": item.get("logoUrl") or None,
        "blurb": item.get("blurb", ""),
    }


def load_brands() -> list[dict]:
    brands = [public_brand(b) for b in _drain(brands_table().scan)]
    return sorted(brands, key=lambda b: b["name"].lower())


def brand_by_slug(slug: str) -> dict | None:
    items = _drain(
        brands_table().query,
        IndexName=SLUG_INDEX,
        KeyConditionExpression=Key("slug").eq(slug),
    )
    return public_brand(items[0]) if items else None


def brand_by_id(brand_id: str) -> dict | None:
    if not brand_id:
        return None
    item = brands_table().get_item(Key={"brandId": brand_id}).get("Item")
    return public_brand(item) if item else None


def load_products(brand_id: str | None = None) -> list[dict]:
    table = inventory_table()
    if brand_id:
        items = _drain(
            table.query,
            IndexName=BRAND_INDEX,
            KeyConditionExpression=Key("brandId").eq(brand_id),
        )
    else:
        items = _drain(table.scan)
    # Rows without a name are bare inventory rows, not catalog products.
    return [public_product(i) for i in items if i.get("name")]


def get_product(product_id: str) -> dict | None:
    item = inventory_table().get_item(Key={"productID": product_id}).get("Item")
    return public_product(item) if item and item.get("name") else None


def batch_products(product_ids: Iterable[str]) -> dict[str, dict]:
    ids = list(dict.fromkeys(product_ids))
    found: dict[str, dict] = {}
    name = os.environ["INVENTORY_TABLE"]
    for start in range(0, len(ids), 100):
        request = {name: {"Keys": [{"productID": pid} for pid in ids[start:start + 100]]}}
        while request:
            result = _dynamodb.batch_get_item(RequestItems=request)
            for item in result.get("Responses", {}).get(name, []):
                if item.get("name"):
                    found[item["productID"]] = public_product(item)
            request = result.get("UnprocessedKeys") or None
    return found


def _score(product: dict, terms: list[str], brand_name: str) -> int:
    score = 0
    name = product["name"].lower()
    category = product["category"].lower()
    description = product["description"].lower()
    brand = brand_name.lower()
    for term in terms:
        hit = 0
        if term in name:
            hit += 3
        if term in brand:
            hit += 2
        if term in category:
            hit += 2
        if term in description:
            hit += 1
        if hit == 0:
            return 0
        score += hit
    return score


def search(
    products: list[dict],
    brand_names: dict[str, str],
    *,
    text: str = "",
    category: str | None = None,
    min_price: int | None = None,
    max_price: int | None = None,
    sort: str = "relevance",
) -> list[dict]:
    terms = [t for t in text.lower().split() if t][:8]
    scored: list[tuple[int, dict]] = []
    for product in products:
        if category and product["category"].lower() != category.lower():
            continue
        if min_price is not None and product["priceCents"] < min_price:
            continue
        if max_price is not None and product["priceCents"] > max_price:
            continue
        score = _score(product, terms, brand_names.get(product["brandId"], "")) if terms else 1
        if score:
            scored.append((score, product))

    def popularity(entry: tuple[int, dict]) -> tuple:
        score, p = entry
        return (-score, -p["reviewCount"], -p["avgRating"], p["name"].lower())

    if sort == "price-asc":
        scored.sort(key=lambda e: (e[1]["priceCents"], e[1]["name"].lower()))
    elif sort == "price-desc":
        scored.sort(key=lambda e: (-e[1]["priceCents"], e[1]["name"].lower()))
    elif sort == "rating":
        scored.sort(key=lambda e: (-e[1]["avgRating"], -e[1]["reviewCount"], e[1]["name"].lower()))
    else:
        scored.sort(key=popularity)
    return [p for _, p in scored]


def category_facets(products: list[dict]) -> list[dict]:
    counts: dict[str, int] = {}
    for product in products:
        counts[product["category"]] = counts.get(product["category"], 0) + 1
    return [{"name": name, "count": counts[name]} for name in sorted(counts)]


def paginate(items: list[dict], page: int, page_size: int) -> dict:
    start = (page - 1) * page_size
    return {
        "items": items[start:start + page_size],
        "page": page,
        "pageSize": page_size,
        "total": len(items),
        "totalPages": max(1, -(-len(items) // page_size)),
    }


def list_params(params: dict) -> dict:
    """Validate the shared listing query parameters."""
    sort = params.get("sort") or "relevance"
    if sort not in SORTS:
        raise ApiError(400, f"sort must be one of: {', '.join(SORTS)}.")
    min_price = int_param(params, "minPrice", None, 0, 10_000_000)
    max_price = int_param(params, "maxPrice", None, 0, 10_000_000)
    if min_price is not None and max_price is not None and min_price > max_price:
        raise ApiError(400, "minPrice must not be greater than maxPrice.")
    category = (params.get("category") or "").strip() or None
    if category and len(category) > 60:
        raise ApiError(400, "category is too long.")
    text = (params.get("q") or "").strip()
    if len(text) > 100:
        raise ApiError(400, "Search text must be 100 characters or fewer.")
    return {
        "text": text,
        "category": category,
        "min_price": min_price,
        "max_price": max_price,
        "sort": sort,
        "page": int_param(params, "page", 1, 1, 10_000),
        "page_size": int_param(params, "pageSize", 12, 1, MAX_PAGE_SIZE),
    }
