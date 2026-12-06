"""Find one product photo per CSV row with DuckDuckGo image search.

For each product it searches "<brand> <product name>" on DuckDuckGo Images,
takes the first result that is at least --min-size pixels on both sides,
downloads it, checks it really is an image of that size, saves it as
seed/images/<Product_ID>.jpg (longest side at most --max-side) and writes
"images/<Product_ID>.jpg" into the CSV's Image_URLs column. The seed loader
then uploads those files to the images bucket behind CloudFront.

    .venv/bin/python seed/fetch_images.py                    # all rows still missing an image
    .venv/bin/python seed/fetch_images.py --limit 5          # try a few first
    .venv/bin/python seed/fetch_images.py --only BAG001,SHL010 --force

It runs a visible Chrome window by default: DuckDuckGo shows a bot check to
headless browsers. If the check appears anyway, the script pauses so you can
solve it in the window. It is resumable: rows that already have an image file
are skipped, and the CSV is saved after every image. seed/images/sources.json
records where every image came from. Product photos belong to their owners;
check you may use them before publishing the store.
"""

import argparse
import csv
import io
import json
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import quote_plus, urlparse

from PIL import Image, UnidentifiedImageError

from csv_import import header_key, strip_brand_prefix

HERE = Path(__file__).resolve().parent
IMAGE_COLUMN = "Image_URLs"
MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024
SEARCH_URL = "https://duckduckgo.com/?q={query}&iax=images&ia=images"

Image.MAX_IMAGE_PIXELS = 60_000_000  # refuse absurdly large images


# ------------------------------------------------------------------ pure helpers

def build_query(brand: str, name: str) -> str:
    """'Gregory' + 'Gregory Baltoro 65' -> 'Gregory Baltoro 65' (brand once)."""
    return f"{brand.strip()} {strip_brand_prefix(name.strip(), brand.strip())}".strip()


def _int(value: Any) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def candidates(results: Iterable[dict], min_size: int, limit: int) -> list[dict]:
    """Search results big enough on both sides, in the order DuckDuckGo shows them."""
    picked = []
    for result in results:
        url = result.get("image") or ""
        if urlparse(url).scheme not in ("http", "https"):
            continue
        if _int(result.get("width")) >= min_size and _int(result.get("height")) >= min_size:
            picked.append(result)
        if len(picked) >= limit:
            break
    return picked


def prepare_image(data: bytes, min_size: int, max_side: int) -> bytes | None:
    """JPEG bytes if data is a real image at least min_size on both sides, else None."""
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
            if image.width < min_size or image.height < min_size:
                return None
            if image.mode in ("RGBA", "LA", "P"):
                rgba = image.convert("RGBA")
                flat = Image.new("RGB", rgba.size, (255, 255, 255))
                flat.paste(rgba, mask=rgba.getchannel("A"))
                image = flat
            else:
                image = image.convert("RGB")
            image.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            image.save(out, "JPEG", quality=85, optimize=True, progressive=True)
            return out.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        return None


def _image_column(fieldnames: list[str]) -> str | None:
    return next((f for f in fieldnames if header_key(f) in ("imageurls", "imageurl", "images")), None)


def read_rows(path: Path) -> tuple[list[str], list[dict]]:
    with path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        return list(reader.fieldnames or []), list(reader)


def set_image_paths(path: Path, updates: dict[str, str]) -> None:
    """Write image paths into the CSV's image column (added if missing). Atomic."""
    fieldnames, rows = read_rows(path)
    id_column = next(f for f in fieldnames if header_key(f) == "productid")
    column = _image_column(fieldnames)
    if column is None:
        column = IMAGE_COLUMN
        fieldnames = [*fieldnames, column]
    rows = [
        {**row, column: updates.get(row[id_column], row.get(column) or "")}
        for row in rows
    ]
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    tmp.replace(path)


def rows_to_fetch(rows: list[dict], base_dir: Path, force: bool, only: set[str] | None) -> list[dict]:
    """Rows without a usable image: no value, or a local path whose file is missing."""
    todo = []
    for row in rows:
        id_key = next(k for k in row if header_key(k) == "productid")
        if only is not None and row[id_key] not in only:
            continue
        column = _image_column(list(row))
        value = (row.get(column) or "").split("|")[0].strip() if column else ""
        has_image = bool(value) and (
            value.startswith(("http://", "https://")) or (base_dir / value).is_file()
        )
        if force or not has_image:
            todo.append(row)
    return todo


# ------------------------------------------------------------------ browser part

class BlockedError(RuntimeError):
    pass


def search(page: Any, query: str, headless: bool) -> list[dict]:
    """Image results for a query, from DuckDuckGo's own JSON response."""
    for attempt in range(2):
        with page.expect_response(lambda r: "/i.js" in r.url, timeout=20_000) as info:
            page.goto(SEARCH_URL.format(query=quote_plus(query)), wait_until="domcontentloaded")
        response = info.value
        results = response.json().get("results", []) if response.status == 200 else []
        if results:
            return results
        if response.status == 200:
            return []  # a real search with no results
        # 202 with no results is DuckDuckGo's bot check.
        if headless or attempt == 1:
            raise BlockedError(
                "DuckDuckGo showed its bot check. Run without --headless and solve it in the window."
            )
        input("DuckDuckGo is showing a check in the browser window. Solve it there, then press Enter here. ")
    return []


def download(context: Any, url: str) -> bytes | None:
    try:
        response = context.request.get(url, timeout=20_000, max_redirects=5)
    except Exception:  # network errors, timeouts, bad TLS
        return None
    if not response.ok:
        return None
    if not response.headers.get("content-type", "").lower().startswith("image/"):
        return None
    body = response.body()
    return body if len(body) <= MAX_DOWNLOAD_BYTES else None


def fetch_one(page: Any, context: Any, query: str, args: argparse.Namespace) -> tuple[bytes, dict] | None:
    for result in candidates(search(page, query, args.headless), args.min_size, args.tries):
        data = download(context, result["image"])
        jpeg = prepare_image(data, args.min_size, args.max_side) if data else None
        if jpeg:
            return jpeg, result
    return None


# ------------------------------------------------------------------ CLI

def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Download one DuckDuckGo image per product.")
    parser.add_argument("--csv", type=Path, default=HERE / "hiking_gear_products.csv")
    parser.add_argument("--out-dir", type=Path, default=HERE / "images")
    parser.add_argument("--min-size", type=int, default=600, help="Minimum width and height in pixels")
    parser.add_argument("--max-side", type=int, default=1200, help="Saved images are scaled to fit this")
    parser.add_argument("--tries", type=int, default=6, help="Results to try per product before giving up")
    parser.add_argument("--delay", type=float, default=3.0, help="Seconds between searches (plus jitter)")
    parser.add_argument("--limit", type=int, help="Stop after this many products")
    parser.add_argument("--only", help="Comma-separated Product_IDs to fetch")
    parser.add_argument("--force", action="store_true", help="Fetch again even if an image exists")
    parser.add_argument("--headless", action="store_true", help="Hide the browser (DuckDuckGo may block it)")
    parser.add_argument("--channel", default="chrome",
                        help='Browser channel: "chrome" (installed Chrome) or "" for Playwright Chromium')
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    from playwright.sync_api import sync_playwright

    args = parse_args(argv)
    fieldnames, rows = read_rows(args.csv)
    keys = {header_key(f): f for f in fieldnames}
    if not {"productid", "productname", "brand"} <= set(keys):
        print("The CSV needs Product_ID, Product_Name and Brand columns.", file=sys.stderr)
        return 1
    only = {s.strip() for s in args.only.split(",")} if args.only else None
    todo = rows_to_fetch(rows, args.csv.parent, args.force, only)[: args.limit]
    args.out_dir.mkdir(parents=True, exist_ok=True)
    sources_path = args.out_dir / "sources.json"
    sources = json.loads(sources_path.read_text()) if sources_path.exists() else {}
    relative_dir = args.out_dir.resolve().relative_to(args.csv.parent.resolve()).as_posix()

    print(f"{len(todo)} products need an image.")
    saved, missed = 0, []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.channel or None, headless=args.headless)
        context = browser.new_context(locale="en-US")
        page = context.new_page()
        try:
            for number, row in enumerate(todo, start=1):
                product_id = row[keys["productid"]]
                query = build_query(row[keys["brand"]], row[keys["productname"]])
                found = fetch_one(page, context, query, args)
                if found is None:
                    missed.append(product_id)
                    print(f"[{number}/{len(todo)}] {product_id}: no image of {args.min_size}px or more for '{query}'")
                else:
                    jpeg, result = found
                    (args.out_dir / f"{product_id}.jpg").write_bytes(jpeg)
                    set_image_paths(args.csv, {product_id: f"{relative_dir}/{product_id}.jpg"})
                    sources[product_id] = {
                        "query": query,
                        "image": result.get("image"),
                        "page": result.get("url"),
                        "title": result.get("title"),
                        "fetchedAt": datetime.now(timezone.utc).isoformat(),
                    }
                    sources_path.write_text(json.dumps(sources, indent=2))
                    saved += 1
                    print(f"[{number}/{len(todo)}] {product_id}: saved from {urlparse(result['image']).netloc}")
                if number < len(todo):
                    time.sleep(args.delay + random.uniform(0, args.delay / 2))
        except BlockedError as err:
            print(err, file=sys.stderr)
        except KeyboardInterrupt:
            print("\nStopped. Run again to continue where it left off.")
        finally:
            browser.close()

    print(f"Saved {saved} images. No suitable image for {len(missed)}: {', '.join(missed) or 'none'}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
