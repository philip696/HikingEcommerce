"""Load brands and products into the Switchback tables.

Usage:
    python seed/load_seed.py --stack-name switchback
    python seed/load_seed.py --stack-name switchback --products path/to/products.json --reset-stock
    python seed/load_seed.py --stack-name switchback --brands path/to/brands.json --products path/to/products.json
    (--products can be repeated; .csv files are read with seed/csv_import.py;
     the default is seed/hiking_gear_products.csv)
    (add --region if the stack is not in us-east-1)

Brands come from the Brand column of CSV files. A brands JSON file is only
needed for JSON product files, or to give a brand a blurb or a logo of its own.
A brand without a logo gets seed/logos/<slug>.png (or .svg, .jpg, .webp) when
that file exists; seed/fetch_logos.py fills that folder.

Works for any number of products. Image and logo entries can be:
  * absolute URLs (https://...), stored as given, or
  * paths relative to the JSON file, uploaded to the images bucket and
    stored as CloudFront URLs.

Re-running is safe: catalog fields are overwritten, the review summary
(avgRating, reviewCount) is kept, and stock is only set for new products
unless --reset-stock is passed.
"""

import argparse
import json
import mimetypes
import sys
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any, Callable

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from csv_import import CsvError, read_csv

REQUIRED_PRODUCT_FIELDS = ("productID", "name", "brandId", "category", "priceCents", "stock")
REQUIRED_BRAND_FIELDS = ("brandId", "name", "slug")

Uploader = Callable[[Path, str], str]

LOGO_SUFFIXES = (".png", ".svg", ".jpg", ".webp")


@dataclass(frozen=True)
class SeedResult:
    brands: int
    products_created: int
    products_updated: int
    images_missing: int = 0


class SeedError(ValueError):
    pass


def _is_url(value: str) -> bool:
    return value.startswith("https://") or value.startswith("http://")


def read_json_list(path: Path) -> list[dict]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as err:
        raise SeedError(f"Could not read {path}: {err}") from err
    if not isinstance(data, list):
        raise SeedError(f"{path} must contain a JSON list.")
    return data


DEFAULT_STOCK = 20


def read_products(path: Path, default_stock: int) -> tuple[list[dict], list[dict]]:
    """Products from a JSON list or a CSV file, plus any brands the CSV names."""
    if path.suffix.lower() == ".csv":
        try:
            return read_csv(path, default_stock)
        except CsvError as err:
            raise SeedError(str(err)) from err
    return read_json_list(path), []


def merge_brands(base: list[dict], extra: list[dict]) -> list[dict]:
    """Add brands from CSV files that the brands file does not already define."""
    known_ids = {b.get("brandId") for b in base}
    known_slugs = {b.get("slug") for b in base}
    merged = list(base)
    for brand in extra:
        if brand["brandId"] not in known_ids and brand["slug"] not in known_slugs:
            merged.append(brand)
            known_ids.add(brand["brandId"])
            known_slugs.add(brand["slug"])
    return merged


def validate(brands: list[dict], products: list[dict]) -> list[str]:
    problems: list[str] = []
    brand_ids: set[str] = set()
    slugs: set[str] = set()
    for index, brand in enumerate(brands):
        where = f"brands[{index}]"
        for field in REQUIRED_BRAND_FIELDS:
            if not isinstance(brand.get(field), str) or not brand[field].strip():
                problems.append(f"{where}: {field} must be a non-empty string")
        if brand.get("brandId") in brand_ids:
            problems.append(f"{where}: duplicate brandId {brand.get('brandId')}")
        if brand.get("slug") in slugs:
            problems.append(f"{where}: duplicate slug {brand.get('slug')}")
        brand_ids.add(brand.get("brandId"))
        slugs.add(brand.get("slug"))

    product_ids: set[str] = set()
    for index, product in enumerate(products):
        where = f"products[{index}] ({product.get('productID', '?')})"
        for field in ("productID", "name", "brandId", "category"):
            if not isinstance(product.get(field), str) or not product[field].strip():
                problems.append(f"{where}: {field} must be a non-empty string")
        for field in ("priceCents", "stock"):
            value = product.get(field)
            if type(value) is not int or value < 0:
                problems.append(f"{where}: {field} must be a whole number of 0 or more")
        if product.get("brandId") not in brand_ids:
            problems.append(f"{where}: brandId {product.get('brandId')} is not in the brands file")
        if product.get("productID") in product_ids:
            problems.append(f"{where}: duplicate productID")
        product_ids.add(product.get("productID"))
        if not isinstance(product.get("specs", {}), dict):
            problems.append(f"{where}: specs must be an object")
        images = product.get("images", [])
        if not isinstance(images, list) or not all(isinstance(i, str) for i in images):
            problems.append(f"{where}: images must be a list of strings")
    return problems


def resolve_image(value: str, base_dir: Path, key: str, upload: Uploader) -> str:
    if _is_url(value):
        return value
    path = (base_dir / value).resolve()
    if not path.is_file():
        raise SeedError(f"Image file not found: {path}")
    return upload(path, key)


def s3_uploader(bucket: str, base_url: str, region: str) -> Uploader:
    s3 = boto3.client("s3", region_name=region)

    def upload(path: Path, key: str) -> str:
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        s3.upload_file(
            str(path), bucket, key,
            ExtraArgs={"ContentType": content_type, "CacheControl": "public, max-age=86400"},
        )
        return f"{base_url.rstrip('/')}/{key}"

    return upload


def _to_dynamo(value: Any) -> Any:
    return json.loads(json.dumps(value), parse_float=Decimal)


def load(
    brands: list[dict],
    products: list[dict],
    *,
    base_dir: Path,
    brands_dir: Path | None = None,
    inventory_table: Any,
    brands_table: Any,
    upload: Uploader,
    reset_stock: bool = False,
    skip_missing_images: bool = False,
) -> SeedResult:
    problems = validate(brands, products)
    if problems:
        raise SeedError("Seed data has problems:\n  " + "\n  ".join(problems))

    for brand in brands:
        logo = brand.get("logo") or brand.get("logoUrl") or ""
        logo_url = (
            resolve_image(logo, brands_dir or base_dir, f"brands/{brand['slug']}/{Path(logo).name}", upload)
            if logo else ""
        )
        brands_table.put_item(Item={
            "brandId": brand["brandId"],
            "name": brand["name"].strip(),
            "slug": brand["slug"].strip().lower(),
            "logoUrl": logo_url,
            "blurb": brand.get("blurb", "").strip(),
        })

    created = updated = missing = 0
    for product in products:
        pid = product["productID"]
        wanted = product.get("images", [])
        # Photos are not in the repository; without them a product shows a placeholder tile.
        present = [
            image for image in wanted
            if not skip_missing_images or _is_url(image) or (base_dir / image).resolve().is_file()
        ]
        missing += len(wanted) - len(present)
        images = [
            resolve_image(image, base_dir, f"products/{pid}/{index}-{Path(image).name}", upload)
            for index, image in enumerate(present)
        ]
        stock_expression = "#stock = :stock" if reset_stock else "#stock = if_not_exists(#stock, :stock)"
        result = inventory_table.update_item(
            Key={"productID": pid},
            UpdateExpression=(
                "SET #name = :name, brandId = :brand, category = :category, "
                "priceCents = :price, description = :description, specs = :specs, "
                "images = :images, avgRating = if_not_exists(avgRating, :zero), "
                "reviewCount = if_not_exists(reviewCount, :zeroInt), " + stock_expression
            ),
            ExpressionAttributeNames={"#name": "name", "#stock": "stock"},
            ExpressionAttributeValues={
                ":name": product["name"].strip(),
                ":brand": product["brandId"],
                ":category": product["category"].strip(),
                ":price": product["priceCents"],
                ":description": product.get("description", "").strip(),
                ":specs": _to_dynamo({str(k): str(v) for k, v in product.get("specs", {}).items()}),
                ":images": images,
                ":zero": Decimal("0"),
                ":zeroInt": 0,
                ":stock": product["stock"],
            },
            ReturnValues="UPDATED_OLD",
        )
        if result.get("Attributes"):
            updated += 1
        else:
            created += 1

    return SeedResult(
        brands=len(brands), products_created=created, products_updated=updated, images_missing=missing
    )


def attach_logos(brands: list[dict], logos_dir: Path | None) -> list[dict]:
    """Give each brand without a logo the file logos_dir/<slug>.<ext>, if there is one."""
    if logos_dir is None or not logos_dir.is_dir():
        return brands

    def with_logo(brand: dict) -> dict:
        if brand.get("logo") or brand.get("logoUrl") or not brand.get("slug"):
            return brand
        for suffix in LOGO_SUFFIXES:
            path = logos_dir / f"{brand['slug']}{suffix}"
            if path.is_file():
                return {**brand, "logo": str(path.resolve())}
        return brand

    return [with_logo(brand) for brand in brands]


def read_catalog(
    brands_path: Path | None,
    product_paths: list[Path],
    default_stock: int,
    logos_dir: Path | None = None,
) -> tuple[list[dict], list[dict]]:
    """Brands (from the optional brands file and CSV files) plus every product file,
    with local image paths made absolute per file and logos found in logos_dir."""
    brands = read_json_list(brands_path) if brands_path else []
    products: list[dict] = []
    for path in product_paths:
        file_products, file_brands = read_products(path, default_stock)
        base = path.resolve().parent
        for product in file_products:
            images = product.get("images", [])
            if isinstance(images, list):
                product = {**product, "images": [
                    i if not isinstance(i, str) or _is_url(i) else str((base / i).resolve())
                    for i in images
                ]}
            products.append(product)
        brands = merge_brands(brands, file_brands)
    return attach_logos(brands, logos_dir), products


def stack_outputs(stack_name: str, region: str) -> dict[str, str]:
    stacks = boto3.client("cloudformation", region_name=region).describe_stacks(StackName=stack_name)["Stacks"]
    return {o["OutputKey"]: o["OutputValue"] for o in stacks[0].get("Outputs", [])}


def main(argv: list[str] | None = None) -> int:
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description="Load Switchback brands and products.")
    parser.add_argument("--stack-name", required=True, help="Name of the deployed SAM stack")
    parser.add_argument(
        "--brands", type=Path,
        help="Optional brands JSON file. Brands are otherwise created from the CSV Brand column.",
    )
    parser.add_argument(
        "--products", type=Path, action="append",
        help="Products file (.json or .csv). Repeat to load several. Default: seed/hiking_gear_products.csv",
    )
    parser.add_argument(
        "--logos-dir", type=Path, default=here / "logos",
        help="Folder of <slug>.png brand logos for brands without one (default seed/logos)",
    )
    parser.add_argument(
        "--default-stock", type=int, default=DEFAULT_STOCK,
        help=f"Stock for CSV rows without a Stock column (default {DEFAULT_STOCK})",
    )
    parser.add_argument("--region", default="us-east-1", help="AWS region of the stack")
    parser.add_argument("--reset-stock", action="store_true", help="Overwrite stock for existing products")
    parser.add_argument("--check", action="store_true", help="Validate the files only; do not touch AWS")
    parser.add_argument(
        "--skip-missing-images", action="store_true",
        help="Load products whose local photo files are missing, without those photos",
    )
    args = parser.parse_args(argv)
    product_files = args.products or [here / "hiking_gear_products.csv"]

    try:
        brands, products = read_catalog(args.brands, product_files, args.default_stock, args.logos_dir)
        problems = validate(brands, products)
        if problems:
            raise SeedError("Seed data has problems:\n  " + "\n  ".join(problems))
        if args.check:
            print(f"Files are valid: {len(brands)} brands, {len(products)} products. Nothing was written.")
            return 0
        outputs = stack_outputs(args.stack_name, args.region)
        dynamodb = boto3.resource("dynamodb", region_name=args.region)
        result = load(
            brands,
            products,
            base_dir=here,
            brands_dir=args.brands.resolve().parent if args.brands else here,
            inventory_table=dynamodb.Table(outputs["InventoryTableName"]),
            brands_table=dynamodb.Table(outputs["BrandsTableName"]),
            upload=s3_uploader(outputs["ImagesBucketName"], outputs["ImagesBaseUrl"], args.region),
            reset_stock=args.reset_stock,
            skip_missing_images=args.skip_missing_images,
        )
    except SeedError as err:
        print(err, file=sys.stderr)
        return 1
    except (BotoCoreError, ClientError) as err:
        print(f"AWS refused the request: {err}", file=sys.stderr)
        return 1
    print(
        f"Loaded {result.brands} brands, created {result.products_created} products, "
        f"updated {result.products_updated} products."
    )
    if result.images_missing:
        print(f"Skipped {result.images_missing} missing image files (run seed/fetch_images.py to get them).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
