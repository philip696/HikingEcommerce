"""Read a product catalog from CSV into the seed loader's product and brand shape.

Required columns (case, spaces and underscores do not matter):
    Product_ID, Category, Product_Name, Brand, Price_USD
Optional columns:
    Stock, Description, Image_URLs (several URLs separated by "|")

Brands are created from the Brand column. A brand name repeated at the start
of a product name ("Gregory Baltoro 65") is dropped, because the store already
shows the brand above the name.
"""

import csv
import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path

REQUIRED = {
    "productid": "Product_ID",
    "category": "Category",
    "productname": "Product_Name",
    "brand": "Brand",
    "priceusd": "Price_USD",
}
OPTIONAL = {"stock", "description", "imageurls", "imageurl", "images"}


class CsvError(ValueError):
    pass


def header_key(header: str) -> str:
    return re.sub(r"[\s_\-]+", "", header.strip().lower())


def slugify(name: str) -> str:
    cleaned = re.sub(r"['’.]", "", name.lower())
    return re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")


def _squash(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def strip_brand_prefix(name: str, brand: str) -> str:
    """'Gregory Baltoro 65' -> 'Baltoro 65'; 'FireMaple Blade 2' (brand Fire-Maple) -> 'Blade 2'."""
    words = name.split()
    target = _squash(brand)
    for count in range(1, min(len(words), 4)):
        if _squash(" ".join(words[:count])) == target:
            rest = " ".join(words[count:]).strip()
            return rest or name
    return name


def _price_cents(raw: str) -> int | None:
    try:
        value = Decimal(raw.strip().lstrip("$").replace(",", ""))
    except (InvalidOperation, AttributeError):
        return None
    if not value.is_finite():
        return None
    return int((value * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def read_csv(path: Path, default_stock: int) -> tuple[list[dict], list[dict]]:
    """Return (products, brands). Raises CsvError listing every bad row."""
    try:
        with path.open(newline="", encoding="utf-8-sig") as handle:
            rows = list(csv.reader(handle))
    except OSError as err:
        raise CsvError(f"Could not read {path}: {err}") from err
    if not rows:
        raise CsvError(f"{path} is empty.")

    columns = {header_key(h): i for i, h in enumerate(rows[0])}
    missing = [label for key, label in REQUIRED.items() if key not in columns]
    if missing:
        raise CsvError(f"{path.name} is missing column: {', '.join(missing)}")

    def cell(row: list[str], key: str) -> str:
        index = columns.get(key)
        return row[index].strip() if index is not None and index < len(row) else ""

    image_key = next((k for k in ("imageurls", "imageurl", "images") if k in columns), None)
    problems: list[str] = []
    products: list[dict] = []
    brands: dict[str, dict] = {}
    seen: set[str] = set()

    for line, row in enumerate(rows[1:], start=2):
        if not any(c.strip() for c in row):
            continue
        product_id = cell(row, "productid")
        name = cell(row, "productname")
        brand = cell(row, "brand")
        category = cell(row, "category")
        price = _price_cents(cell(row, "priceusd"))
        row_problems = []
        for value, label in ((product_id, "Product_ID"), (name, "Product_Name"),
                             (brand, "Brand"), (category, "Category")):
            if not value:
                row_problems.append(f"line {line}: {label} is required")
        if price is None:
            row_problems.append(f"line {line}: Price_USD must be a number")
        elif price < 0:
            row_problems.append(f"line {line}: Price_USD must be a number of 0 or more")
        stock = default_stock
        if cell(row, "stock"):
            try:
                stock = int(cell(row, "stock"))
                if stock < 0:
                    raise ValueError
            except ValueError:
                row_problems.append(f"line {line}: Stock must be a whole number of 0 or more")
        if product_id and product_id in seen:
            row_problems.append(f"line {line}: duplicate Product_ID {product_id}")
        seen.add(product_id)
        if brand and not slugify(brand):
            row_problems.append(f"line {line}: Brand needs at least one letter or digit")
        if row_problems:
            problems.extend(row_problems)
            continue

        slug = slugify(brand)
        brand_id = f"brand-{slug}"
        brands.setdefault(brand_id, {"brandId": brand_id, "name": brand, "slug": slug, "blurb": ""})
        images = [u.strip() for u in cell(row, image_key).split("|") if u.strip()] if image_key else []
        products.append({
            "productID": product_id,
            "name": strip_brand_prefix(name, brand),
            "brandId": brand_id,
            "category": category,
            "priceCents": price,
            "stock": stock,
            "description": cell(row, "description"),
            "specs": {},
            "images": images,
        })

    if problems:
        raise CsvError(f"{path.name} has problems:\n  " + "\n  ".join(problems))
    return products, list(brands.values())
