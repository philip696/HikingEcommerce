"""Pure helpers of seed/fetch_logos.py (the browser part is not run in tests)."""

import io

import pytest
from PIL import Image

import fetch_logos


def png(color: tuple[int, int, int, int], box: tuple[int, int, int, int] | None = None) -> bytes:
    """A 512 px transparent PNG, optionally with one filled rectangle."""
    image = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    if box:
        image.paste(Image.new("RGBA", (box[2] - box[0], box[3] - box[1]), color), box[:2])
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


@pytest.mark.parametrize(("brand", "host", "expected"), [
    ("Patagonia", "www.patagonia.com.au", True),
    ("KEEN", "www.keenfootwear.co.uk", True),
    ("Osprey", "ospreyaustralia.com.au", True),
    ("Sea to Summit", "seatosummit.com", True),
    ("Arc'teryx", "arcteryx.co.nz", True),
    ("Cotopaxi", "eu.cotopaxi.com", True),
    ("MSR", "www.cmsretail.com", False),
    ("Gregory", "www.backcountry.com", False),
    ("", "www.example.com", False),
])
def test_host_belongs_to_brand(brand, host, expected):
    assert fetch_logos.host_belongs_to_brand(brand, host) is expected


def test_brand_site_picks_the_brands_own_domain_most_used():
    pages = [
        "https://www.backcountry.com/osprey-exos",
        "https://ospreyaustralia.com.au/products/exos-58",
        "https://ospreyaustralia.com.au/products/talon-22",
        "https://www.osprey.com/us/en/product/atmos",
    ]
    assert fetch_logos.brand_site("Osprey", pages) == "https://ospreyaustralia.com.au/"
    assert fetch_logos.brand_site("Osprey", ["https://www.ebay.com/itm/1"]) is None
    assert fetch_logos.brand_site("Osprey", ["not a url", ""]) is None


def test_brand_sites_reads_sources_per_brand():
    rows = [{"Product_ID": "A1", "Brand": "Patagonia"}, {"Product_ID": "A2", "Brand": "MSR"}]
    sources = {
        "A1": {"page": "https://www.patagonia.com/product/x"},
        "A2": {"page": "https://www.rei.com/product/y"},
    }
    assert fetch_logos.brand_sites(rows, sources) == {"Patagonia": "https://www.patagonia.com/", "MSR": None}


def test_parse_site_overrides():
    assert fetch_logos.parse_sites(["MSR=https://www.msrgear.com", " Soto = https://sotooutdoors.com/ "]) == {
        "MSR": "https://www.msrgear.com/",
        "Soto": "https://sotooutdoors.com/",
    }
    with pytest.raises(ValueError):
        fetch_logos.parse_sites(["MSR"])
    with pytest.raises(ValueError):
        fetch_logos.parse_sites(["MSR=ftp://msrgear.com"])


@pytest.mark.parametrize(("icon", "size"), [
    ({"url": "https://x.co/i.svg", "sizes": "", "type": "image/svg+xml", "rel": "icon"}, fetch_logos.VECTOR_SIZE),
    ({"url": "https://x.co/i.png", "sizes": "any", "type": "", "rel": "icon"}, 0),
    ({"url": "https://x.co/i.png", "sizes": "16x16 192x192", "type": "", "rel": "icon"}, 192),
    ({"url": "https://x.co/a.png", "sizes": "", "type": "", "rel": "apple-touch-icon"}, 180),
    ({"url": "https://x.co/favicon.ico", "sizes": "", "type": "", "rel": "icon"}, 0),
])
def test_icon_size(icon, size):
    assert fetch_logos.icon_size(icon) == size


def test_rank_icons_puts_vectors_and_big_icons_first_and_drops_duplicates():
    icons = [
        {"url": "https://x.co/16.png", "sizes": "16x16", "type": "", "rel": "icon"},
        {"url": "https://x.co/a.png", "sizes": "", "type": "", "rel": "apple-touch-icon"},
        {"url": "https://x.co/512.png", "sizes": "512x512", "type": "", "rel": "manifest"},
        {"url": "https://x.co/i.svg", "sizes": "", "type": "image/svg+xml", "rel": "icon"},
        {"url": "https://x.co/a.png", "sizes": "180x180", "type": "", "rel": "apple-touch-icon"},
    ]
    assert [i["url"] for i in fetch_logos.rank_icons(icons)] == [
        "https://x.co/i.svg", "https://x.co/512.png", "https://x.co/a.png", "https://x.co/16.png",
    ]


def test_assess_accepts_a_dark_mark_and_rejects_blank_or_light_ones():
    assert fetch_logos.assess(png((31, 43, 40, 255), (100, 200, 412, 312))) is None
    assert fetch_logos.assess(png((0, 0, 0, 0))) == "blank"
    assert fetch_logos.assess(png((255, 255, 255, 255), (100, 200, 412, 312))) == "too light for a light tile"
    # A dark logo on its own white box is fine.
    image = Image.new("RGBA", (512, 512), (255, 255, 255, 255))
    image.paste(Image.new("RGBA", (300, 60), (20, 20, 20, 255)), (106, 226))
    out = io.BytesIO()
    image.save(out, "PNG")
    assert fetch_logos.assess(out.getvalue()) is None


def test_svg_data_url_adds_the_namespace():
    url = fetch_logos.svg_data_url('<svg viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>')
    assert url.startswith("data:image/svg+xml;base64,")
    assert b'xmlns="http://www.w3.org/2000/svg"' in fetch_logos.base64.b64decode(url.split(",", 1)[1])


def test_assess_rejects_a_cut_out_logo_that_is_mostly_white():
    # White letters with a small coloured mark, on transparent: made for a dark header.
    image = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    for x in range(100, 420, 40):
        image.paste(Image.new("RGBA", (24, 60), (255, 255, 255, 255)), (x, 226))
    image.paste(Image.new("RGBA", (40, 40), (200, 30, 30, 255)), (40, 236))
    out = io.BytesIO()
    image.save(out, "PNG")
    assert fetch_logos.assess(out.getvalue()) == "mostly white, made for a dark header"
