#!/usr/bin/env python3
"""Verify every seeded product slug has a <=120 KB WebP asset in frontend/public/products/."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PRODUCTS_MAIN = ROOT / "services" / "products" / "app" / "main.py"
ASSETS_DIR = ROOT / "frontend" / "public" / "products"
MAX_BYTES = 120 * 1024


def extract_seed_slugs() -> list[str]:
    source = PRODUCTS_MAIN.read_text(encoding="utf-8")
    slugs = re.findall(r'"/products/([a-z0-9-]+)\.webp"', source)
    if not slugs:
        raise RuntimeError(f"No seeded product image URLs found in {PRODUCTS_MAIN}")
    return slugs


def main() -> int:
    slugs = extract_seed_slugs()
    errors: list[str] = []

    for slug in slugs:
        path = ASSETS_DIR / f"{slug}.webp"
        if not path.is_file():
            errors.append(f"MISSING: {path.relative_to(ROOT)}")
            continue
        size = path.stat().st_size
        if size == 0:
            errors.append(f"EMPTY: {path.relative_to(ROOT)}")
            continue
        if size > MAX_BYTES:
            errors.append(
                f"TOO LARGE ({size} bytes > {MAX_BYTES}): {path.relative_to(ROOT)}"
            )
            continue
        header = path.read_bytes()[:12]
        if header[:4] != b"RIFF" or header[8:12] != b"WEBP":
            errors.append(f"NOT WEBP: {path.relative_to(ROOT)}")

    if errors:
        for err in errors:
            print(err, file=sys.stderr)
        print(f"Asset check failed ({len(errors)}/{len(slugs)} issues).", file=sys.stderr)
        return 1

    print(f"OK: {len(slugs)} product WebP assets verified under {MAX_BYTES // 1024} KB each.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
