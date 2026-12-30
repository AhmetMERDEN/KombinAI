"""Reproducible photo studio inputs. No user photos are read."""

import json
from collections import Counter
from itertools import product
from pathlib import Path
from sys import argv

from PIL import Image, ImageDraw


CATEGORIES = ("top", "bottom", "one_piece", "outerwear")
MODES = ("flat_lay", "hanger")
SPLITS = ("development", "evaluation")
HARD = ("incomplete", "pattern", "hanger", "asymmetry", "footwear", "accessory")


def validate_manifest(rows: list[dict]) -> bool:
    seen = set()
    groups = Counter()
    hard = Counter()
    for row in rows:
        if not isinstance(row, dict):
            return False
        code = row.get("product_id")
        category, mode = row.get("category"), row.get("mode")
        split, defect = row.get("split"), row.get("defect")
        if not isinstance(code, str) or not code.strip() or code.strip().casefold() in seen:
            return False
        seen.add(code.strip().casefold())
        if mode not in MODES:
            return False
        if split == "hard":
            if defect not in HARD or (defect == "hanger" and mode != "hanger"):
                return False
            if defect in ("footwear", "accessory"):
                if category != defect:
                    return False
            elif category not in CATEGORIES:
                return False
            hard[defect] += 1
        elif split in SPLITS and category in CATEGORIES and defect in ("none", "tilt"):
            groups[category, mode, split] += 1
        else:
            return False

    return (hard.total() >= 20 and all(hard[label] for label in HARD)
            and all(groups[key] >= 5 for key in product(CATEGORIES, MODES, SPLITS)))


def synthetic_manifest() -> list[dict]:
    rows = []

    def add(category, mode, split, defect):
        rows.append(dict(product_id=f"SYN-{len(rows) + 1:03}", category=category,
                         mode=mode, split=split, defect=defect))

    for category, mode, split in product(CATEGORIES, MODES, SPLITS):
        for defect in ("none", "none", "tilt", "tilt", "tilt"):
            add(category, mode, split, defect)

    for index, category in enumerate(CATEGORIES):
        for defect in HARD[:4]:
            mode = "hanger" if defect == "hanger" else MODES[index % 2]
            add(category, mode, "hard", defect)
    for category in ("footwear", "accessory"):
        for _ in range(2):
            add(category, "flat_lay", "hard", category)
    return rows


def synthetic_image(row: dict) -> Image.Image:
    """Render a synthetic product with stable colour, cut and presentation."""
    number = int(row["product_id"].split("-")[1])
    category, defect = row["category"], row["defect"]
    background = "#eeeae1"
    image = Image.new("RGB", (600, 800), background)
    draw = ImageDraw.Draw(image)
    colour = (35 + number * 47 % 160, 40 + number * 73 % 150, 60 + number * 31 % 150)
    width = 120 + number * 13 % 45
    left, right = 300 - width, 300 + width
    hem = 510 + number * 17 % 80
    if category in ("one_piece", "outerwear", "bottom"):
        hem += 125
    offset = 90 if defect == "asymmetry" else 0

    if row["mode"] == "hanger":
        stroke = 18 if defect == "hanger" else 8
        draw.arc((264, 45, 336, 117), 90, 360, "#524638", stroke)
        draw.line([(300, 115), (300, 135), (100, 226), (500, 226), (300, 135)],
                  "#524638", stroke)

    if category == "footwear":
        draw.polygon([(left, 290), (265, 290), (355, 400), (500, 450),
                      (520, 510), (left, 510)], colour)
        draw.rectangle((left, 510, 520, 530), "#433d36")
    elif category == "accessory":
        draw.arc((210, 195, 390, 435), 180, 360, colour, 20)
        draw.rounded_rectangle((left, 300, right, hem), 24, colour)
    elif category == "bottom":
        draw.polygon([(left, 215), (right, 215), (right, hem - offset), (332, hem - offset),
                      (300, 380), (268, hem), (left, hem)], colour)
        draw.line((left, 245, right, 245), "#363330", 5)
    else:
        flare = 65 if category == "one_piece" else 0
        sleeve = 490 if category == "outerwear" else 340
        draw.polygon([(240, 160), (300, 210), (360, 160), (right, 195),
                      (550, sleeve), (right + 40, sleeve + 35), (right, 315),
                      (right + flare, hem - offset), (left - flare, hem), (left, 315),
                      (left - 40, sleeve + 35), (50, sleeve), (left, 195)], colour)
        if category == "outerwear":
            draw.line((300, 210, 300, hem - offset // 2), "#353535", 6)
    if defect == "pattern":
        for y in range(270, 360, 24):
            draw.line((left + 10, y, right - 10, y), "#fff3cb", 10)
    if defect == "incomplete":
        return image.crop((0, 0, 600, hem - 80))
    if defect == "tilt":
        return image.rotate(8 if number % 2 else -8, Image.Resampling.BICUBIC,
                            fillcolor=background)
    return image


if __name__ == "__main__":
    output = Path(argv[1])
    rows = synthetic_manifest()
    if not validate_manifest(rows):
        raise ValueError("Invalid synthetic manifest")
    output.mkdir()
    for row in rows:
        synthetic_image(row).save(output / f"{row['product_id']}.jpg", quality=95)
    (output / "manifest.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")
