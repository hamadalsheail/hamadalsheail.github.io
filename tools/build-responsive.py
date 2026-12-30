#!/usr/bin/env python3
"""Make the small copies of the photos that phones and grids load.

    python3 tools/build-responsive.py            # only the missing copies
    python3 tools/build-responsive.py --force    # all of them, after replacing a photo

Covers the series photos used in photography.html, everything in img/gallery/,
and the printed zines on /zine (img/zine-*.jpg). Copies go to img/w/<width>/<name>.webp; the originals are not
touched, and the photo viewer still opens them. Needs Pillow.
"""

import re
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
WIDTHS = (500, 1100)
QUALITY = 92  # lower settings smooth away the film grain in skies
EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def sources():
    page = (ROOT / "photography.html").read_text(encoding="utf-8")
    series = [ROOT / "img" / name for name in re.findall(r'include photo\.html src="([^"]+)"', page)]
    gallery = [p for p in sorted((ROOT / "img" / "gallery").iterdir()) if p.suffix.lower() in EXTENSIONS]
    zine = sorted((ROOT / "img").glob("zine-*.jpg"))
    return series + gallery + zine


def build(force=False) -> int:
    made = 0
    for path in sources():
        todo = [w for w in WIDTHS if force or not (ROOT / f"img/w/{w}/{path.stem}.webp").exists()]
        if not todo:
            continue
        with Image.open(path) as original:
            profile = original.info.get("icc_profile")
            photo = ImageOps.exif_transpose(original).convert("RGB")
        for width in todo:
            out = ROOT / f"img/w/{width}/{path.stem}.webp"
            out.parent.mkdir(parents=True, exist_ok=True)
            height = round(photo.height * width / photo.width)
            small = photo.resize((width, height), Image.LANCZOS)
            small.save(out, "WEBP", quality=QUALITY, method=6, **({"icc_profile": profile} if profile else {}))
            made += 1
    return made


if __name__ == "__main__":
    print(f"Wrote {build('--force' in sys.argv[1:])} file(s) to img/w/.")
