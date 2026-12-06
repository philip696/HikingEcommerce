
from sb_shared.catalog import brand_by_id, get_product, load_products
from sb_shared.http import ApiError, handler, path_param, response

MORE_FROM_BRAND = 4


@handler
def lambda_handler(event: dict) -> dict:
    product_id = path_param(event, "productId")
    product = get_product(product_id)
    if not product:
        raise ApiError(404, "We could not find that product. It may have been removed.")

    brand = brand_by_id(product["brandId"])
    siblings = [
        p for p in load_products(product["brandId"]) if p["productID"] != product_id
    ] if product["brandId"] else []
    siblings.sort(key=lambda p: (-p["reviewCount"], -p["avgRating"], p["name"].lower()))

    return response(200, {
        "product": product,
        "brand": brand,
        "moreFromBrand": siblings[:MORE_FROM_BRAND],
    })
