
from sb_shared.http import handler, int_param, path_param, query, response
from sb_shared.reviews import product_reviews, public_review, summarize


@handler
def lambda_handler(event: dict) -> dict:
    product_id = path_param(event, "productId")
    limit = int_param(query(event), "limit", 50, 1, 200)

    items = product_reviews(product_id)
    average, count = summarize(items)
    reviews = sorted((public_review(i) for i in items), key=lambda r: r["createdAt"], reverse=True)
    return response(200, {
        "reviews": reviews[:limit],
        "avgRating": float(average),
        "reviewCount": count,
    })
