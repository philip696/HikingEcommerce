
from sb_shared.catalog import (
    brand_by_slug,
    category_facets,
    list_params,
    load_brands,
    load_products,
    paginate,
    search,
)
from sb_shared.http import ApiError, handler, query, response


@handler
def lambda_handler(event: dict) -> dict:
    raw = query(event)
    params = list_params(raw)

    brands = load_brands()
    brand_names = {b["brandId"]: b["name"] for b in brands}

    brand_slug = (raw.get("brand") or "").strip().lower()
    brand_id = None
    if brand_slug:
        brand = brand_by_slug(brand_slug)
        if not brand:
            raise ApiError(404, "We could not find that brand. Check the link or browse all brands.")
        brand_id = brand["brandId"]

    products = load_products(brand_id)
    matches = search(
        products,
        brand_names,
        text=params["text"],
        category=params["category"],
        min_price=params["min_price"],
        max_price=params["max_price"],
        sort=params["sort"],
    )
    return response(200, {
        "categories": category_facets(products),
        "brands": brands,
        "products": paginate(matches, params["page"], params["page_size"]),
    })
