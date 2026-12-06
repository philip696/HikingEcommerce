"""The pure parts of seed/fetch_images.py (the browser part is exercised by hand)."""

import csv
import io

import pytest
from PIL import Image

import csv_import
import fetch_images


def png_bytes(width: int, height: int, mode: str = "RGBA") -> bytes:
    buffer = io.BytesIO()
    Image.new(mode, (width, height), (40, 90, 70, 255) if mode == "RGBA" else (40, 90, 70)).save(buffer, "PNG")
    return buffer.getvalue()


@pytest.mark.parametrize("brand,name,query", [
    ("Osprey", "Atmos AG 50", "Osprey Atmos AG 50"),
    ("Gregory", "Gregory Baltoro 65", "Gregory Baltoro 65"),
    ("Fire-Maple", "FireMaple Blade 2 Stove", "Fire-Maple Blade 2 Stove"),
])
def test_query_has_brand_once(brand, name, query):
    assert fetch_images.build_query(brand, name) == query


def test_candidates_keep_order_and_skip_small_or_bad_urls():
    results = [
        {"image": "https://a.test/small.jpg", "width": 300, "height": 900},
        {"image": "ftp://a.test/odd.jpg", "width": 1200, "height": 1200},
        {"image": "https://a.test/first-big.jpg", "width": 800, "height": 1000},
        {"image": "https://a.test/second-big.jpg", "width": "1600", "height": "1600"},
        {"image": "https://a.test/no-size.jpg"},
    ]
    picked = fetch_images.candidates(results, min_size=600, limit=5)
    assert [c["image"] for c in picked] == ["https://a.test/first-big.jpg", "https://a.test/second-big.jpg"]


def test_prepare_image_converts_and_downsizes():
    jpeg = fetch_images.prepare_image(png_bytes(2400, 1800), min_size=600, max_side=1200)
    image = Image.open(io.BytesIO(jpeg))
    assert image.format == "JPEG"
    assert image.size == (1200, 900)


def test_prepare_image_flattens_transparency_onto_white():
    buffer = io.BytesIO()
    Image.new("RGBA", (800, 800), (0, 0, 0, 0)).save(buffer, "PNG")
    image = Image.open(io.BytesIO(fetch_images.prepare_image(buffer.getvalue(), 600, 1200)))
    assert image.getpixel((10, 10)) == (255, 255, 255)


@pytest.mark.parametrize("data", [png_bytes(500, 900), b"<html>not an image</html>"])
def test_prepare_image_rejects_small_or_broken(data):
    assert fetch_images.prepare_image(data, min_size=600, max_side=1200) is None


def test_set_image_column_adds_column_and_keeps_rows(tmp_path):
    path = tmp_path / "products.csv"
    path.write_text("Product_ID,Category,Product_Name,Brand,Price_USD\nA1,Apparel,Shell,Acme,10\nA2,Apparel,Vest,Acme,20\n")
    fetch_images.set_image_paths(path, {"A2": "images/A2.jpg"})

    rows = list(csv.DictReader(path.open()))
    assert rows[0]["Image_URLs"] == "" and rows[1]["Image_URLs"] == "images/A2.jpg"
    assert rows[1]["Price_USD"] == "20"
    # The seed loader reads the new column.
    (tmp_path / "images").mkdir()
    products, _ = csv_import.read_csv(path, default_stock=5)
    assert products[1]["images"] == ["images/A2.jpg"]


def test_set_image_column_updates_existing_column(tmp_path):
    path = tmp_path / "products.csv"
    path.write_text("Product_ID,Product_Name,Image_URLs\nA1,Shell,old.jpg\n")
    fetch_images.set_image_paths(path, {"A1": "images/A1.jpg"})
    assert list(csv.DictReader(path.open()))[0]["Image_URLs"] == "images/A1.jpg"


def test_rows_needing_images(tmp_path):
    (tmp_path / "images").mkdir()
    (tmp_path / "images" / "A1.jpg").write_bytes(b"x")
    rows = [
        {"Product_ID": "A1", "Image_URLs": "images/A1.jpg"},
        {"Product_ID": "A2", "Image_URLs": "images/A2.jpg"},
        {"Product_ID": "A3", "Image_URLs": ""},
        {"Product_ID": "A4", "Image_URLs": "https://cdn.test/a4.jpg"},
    ]
    todo = fetch_images.rows_to_fetch(rows, tmp_path, force=False, only=None)
    assert [r["Product_ID"] for r in todo] == ["A2", "A3"]
    assert [r["Product_ID"] for r in fetch_images.rows_to_fetch(rows, tmp_path, force=False, only={"A3"})] == ["A3"]
    assert len(fetch_images.rows_to_fetch(rows, tmp_path, force=True, only=None)) == 4
