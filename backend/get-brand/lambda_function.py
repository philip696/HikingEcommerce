
from sb_shared.catalog import (
    brand_by_slug,
    category_facets,
    list_params,
    load_products,
    paginate,
    search,
)
from sb_shared.http import ApiError, handler, path_param, query, response


@handler
def lambda_handler(event: dict) -> dict:
    slug = path_param(event, "slug").lower()
    params = list_params(query(event))

    brand = brand_by_slug(slug)
    if not brand:
        raise ApiError(404, "We could not find that brand. Check the link or browse all brands.")

    products = load_products(brand["brandId"])
    matches = search(
        products,
        {brand["brandId"]: brand["name"]},
        text=params["text"],
        category=params["category"],
        min_price=params["min_price"],
        max_price=params["max_price"],
        sort=params["sort"],
    )
    return response(200, {
        "brand": brand,
        "productCount": len(products),
        "categories": category_facets(products),
        "products": paginate(matches, params["page"], params["page_size"]),
    })
