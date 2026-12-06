"""Fetch one logo per brand from the brand's own website, as a 512 x 512 PNG.

The brand's website comes from the product photo sources: seed/images/sources.json
records the page each photo came from, and a brand whose photos include a page
on its own domain (patagonia.com.au for Patagonia) gets that site. --site gives
a site by hand for a brand without one.

On the site's home page it takes the logo in the page header, or else the
site's icon (web app manifest icons, an SVG icon, the Apple touch icon or the
largest favicon). A candidate is drawn centred on a transparent 512 x 512
canvas and kept only if it would show on the store's light brand tiles (not
blank, not white). The result is saved as seed/logos/<slug>.png, which the seed
loader uploads as the brand's logo. seed/logos/sources.json records where every
logo came from.

    .venv/bin/python seed/fetch_logos.py --list            # which brands have a site; fetch nothing
    .venv/bin/python seed/fetch_logos.py                   # every brand still missing a logo
    .venv/bin/python seed/fetch_logos.py --only msr --site "MSR=https://www.msrgear.com" --force

It runs a visible Chrome window by default, since some sites block headless
browsers. It is resumable: brands that already have a logo file are skipped.
Logos are trademarks of their owners; check you may use them before
publishing the store.
"""

import argparse
import base64
import csv
import io
import json
import random
import re
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import urljoin, urlparse

from PIL import Image, UnidentifiedImageError

from csv_import import header_key, slugify

HERE = Path(__file__).resolve().parent
CANVAS = 512
MARGIN = 32
VECTOR_SIZE = 10_000  # ranks SVG icons above any raster size
MIN_RASTER = 120  # smaller raster icons look blurry at 512 px
MAX_DOWNLOAD_BYTES = 5 * 1024 * 1024
INK_LUMINANCE = 0.85  # darker than this shows on the light brand tiles
MIN_INK_SHARE = 0.004  # at least this share of the canvas must be ink
MAX_LIGHT_SHARE = 0.35  # a cut-out logo that is mostly white would lose its letters on a light tile
SOLID_BOX_FILL = 0.9  # a logo on its own opaque box fills its bounding box

Image.MAX_IMAGE_PIXELS = 40_000_000


# ------------------------------------------------------------------ pure helpers

def squash(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def host_belongs_to_brand(brand: str, host: str) -> bool:
    """True when a label of the host starts with the brand ('KEEN' -> keenfootwear.co.uk)."""
    target = squash(brand)
    if not target:
        return False
    return any(squash(label).startswith(target) for label in host.lower().split("."))


def brand_site(brand: str, page_urls: Iterable[str]) -> str | None:
    """The home page of the brand's own domain among the pages, the most used one first."""
    hosts = Counter(
        parsed.hostname
        for parsed in (urlparse(url) for url in page_urls if url)
        if parsed.scheme in ("http", "https") and parsed.hostname
    )
    own = [host for host, _ in hosts.most_common() if host_belongs_to_brand(brand, host)]
    return f"https://{own[0]}/" if own else None


def brand_sites(rows: list[dict], sources: dict[str, dict]) -> dict[str, str | None]:
    """Brand name -> its site (or None), from the source pages of the brand's products."""
    pages: dict[str, list[str]] = {}
    for row in rows:
        pages.setdefault(row["Brand"], [])
        source = sources.get(row["Product_ID"]) or {}
        if source.get("page"):
            pages[row["Brand"]].append(source["page"])
    return {brand: brand_site(brand, urls) for brand, urls in pages.items()}


def parse_sites(values: Iterable[str]) -> dict[str, str]:
    """["MSR=https://www.msrgear.com"] -> {"MSR": "https://www.msrgear.com/"}."""
    sites = {}
    for value in values:
        brand, sep, url = value.partition("=")
        url = url.strip()
        parsed = urlparse(url)
        if not sep or not brand.strip() or parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ValueError(f'--site needs "Brand=https://site", got "{value}"')
        sites[brand.strip()] = f"{parsed.scheme}://{parsed.netloc}/"
    return sites


def icon_size(icon: dict) -> int:
    """Best guess of an icon's pixel size before downloading it."""
    if "svg" in icon.get("type", "") or urlparse(icon["url"]).path.lower().endswith(".svg"):
        return VECTOR_SIZE
    sizes = [int(w) for w, h in re.findall(r"(\d+)x(\d+)", icon.get("sizes", "")) if w == h]
    if sizes:
        return max(sizes)
    return 180 if "apple-touch-icon" in icon.get("rel", "") else 0


def rank_icons(icons: Iterable[dict]) -> list[dict]:
    """Biggest first, one entry per URL (keeping the entry that says the larger size)."""
    best: dict[str, dict] = {}
    for icon in icons:
        current = best.get(icon["url"])
        if current is None or icon_size(icon) > icon_size(current):
            best[icon["url"]] = icon
    return sorted(best.values(), key=icon_size, reverse=True)


def assess(png: bytes) -> str | None:
    """Why a rendered logo would not show on a light tile, or None when it would."""
    with Image.open(io.BytesIO(png)) as image:
        rgba = image.convert("RGBA")
    data = rgba.tobytes()
    total = len(data) // 4
    opaque = ink = 0
    for i in range(0, len(data), 4):
        r, g, b, a = data[i], data[i + 1], data[i + 2], data[i + 3]
        if a > 128:
            opaque += 1
            if (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < INK_LUMINANCE:
                ink += 1
    if opaque < total * MIN_INK_SHARE:
        return "blank"
    if ink < total * MIN_INK_SHARE:
        return "too light for a light tile"
    box = rgba.getchannel("A").point(lambda a: 255 if a > 128 else 0).getbbox()
    box_area = (box[2] - box[0]) * (box[3] - box[1]) if box else total
    light_share = (opaque - ink) / opaque
    if light_share > MAX_LIGHT_SHARE and opaque / box_area < SOLID_BOX_FILL:
        return "mostly white, made for a dark header"
    return None


def svg_data_url(markup: str) -> str:
    if "xmlns=" not in markup.split(">", 1)[0]:
        markup = markup.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"', 1)
    return "data:image/svg+xml;base64," + base64.b64encode(markup.encode("utf-8")).decode("ascii")


def raster_too_small(data: bytes) -> bool:
    try:
        with Image.open(io.BytesIO(data)) as image:
            # An .ico holds several sizes; Pillow opens the largest.
            return min(image.size) < MIN_RASTER
    except (UnidentifiedImageError, OSError):
        return True


# ------------------------------------------------------------------ browser

# Runs in the brand's page: header logos (img or inline svg) and icon links.
COLLECT_JS = r"""
(brand) => {
  const squash = (s) => (s || '').toString().toLowerCase().replace(/[^a-z0-9]/g, '');
  const target = squash(brand);
  const logos = [];
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 48 && r.height >= 12 && r.top < 400 && getComputedStyle(el).visibility !== 'hidden';
  };
  const words = (el) => {
    const link = el.closest('a, button');
    return [el.getAttribute('alt'), el.getAttribute('aria-label'), el.getAttribute('title'), el.id,
      el.getAttribute('class'), el.getAttribute('src'), link && link.getAttribute('aria-label'),
      link && link.getAttribute('title'), link && link.getAttribute('class')]
      .map((w) => (w || '').toString().toLowerCase()).join(' ');
  };
  // Header controls that are not the logo.
  const control = /search|cart|bag|basket|account|user|menu|hamburger|close|flag|country|locale|region|language|wishlist|heart|store-locator|location/;
  const homeLink = (el) => {
    const link = el.closest('a[href]');
    if (!link) return false;
    const url = new URL(link.href, location.href);
    return url.host === location.host && /^\/([a-z]{2}([-_][a-z]{2})?\/?)?$/i.test(url.pathname);
  };
  const score = (el) => {
    const text = words(el);
    if (control.test(text)) return 0;
    const inLogoBox = el.closest('[class*="logo" i],[id*="logo" i]') ? 1 : 0;
    return (homeLink(el) ? 3 : 0) + (text.includes('logo') || inLogoBox ? 2 : 0) +
      (target && squash(text).includes(target) ? 2 : 0);
  };
  const selector = 'header img, header svg, nav img, nav svg, a[href="/"] img, a[href="/"] svg, ' +
    '[class*="logo" i] img, [class*="logo" i] svg, img[alt*="logo" i]';
  const ranked = [...new Set(document.querySelectorAll(selector))]
    .filter((el) => !(el.tagName.toLowerCase() === 'svg' && el.parentElement && el.parentElement.closest('svg')))
    .filter(shown)
    .map((el) => [el, score(el)])
    .filter(([, s]) => s >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([el]) => el);
  for (const el of ranked) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'img') {
      const src = el.currentSrc || el.src;
      if (src) logos.push({ kind: 'header logo', url: src });
    } else {
      const copy = el.cloneNode(true);
      const box = el.getBoundingClientRect();
      if (!copy.getAttribute('viewBox')) copy.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
      copy.setAttribute('width', String(box.width));
      copy.setAttribute('height', String(box.height));
      copy.setAttribute('style', `color: ${getComputedStyle(el).color}`);
      logos.push({ kind: 'header logo', svg: copy.outerHTML });
    }
  }
  const icons = [...document.querySelectorAll(
    'link[rel~="icon" i], link[rel="apple-touch-icon" i], link[rel="apple-touch-icon-precomposed" i]'
  )].map((l) => ({ url: l.href, sizes: l.getAttribute('sizes') || '', type: l.getAttribute('type') || '',
    rel: (l.getAttribute('rel') || '').toLowerCase() }));
  const manifest = document.querySelector('link[rel="manifest"]');
  return { logos, icons, manifest: manifest ? manifest.href : null };
}
"""

RENDER_HTML = """<!doctype html><html><body style="margin:0;background:transparent">
<div style="width:{c}px;height:{c}px;display:grid;place-items:center">
<img id="logo" src="{src}" style="width:{s}px;height:{s}px;object-fit:contain"></div></body></html>"""


def download(context: Any, url: str) -> tuple[bytes, str] | None:
    """(body, content type) for an image URL, or None."""
    try:
        response = context.request.get(url, timeout=20_000, max_redirects=5)
    except Exception:  # network errors, timeouts, bad TLS
        return None
    kind = response.headers.get("content-type", "").split(";")[0].strip().lower()
    body = response.body() if response.ok else b""
    looks_like_image = kind.startswith("image/") or url.lower().split("?")[0].endswith((".svg", ".ico", ".png"))
    if not body or len(body) > MAX_DOWNLOAD_BYTES or not looks_like_image:
        return None
    return body, kind


def manifest_icons(context: Any, manifest_url: str | None) -> list[dict]:
    if not manifest_url:
        return []
    try:
        response = context.request.get(manifest_url, timeout=15_000)
        data = response.json() if response.ok else {}
    except Exception:  # unreachable or not JSON
        return []
    icons = data.get("icons", []) if isinstance(data, dict) else []
    return [
        {"url": urljoin(manifest_url, i["src"]), "sizes": i.get("sizes", ""), "type": i.get("type", ""),
         "rel": "manifest"}
        for i in icons if isinstance(i, dict) and isinstance(i.get("src"), str)
    ]


def render(render_page: Any, src: str) -> bytes | None:
    """The image drawn centred on a transparent CANVAS x CANVAS PNG, or None if it does not load."""
    render_page.set_content(RENDER_HTML.format(c=CANVAS, s=CANVAS - 2 * MARGIN, src=src))
    loaded = render_page.evaluate(
        "() => document.getElementById('logo').decode().then(() => true, () => false)"
    )
    if not loaded:
        return None
    return render_page.screenshot(omit_background=True, clip={"x": 0, "y": 0, "width": CANVAS, "height": CANVAS})


def candidate_sources(context: Any, found: dict) -> Iterable[tuple[dict, str]]:
    """(candidate, image src for the render page), header logos first, then icons."""
    for logo in found["logos"]:
        if "svg" in logo:
            yield logo, svg_data_url(logo["svg"])
            continue
        fetched = download(context, logo["url"])
        if fetched:
            body, kind = fetched
            yield logo, f"data:{kind or 'image/png'};base64,{base64.b64encode(body).decode('ascii')}"
    for icon in rank_icons(found["icons"] + manifest_icons(context, found["manifest"])):
        fetched = download(context, icon["url"])
        if not fetched:
            continue
        body, kind = fetched
        if icon_size(icon) < VECTOR_SIZE and "svg" not in kind and raster_too_small(body):
            continue
        yield {"kind": "site icon", "url": icon["url"]}, (
            f"data:{kind or 'image/png'};base64,{base64.b64encode(body).decode('ascii')}"
        )


def fetch_logo(page: Any, render_page: Any, context: Any, brand: str, site: str) -> tuple[bytes, dict] | None:
    try:
        page.goto(site, wait_until="domcontentloaded", timeout=30_000)
        page.wait_for_timeout(2_000)  # let the header render
        found = page.evaluate(COLLECT_JS, brand)
        # Icon links are relative to the page the site ended up on.
        page_url = page.url
    except Exception as err:  # site down, blocked, or the page script failed
        print(f"  could not open {site}: {err.__class__.__name__}")
        return None
    print(f"  found {len(found['logos'])} header logo(s), {len(found['icons'])} icon link(s)"
          f"{', a manifest' if found['manifest'] else ''}")
    for candidate, src in candidate_sources(context, found):
        png = render(render_page, src)
        problem = assess(png) if png else "did not load"
        if problem is None:
            return png, {**candidate, "page": page_url}
        print(f"  skipped a {candidate['kind']}: {problem}")
    return None


# ------------------------------------------------------------------ CLI

def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fetch a 512 x 512 PNG logo per brand from its own website.")
    parser.add_argument("--csv", type=Path, default=HERE / "hiking_gear_products.csv")
    parser.add_argument("--sources", type=Path, default=HERE / "images" / "sources.json",
                        help="Product photo sources that say which page each photo came from")
    parser.add_argument("--out-dir", type=Path, default=HERE / "logos")
    parser.add_argument("--site", action="append", default=[],
                        help='"Brand=https://site" for a brand whose site is not in the sources. Repeatable')
    parser.add_argument("--only", help="Comma-separated brand slugs to fetch, for example msr,osprey")
    parser.add_argument("--force", action="store_true", help="Fetch again even if a logo file exists")
    parser.add_argument("--list", action="store_true", help="Print each brand's site and fetch nothing")
    parser.add_argument("--delay", type=float, default=2.0, help="Seconds between sites (plus jitter)")
    parser.add_argument("--headless", action="store_true", help="Hide the browser (some sites block it)")
    parser.add_argument("--channel", default="chrome",
                        help='Browser channel: "chrome" (installed Chrome) or "" for Playwright Chromium')
    return parser.parse_args(argv)


def read_brand_rows(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        keys = {header_key(f): f for f in reader.fieldnames or []}
        if not {"productid", "brand"} <= set(keys):
            raise ValueError(f"{path.name} needs Product_ID and Brand columns.")
        return [{"Product_ID": row[keys["productid"]].strip(), "Brand": row[keys["brand"]].strip()}
                for row in reader if row[keys["brand"]].strip()]


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        rows = read_brand_rows(args.csv)
        overrides = parse_sites(args.site)
        sources = json.loads(args.sources.read_text()) if args.sources.exists() else {}
    except (OSError, ValueError) as err:
        print(err, file=sys.stderr)
        return 1

    sites = {**brand_sites(rows, sources), **{b: s for b, s in overrides.items() if b in {r["Brand"] for r in rows}}}
    only = {s.strip() for s in args.only.split(",")} if args.only else None
    brands = sorted(b for b in sites if only is None or slugify(b) in only)

    if args.list:
        for brand in brands:
            print(f"{slugify(brand):24} {sites[brand] or '(no own site in the sources; use --site)'}")
        return 0

    args.out_dir.mkdir(parents=True, exist_ok=True)
    record_path = args.out_dir / "sources.json"
    record = json.loads(record_path.read_text()) if record_path.exists() else {}
    todo = [b for b in brands if sites[b] and (args.force or not (args.out_dir / f"{slugify(b)}.png").exists())]
    no_site = [b for b in brands if not sites[b]]
    print(f"{len(todo)} brands to fetch. {len(no_site)} have no site of their own in the sources.")

    from playwright.sync_api import sync_playwright

    saved, missed = 0, []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.channel or None, headless=args.headless)
        context = browser.new_context(locale="en-US", viewport={"width": 1366, "height": 900})
        page = context.new_page()
        render_page = browser.new_page(viewport={"width": CANVAS, "height": CANVAS}, device_scale_factor=1)
        try:
            for number, brand in enumerate(todo, start=1):
                slug = slugify(brand)
                print(f"[{number}/{len(todo)}] {brand} from {sites[brand]}")
                result = fetch_logo(page, render_page, context, brand, sites[brand])
                if result is None:
                    missed.append(slug)
                    print("  no usable logo")
                else:
                    png, candidate = result
                    (args.out_dir / f"{slug}.png").write_bytes(png)
                    record[slug] = {
                        "brand": brand,
                        "site": sites[brand],
                        "page": candidate["page"],
                        "kind": candidate["kind"],
                        "logo": candidate.get("url") or "inline SVG in the page header",
                        "fetchedAt": datetime.now(timezone.utc).isoformat(),
                    }
                    record_path.write_text(json.dumps(record, indent=2))
                    saved += 1
                    print(f"  saved {slug}.png ({candidate['kind']})")
                if number < len(todo):
                    time.sleep(args.delay + random.uniform(0, args.delay / 2))
        except KeyboardInterrupt:
            print("\nStopped. Run again to continue where it left off.")
        finally:
            browser.close()

    print(f"Saved {saved} logos. No usable logo for {len(missed)}: {', '.join(missed) or 'none'}.")
    if no_site:
        print("No site in the sources (these keep their name as a wordmark): "
              + ", ".join(slugify(b) for b in no_site))
    return 0


if __name__ == "__main__":
    sys.exit(main())
