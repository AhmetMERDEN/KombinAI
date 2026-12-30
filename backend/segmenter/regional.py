"""Independent #115 blind round. Never replace the frozen #106 cohort."""

import json
from base64 import b64encode
from pathlib import Path
from secrets import SystemRandom, token_hex
from sys import argv
from unittest.mock import patch

from PIL import Image, ImageDraw, ImageOps

from benchmark import prepare_rows, reveal_rows, write_json


PHOTOS = ("IMG_20261223_134203_144.jpg", "IMG_20261223_134244_027.jpg", "IMG_20261223_134303_507.jpg")


def manifest(version=1):
    if version not in (1, 2):
        raise ValueError("Unknown regional round")
    # REG-025 through REG-048 are diagnostic cases, never blind votes.
    start = 0 if version == 1 else 48
    offsets = (6, -10, -8, 12, -6, 10, 8, -12) if version == 1 else (9, -5, 11, -7, 5, -11, 7, -9)
    rows = []
    for defect in ("sleeve", "shoulder_sleeve", "hem"):
        for offset in offsets:
            rows.append(dict(product_id=f"REG-{start+len(rows)+1:03}", mode="flat_lay",
                             category="bottom" if defect == "hem" else "top",
                             split="evaluation", defect=defect, offset=offset))
    for i, photo in enumerate(PHOTOS):
        rows.append(dict(product_id=f"IMG-{start+i+1:03}", mode="flat_lay", photo=photo,
                         category="bottom" if i == 2 else "top", split="hard", defect="none"))
    return rows


def render(row):
    """Move only the named right-side vertices. Mirror negative offsets."""
    n = int(row["product_id"].split("-")[1])
    drop = abs(row["offset"])
    image = Image.new("RGB", (600, 800), "#eeeae1")
    draw = ImageDraw.Draw(image)
    colour = (38 + n * 37 % 145, 45 + n * 57 % 135, 50 + n * 31 % 155)
    left = 144 + n * 11 % 35
    right = 600 - left
    if row["defect"] == "hem":
        hem = 635 + n * 17 % 66
        draw.polygon([(left, 215), (right, 215), (right, hem + drop), (332, hem + drop),
                      (300, 380), (268, hem), (left, hem)], colour)
        draw.line((left, 245, right, 245), "#363330", 5)
    else:
        sleeve = 324 + n * 7 % 42
        shoulder = drop if row["defect"] == "shoulder_sleeve" else 0
        hem = 530 + n * 19 % 58
        draw.polygon([(240, 160), (300, 210), (360, 160), (right, 195 + shoulder),
                      (550, sleeve + drop), (right + 40, sleeve + 35 + drop),
                      (right, 315), (right, hem), (left, hem), (left, 315),
                      (left - 40, sleeve + 35), (50, sleeve), (left, 195)], colour)
    return ImageOps.mirror(image) if row["offset"] < 0 else image


def prepare(dest, photos, version=1):
    import server

    dest.mkdir()
    old, new = dest / "old", dest / "new"
    old.mkdir()
    new.mkdir()
    rows = manifest(version)
    write_json(dest / "manifest.json", rows)
    flags = {}
    for row in rows:
        code = row["product_id"]
        name = code + ".jpg"
        if "photo" in row:
            with Image.open(photos / row["photo"], formats=["JPEG"]) as source:
                image = ImageOps.exif_transpose(source).convert("RGB")
                image.thumbnail((1600, 1600))
                image.save(dest / name, quality=85)
        else:
            render(row).save(dest / name, quality=95)
        body = (dest / name).read_bytes()
        flags[code] = False
        try:
            layers = server._mask(body, True)
            with patch.object(server, "_mask", return_value=layers):
                for folder in (old, new):
                    with patch.object(server, "GEOMETRY_ENABLED", folder == new):
                        result, _ = server.studio(body, row["category"], "flat")
                        (folder / name).write_bytes(result)
            flags[code] = (old / name).read_bytes() != (new / name).read_bytes()
        except ValueError:
            print("Failed pair", code)
    write_json(new / "applied.json", flags)
    prepare_rows(rows, dest, old, new, dest / "round")
    bundle(dest / "round", version)


def score_round(dest, version=1):
    return reveal_rows(dest, manifest(version), require_change=True)


def bundle(dest, version=1):
    template = Path(__file__).with_name("review.html").read_text(encoding="utf-8")
    cards = []
    for row in manifest(version):
        code = row["product_id"]
        path = dest / "sheets" / (code + ".jpg")
        if path.exists():
            cards.append([code, b64encode(path.read_bytes()).decode("ascii")])
    if not cards:
        raise ValueError("No valid comparison cards")
    SystemRandom().shuffle(cards)
    for reviewer in (1, 2):
        data = dict(cards=cards, reviewer=reviewer, storage=token_hex(16), version=version)
        with (dest / f"AB-{reviewer}.html").open("x", encoding="utf-8") as file:
            file.write(template.replace("/*ROUND*/", json.dumps(data)))


if __name__ == "__main__":
    if argv[1] == "prepare":
        prepare(Path(argv[2]), Path(argv[3]), int(argv[4]) if len(argv) > 4 else 1)
    elif argv[1] == "score":
        print(json.dumps(score_round(Path(argv[2]), int(argv[3]) if len(argv) > 3 else 1), indent=2))
    else:
        raise SystemExit("Expected prepare or score")
