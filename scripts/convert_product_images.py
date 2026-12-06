#!/usr/bin/env python3
"""Resize and compress generated product images to 800x800 <=120 KB WebP assets."""
import sys
from pathlib import Path

from PIL import Image

SLUGS = [
    "wireless-over-ear-headphones",
    "compact-bluetooth-speaker",
    "usb-desk-microphone",
    "ergonomic-wireless-mouse",
    "mechanical-compact-keyboard",
    "adjustable-laptop-stand",
    "braided-charging-cable",
    "compact-wall-charger",
    "portable-power-bank",
    "fitness-activity-band",
    "smart-desk-lamp",
    "digital-smart-scale",
    "portable-external-drive",
    "multiport-usb-hub",
    "dual-band-travel-router",
]

MAX_BYTES = 120 * 1024


def find_source_image(src_dir: Path, slug: str) -> Path:
    prefix = slug.replace("-", "_")
    candidates = sorted(
        list(src_dir.glob(f"{prefix}*.jpg"))
        + list(src_dir.glob(f"{prefix}*.png"))
        + list(src_dir.glob(f"{slug}*.jpg"))
        + list(src_dir.glob(f"{slug}*.png")),
        key=lambda p: p.stat().st_mtime,
    )
    if not candidates:
        raise FileNotFoundError(f"No generated source image found for {slug} in {src_dir}")
    return candidates[-1]


def convert_one(src: Path, dest: Path) -> int:
    with Image.open(src) as img:
        rgb = img.convert("RGB")
        side = min(rgb.size)
        left = (rgb.width - side) // 2
        top = (rgb.height - side) // 2
        cropped = rgb.crop((left, top, left + side, top + side))
        resized = cropped.resize((800, 800), Image.Resampling.LANCZOS)

        for quality in (86, 80, 74, 68, 60, 50, 40):
            resized.save(dest, format="WEBP", quality=quality, method=6)
            size = dest.stat().st_size
            if size <= MAX_BYTES:
                return size
    raise RuntimeError(f"{dest.name} still exceeds {MAX_BYTES} bytes ({dest.stat().st_size})")


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: convert_product_images.py <source_dir> <dest_dir>", file=sys.stderr)
        return 2

    src_dir = Path(sys.argv[1])
    dest_dir = Path(sys.argv[2])
    dest_dir.mkdir(parents=True, exist_ok=True)

    converted = 0
    missing = []
    for slug in SLUGS:
        try:
            src = find_source_image(src_dir, slug)
        except FileNotFoundError:
            missing.append(slug)
            continue
        dest = dest_dir / f"{slug}.webp"
        size = convert_one(src, dest)
        converted += 1
        print(f"{dest.name}: {size} bytes (from {src.name})")

    print(f"Converted {converted}/{len(SLUGS)} images. Missing sources: {missing}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
