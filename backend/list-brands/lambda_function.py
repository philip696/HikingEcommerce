
from sb_shared.catalog import load_brands, load_products
from sb_shared.http import handler, response


@handler
def lambda_handler(event: dict) -> dict:
    counts: dict[str, int] = {}
    for product in load_products():
        counts[product["brandId"]] = counts.get(product["brandId"], 0) + 1
    brands = [{**brand, "productCount": counts.get(brand["brandId"], 0)} for brand in load_brands()]
    return response(200, {"brands": brands})
