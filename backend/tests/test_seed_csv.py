"""CSV catalog import for the seed loader."""

from pathlib import Path

import pytest

import csv_import
import load_seed
from conftest import FIXTURES, TABLES

REPO_CSV = Path(load_seed.__file__).parent / "hiking_gear_products.csv"


def write(tmp_path: Path, text: str) -> Path:
    path = tmp_path / "products.csv"
    path.write_text(text, encoding="utf-8")
    return path


def test_parses_rows_into_products_and_brands(tmp_path):
    path = write(tmp_path, (
        "Product_ID,Category,Product_Name,Brand,Price_USD\n"
        "APP011,Apparel,Beta AR Jacket,Arc'teryx,750\n"
        "BAG038,Backpacks,Gregory Baltoro 65,Gregory,360\n"
        "COO036,Cooking,FireMaple Blade 2 Stove,Fire-Maple,70.5\n"
    ))
    products, brands = csv_import.read_csv(path, default_stock=20)

    assert products[0] == {
        "productID": "APP011", "name": "Beta AR Jacket", "brandId": "brand-arcteryx",
        "category": "Apparel", "priceCents": 75000, "stock": 20,
        "description": "", "specs": {}, "images": [],
    }
    # A brand name repeated at the start of the product name is dropped.
    assert products[1]["name"] == "Baltoro 65"
    assert products[2]["name"] == "Blade 2 Stove"
    assert products[2]["priceCents"] == 7050
    assert [(b["brandId"], b["name"], b["slug"]) for b in brands] == [
        ("brand-arcteryx", "Arc'teryx", "arcteryx"),
        ("brand-gregory", "Gregory", "gregory"),
        ("brand-fire-maple", "Fire-Maple", "fire-maple"),
    ]


@pytest.mark.parametrize("name,slug", [
    ("The North Face", "the-north-face"),
    ("L.L.Bean", "llbean"),
    ("REI Co-op", "rei-co-op"),
    ("HOKA", "hoka"),
])
def test_slugs(name, slug):
    assert csv_import.slugify(name) == slug


def test_optional_columns_are_used_when_present(tmp_path):
    path = write(tmp_path, (
        "product id,category,product name,brand,price usd,stock,description,image urls\n"
        "X1,Shelter,Lark 2,Northfold,300,7,Two doors.,https://a.test/1.jpg | https://a.test/2.jpg\n"
    ))
    products, _ = csv_import.read_csv(path, default_stock=20)
    assert products[0]["stock"] == 7
    assert products[0]["description"] == "Two doors."
    assert products[0]["images"] == ["https://a.test/1.jpg", "https://a.test/2.jpg"]


def test_reports_bad_rows_with_line_numbers(tmp_path):
    path = write(tmp_path, (
        "Product_ID,Category,Product_Name,Brand,Price_USD\n"
        "A1,Apparel,Shell,Brand,abc\n"
        "A2,Apparel,,Brand,10\n"
        "A1,Apparel,Other,Brand,10\n"
        "A3,Apparel,Fleece,Brand,-5\n"
    ))
    with pytest.raises(csv_import.CsvError) as err:
        csv_import.read_csv(path, default_stock=20)
    text = str(err.value)
    assert "line 2: Price_USD must be a number" in text
    assert "line 3: Product_Name is required" in text
    assert "line 4: duplicate Product_ID A1" in text
    assert "line 5: Price_USD must be a number of 0 or more" in text


def test_missing_required_column(tmp_path):
    path = write(tmp_path, "Product_ID,Category,Product_Name,Price_USD\nA1,Apparel,Shell,10\n")
    with pytest.raises(csv_import.CsvError, match="missing column: Brand"):
        csv_import.read_csv(path, default_stock=20)


def test_repository_csv_parses_cleanly():
    products, brands = csv_import.read_csv(REPO_CSV, default_stock=20)
    assert len(products) == 250
    assert len({p["productID"] for p in products}) == 250
    assert {p["category"] for p in products} == {"Apparel", "Backpacks", "Cooking", "Footwear", "Shelter"}
    assert len(brands) == 43
    assert all(p["priceCents"] > 0 for p in products)


def _fake_stack(monkeypatch):
    import boto3

    boto3.client("s3", region_name="us-east-1").create_bucket(Bucket="images-test")
    monkeypatch.setattr(load_seed, "stack_outputs", lambda name, region: {
        "InventoryTableName": TABLES["INVENTORY_TABLE"],
        "BrandsTableName": TABLES["BRANDS_TABLE"],
        "ImagesBucketName": "images-test",
        "ImagesBaseUrl": "https://d111.cloudfront.net",
    })


def test_cli_loads_the_csv_catalog_by_default(aws, monkeypatch, capsys, tmp_path):
    _fake_stack(monkeypatch)
    no_logos = tmp_path / "logos"
    no_logos.mkdir()
    assert load_seed.main(["--stack-name", "switchback", "--logos-dir", str(no_logos), "--skip-missing-images"]) == 0
    assert "Loaded 43 brands, created 250 products" in capsys.readouterr().out


def test_brands_take_logos_from_the_logos_folder(aws, monkeypatch, capsys, tmp_path):
    import boto3

    _fake_stack(monkeypatch)
    logos = tmp_path / "logos"
    logos.mkdir()
    (logos / "gregory.png").write_bytes(b"png")
    assert load_seed.main(["--stack-name", "switchback", "--logos-dir", str(logos), "--skip-missing-images"]) == 0

    brands = aws.Table(TABLES["BRANDS_TABLE"])
    assert brands.get_item(Key={"brandId": "brand-gregory"})["Item"]["logoUrl"] == (
        "https://d111.cloudfront.net/brands/gregory/gregory.png")
    assert brands.get_item(Key={"brandId": "brand-osprey"})["Item"]["logoUrl"] == ""
    keys = [o["Key"] for o in boto3.client("s3").list_objects_v2(Bucket="images-test")["Contents"]]
    assert "brands/gregory/gregory.png" in keys


def test_attach_logos_keeps_a_logo_the_brand_already_has(tmp_path):
    (tmp_path / "acme.png").write_bytes(b"png")
    brands = [{"brandId": "b", "name": "Acme", "slug": "acme", "logo": "https://cdn.test/acme.svg"}]
    assert load_seed.attach_logos(brands, tmp_path) == brands
    assert load_seed.attach_logos([{"brandId": "c", "name": "C", "slug": "c"}], tmp_path)[0].get("logo") is None


def test_cli_adds_csv_products_next_to_a_json_catalog(aws, monkeypatch, capsys, tmp_path):
    _fake_stack(monkeypatch)
    code = load_seed.main([
        "--stack-name", "switchback",
        "--brands", str(FIXTURES / "brands.json"),
        "--products", str(FIXTURES / "products.json"),
        "--products", str(REPO_CSV),
        "--logos-dir", str(tmp_path),
        "--skip-missing-images",
    ])
    assert code == 0
    assert "Loaded 48 brands, created 262 products" in capsys.readouterr().out

    inventory = aws.Table(TABLES["INVENTORY_TABLE"])
    item = inventory.get_item(Key={"productID": "BAG038"})["Item"]
    assert (item["name"], item["brandId"], item["priceCents"], item["stock"]) == (
        "Baltoro 65", "brand-gregory", 36000, 20)
    brand = aws.Table(TABLES["BRANDS_TABLE"]).get_item(Key={"brandId": "brand-gregory"})["Item"]
    assert brand["slug"] == "gregory" and brand["logoUrl"] == ""


def test_cli_default_stock_option(aws, monkeypatch, tmp_path):
    monkeypatch.setattr(load_seed, "stack_outputs", lambda name, region: {
        "InventoryTableName": TABLES["INVENTORY_TABLE"], "BrandsTableName": TABLES["BRANDS_TABLE"],
        "ImagesBucketName": "unused", "ImagesBaseUrl": "https://unused",
    })
    path = write(tmp_path, "Product_ID,Category,Product_Name,Brand,Price_USD\nZ1,Cooking,Pot,Acme,10\n")
    brands = tmp_path / "brands.json"
    brands.write_text("[]")
    assert load_seed.main(["--stack-name", "s", "--brands", str(brands), "--products", str(path),
                           "--default-stock", "7"]) == 0
    assert aws.Table(TABLES["INVENTORY_TABLE"]).get_item(Key={"productID": "Z1"})["Item"]["stock"] == 7


def test_shelter_rows_from_the_csv_work_through_the_catalog_lambdas(aws, load_lambda):
    from conftest import api_event, parse

    products, brands = csv_import.read_csv(REPO_CSV, default_stock=20)
    load_seed.load(brands, products, base_dir=REPO_CSV.parent, skip_missing_images=True,
                   inventory_table=aws.Table(TABLES["INVENTORY_TABLE"]),
                   brands_table=aws.Table(TABLES["BRANDS_TABLE"]),
                   upload=lambda path, key: f"https://cdn.test/{key}")

    listing = load_lambda("list-products").lambda_handler
    status, body = parse(listing(api_event(query={"category": "Shelter", "pageSize": "48"}), None))
    assert status == 200
    assert body["products"]["total"] == 50
    assert {"name": "Shelter", "count": 50} in body["categories"]

    store = load_lambda("get-brand").lambda_handler
    status, body = parse(store(api_event(path={"slug": "big-agnes"}), None))
    assert status == 200 and body["productCount"] == 10
    assert body["categories"] == [{"name": "Shelter", "count": 10}]


def test_missing_photo_files_fail_the_load_unless_skipped(aws, tmp_path):
    (tmp_path / "here.jpg").write_bytes(b"jpg")
    brands = [{"brandId": "brand-acme", "name": "Acme", "slug": "acme"}]
    products = [{"productID": "Z1", "name": "Pot", "brandId": "brand-acme", "category": "Cooking",
                 "priceCents": 1000, "stock": 1, "images": ["here.jpg", "gone.jpg", "https://cdn.test/a.jpg"]}]
    tables = {"inventory_table": aws.Table(TABLES["INVENTORY_TABLE"]),
              "brands_table": aws.Table(TABLES["BRANDS_TABLE"])}
    upload = lambda path, key: f"https://cdn.test/{key}"  # noqa: E731

    with pytest.raises(load_seed.SeedError, match="gone.jpg"):
        load_seed.load(brands, products, base_dir=tmp_path, upload=upload, **tables)

    result = load_seed.load(brands, products, base_dir=tmp_path, upload=upload, skip_missing_images=True, **tables)
    assert result.images_missing == 1
    item = aws.Table(TABLES["INVENTORY_TABLE"]).get_item(Key={"productID": "Z1"})["Item"]
    assert item["images"] == ["https://cdn.test/products/Z1/0-here.jpg", "https://cdn.test/a.jpg"]
