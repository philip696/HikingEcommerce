"""The seed loader and the Cognito pre-sign-up trigger."""

import json
from decimal import Decimal

import pytest

import load_seed
from conftest import FIXTURES, TABLES

BRAND = {"brandId": "b1", "name": "Brand", "slug": "brand", "logo": "logo.svg"}


def product(pid="p1", **overrides):
    return {"productID": pid, "name": "Thing", "brandId": "b1", "category": "Gear",
            "priceCents": 1000, "stock": 5, **overrides}


@pytest.fixture
def tables(aws):
    return aws.Table(TABLES["INVENTORY_TABLE"]), aws.Table(TABLES["BRANDS_TABLE"])


def run_load(tables, tmp_path, brands, products, **kwargs):
    uploads = []
    result = load_seed.load(
        brands, products, base_dir=tmp_path, inventory_table=tables[0], brands_table=tables[1],
        upload=lambda path, key: uploads.append(key) or f"https://cdn.test/{key}", **kwargs)
    return result, uploads


def test_validate_reports_every_problem():
    problems = load_seed.validate(
        [BRAND, BRAND],
        [product(priceCents=-1), product(brandId="missing"), product(stock="3", images="x")],
    )
    text = "\n".join(problems)
    assert "duplicate brandId" in text
    assert "priceCents must be a whole number" in text
    assert "brandId missing is not in the brands file" in text
    assert "duplicate productID" in text
    assert "images must be a list" in text


def test_load_uploads_local_files_and_keeps_urls(tables, tmp_path):
    (tmp_path / "logo.svg").write_text("<svg/>")
    (tmp_path / "a.jpg").write_bytes(b"x")
    result, uploads = run_load(tables, tmp_path, [BRAND], [
        product(images=["a.jpg", "https://scraped.example/b.jpg"], specs={"Weight": 1.5}),
    ])
    assert result == load_seed.SeedResult(brands=1, products_created=1, products_updated=0)
    assert uploads == ["brands/brand/logo.svg", "products/p1/0-a.jpg"]
    item = tables[0].get_item(Key={"productID": "p1"})["Item"]
    assert item["images"] == ["https://cdn.test/products/p1/0-a.jpg", "https://scraped.example/b.jpg"]
    assert item["specs"] == {"Weight": "1.5"}
    assert item["avgRating"] == Decimal("0")


def test_reload_keeps_stock_and_ratings_unless_reset(tables, tmp_path):
    (tmp_path / "logo.svg").write_text("<svg/>")
    run_load(tables, tmp_path, [BRAND], [product()])
    tables[0].update_item(Key={"productID": "p1"}, UpdateExpression="SET stock = :s, reviewCount = :c",
                          ExpressionAttributeValues={":s": 2, ":c": 7})

    result, _ = run_load(tables, tmp_path, [BRAND], [product(priceCents=1200)])
    item = tables[0].get_item(Key={"productID": "p1"})["Item"]
    assert result.products_updated == 1
    assert (item["stock"], item["reviewCount"], item["priceCents"]) == (2, 7, 1200)

    run_load(tables, tmp_path, [BRAND], [product()], reset_stock=True)
    assert tables[0].get_item(Key={"productID": "p1"})["Item"]["stock"] == 5


def test_load_handles_large_catalogs(tables, tmp_path):
    (tmp_path / "logo.svg").write_text("<svg/>")
    products = [product(f"p{i}") for i in range(160)]
    result, _ = run_load(tables, tmp_path, [BRAND], products)
    assert result.products_created == 160


def test_load_refuses_bad_data_and_missing_files(tables, tmp_path):
    with pytest.raises(load_seed.SeedError, match="Image file not found"):
        run_load(tables, tmp_path, [BRAND], [product()])
    with pytest.raises(load_seed.SeedError, match="problems"):
        run_load(tables, tmp_path, [BRAND], [product(priceCents=1.5)])


def test_read_json_list_errors(tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps({"not": "a list"}))
    with pytest.raises(load_seed.SeedError, match="JSON list"):
        load_seed.read_json_list(bad)
    with pytest.raises(load_seed.SeedError, match="Could not read"):
        load_seed.read_json_list(tmp_path / "missing.json")


def test_repository_catalog_is_valid():
    seed = load_seed.Path(load_seed.__file__).parent
    brands, products = load_seed.read_catalog(None, [seed / "hiking_gear_products.csv"], 20)
    assert load_seed.validate(brands, products) == []
    assert len(brands) == 43 and len(products) == 250


def test_fixture_catalog_is_valid():
    brands = load_seed.read_json_list(FIXTURES / "brands.json")
    products = load_seed.read_json_list(FIXTURES / "products.json")
    assert load_seed.validate(brands, products) == []
    assert len(brands) == 5 and len(products) == 12


def test_pre_sign_up_subscribes_the_shopper_to_their_own_receipts(load_lambda):
    import boto3, json, os

    handler = load_lambda("pre-sign-up").lambda_handler
    event = {"request": {"userAttributes": {"email": "Hiker@Example.com"}}, "response": {}}
    assert handler(event, None)["response"]["autoConfirmUser"] is True

    sns = boto3.client("sns")
    subs = sns.list_subscriptions_by_topic(TopicArn=os.environ["SNS_TOPIC_ARN"])["Subscriptions"]
    assert [(s["Protocol"], s["Endpoint"]) for s in subs] == [("email", "hiker@example.com")]
    attrs = sns.get_subscription_attributes(SubscriptionArn=subs[0]["SubscriptionArn"])["Attributes"]
    assert json.loads(attrs["FilterPolicy"]) == {"shopper": ["hiker@example.com"]}


def test_pre_sign_up_still_confirms_when_subscribing_fails(load_lambda, monkeypatch):
    module = load_lambda("pre-sign-up")

    def broken(**kwargs):
        raise RuntimeError("SNS is down")
    monkeypatch.setattr(module.sns, "subscribe", broken)
    event = {"request": {"userAttributes": {"email": "a@b.co"}}, "response": {}}
    assert module.lambda_handler(event, None)["response"] == {"autoConfirmUser": True, "autoVerifyEmail": True}


def test_pre_sign_up_auto_confirms(load_lambda):
    handler = load_lambda("pre-sign-up").lambda_handler
    event = {"request": {"userAttributes": {"email": "a@b.co"}}, "response": {}}
    result = handler(event, None)
    assert result["response"] == {"autoConfirmUser": True, "autoVerifyEmail": True}


def test_cli_loads_a_brands_file_and_uploads_its_logos(aws, monkeypatch, capsys):
    import boto3

    boto3.client("s3", region_name="us-east-1").create_bucket(Bucket="images-test")
    monkeypatch.setattr(load_seed, "stack_outputs", lambda name, region: {
        "InventoryTableName": TABLES["INVENTORY_TABLE"],
        "BrandsTableName": TABLES["BRANDS_TABLE"],
        "ImagesBucketName": "images-test",
        "ImagesBaseUrl": "https://d111.cloudfront.net",
    })
    assert load_seed.main([
        "--stack-name", "switchback",
        "--brands", str(FIXTURES / "brands.json"),
        "--products", str(FIXTURES / "products.json"),
    ]) == 0
    assert "Loaded 5 brands, created 12 products" in capsys.readouterr().out

    keys = [o["Key"] for o in boto3.client("s3").list_objects_v2(Bucket="images-test")["Contents"]]
    assert "brands/ridgeline/ridgeline.svg" in keys
    brand = aws.Table(TABLES["BRANDS_TABLE"]).get_item(Key={"brandId": "brand-ridgeline"})["Item"]
    assert brand["logoUrl"] == "https://d111.cloudfront.net/brands/ridgeline/ridgeline.svg"


def test_cli_reports_bad_files(aws, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(load_seed, "stack_outputs", lambda name, region: {
        "InventoryTableName": "x", "BrandsTableName": "y", "ImagesBucketName": "z", "ImagesBaseUrl": "w",
    })
    bad = tmp_path / "products.json"
    bad.write_text("{}")
    assert load_seed.main(["--stack-name", "s", "--products", str(bad)]) == 1
    assert "JSON list" in capsys.readouterr().err
