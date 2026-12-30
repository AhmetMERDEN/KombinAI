"""Offline #106 synthetic benchmark. Run measurements inside the segmenter image."""

import json
from collections import Counter, defaultdict
from io import BytesIO
from math import ceil
from pathlib import Path
from secrets import choice
from sys import argv
from time import perf_counter

from PIL import Image, ImageOps

from dataset import synthetic_manifest


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def inputs(folder):
    rows = read_json(folder / "manifest.json")
    if rows != synthetic_manifest():
        raise ValueError("Expected the frozen #106 manifest")
    return rows


def defects(source, output):
    """Synthetic proxy only. Compare the area of the dominant garment colour."""
    import numpy as np

    original = np.asarray(Image.open(BytesIO(source)), dtype=np.int16)
    colour = np.median(original[275:305, 255:275], axis=(0, 1))
    # Ignore neutral backgrounds and low-contrast samples.
    if np.max(abs(colour - 229)) < 45 or np.max(abs(colour - [238, 234, 225])) < 45:
        return "low_contrast"

    def area(rgb):
        return (np.max(abs(rgb - colour), axis=2) <= 25).sum()

    before = area(original)
    if before < 10000:
        return "insufficient_colour"
    ratio = area(np.asarray(Image.open(BytesIO(output)), dtype=np.int16)) / before
    if ratio < 0.90:
        return "colour_loss"
    if ratio > 1.10:
        return "colour_gain"
    return "within_range"


def tilted(image, colour):
    """Sample the lower hem away from the central trouser gap on #106 fixtures."""
    heights = []
    for x in (380, 520):
        for y in range(image.height - 1, image.height // 2, -1):
            pixel = image.getpixel((x, y))
            if all(abs(a - b) <= 25 for a, b in zip(pixel, colour)):
                heights.append(y)
                break
        else:
            return None
    return abs(heights[0] - heights[1]) >= 10


def audit(folder, dest):
    totals = Counter()
    for row in inputs(folder):
        if row["defect"] != "tilt":
            continue
        name = row["product_id"] + ".jpg"
        status = None
        if (dest / name).is_file():
            with Image.open(folder / name) as source, Image.open(dest / name) as result:
                status = tilted(result, source.getpixel((270, 290)))
        totals[row["split"], row["category"], row["mode"], status] += 1
    for key, count in totals.items():
        print(*key, count)


def measure(folder, dest):
    import resource
    import server

    rows = inputs(folder)
    dest.mkdir()
    results = []
    for row in rows:
        name = row["product_id"] + ".jpg"
        body = (folder / name).read_bytes()
        start = perf_counter()
        try:
            result = server.segment(body, framed=True)
        except (ValueError, OSError, RuntimeError) as error:
            elapsed = perf_counter() - start
            status = type(error).__name__
            failed = True
        else:
            elapsed = perf_counter() - start
            (dest / name).write_bytes(result)
            status = defects(body, result)
            failed = False
        results.append(dict(**row, seconds=elapsed, failed=failed, status=status))

    times = sorted(row["seconds"] for row in results)
    report = dict(p95=times[ceil(len(times) * 0.95) - 1], total_seconds=sum(times),
                  peak_kib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss, rows=results)
    write_json(dest / "metrics.json", report)
    print({key: value for key, value in report.items() if key != "rows"})


def winner(row):
    votes = row["votes"]
    if type(row["failed"]) is not bool or type(row["applied"]) is not bool:
        raise ValueError("Expected boolean processing flags")
    if row["failed"]:
        if votes or row["applied"]:
            raise ValueError("Failed pairs cannot win or apply a transformation")
        return False
    if row["new_side"] not in ("A", "B") or not isinstance(votes, list):
        raise ValueError("Invalid blind pair")
    if len(votes) < 2 or any(v not in ("A", "B", "tie") for v in votes):
        raise ValueError("Expected A, B or tie")
    if len(votes) != (2 if votes[0] == votes[1] else 3):
        raise ValueError("Use a third vote only on disagreement")
    return votes[-1] == row["new_side"]


def summarize(rows):
    eligible = [row for row in rows if row["split"] == "evaluation" and row["defect"] != "none"]
    wins = sum(row["won"] for row in eligible)
    applied = sum(row["applied"] for row in rows)
    critical = sum(bool(row["critical"]) for row in rows)
    preference = wins / len(eligible) if eligible else None
    return dict(total=len(rows), failed=sum(row["failed"] for row in rows),
                applied=applied, application_rate=applied / len(rows) if rows else None,
                wins=wins, eligible=len(eligible), preference=preference, critical=critical,
                passed=preference is not None and preference >= 0.60 and critical == 0)


def score(votes: list[dict]) -> dict:
    """One row per product, including failures. Only pre-labelled evaluation defects vote toward preference."""
    groups = defaultdict(list)
    rows = []
    for vote in votes:
        if not isinstance(vote["critical"], list):
            raise ValueError("Expected a list of critical changes")
        row = dict(vote, won=winner(vote))
        rows.append(row)
        groups[f"{row['category']}/{row['mode']}"].append(row)
    return dict(**summarize(rows), groups={key: summarize(group) for key, group in groups.items()})


def make_sheet(original, paths):
    if not all(path.is_file() for path in paths):
        return None
    sheet = Image.new("RGB", (2700, 1200), "white")
    for index, path in enumerate([original, *paths]):
        with Image.open(path, formats=["JPEG"]) as image:
            frame = ImageOps.pad(image.convert("RGB"), (900, 1200), color="white")
            sheet.paste(frame, (900 * index, 0))
    return sheet


def prepare(folder, old, new, dest):
    """Only share the sheets directory. The coordinator keeps the side key."""
    prepare_rows(inputs(folder), folder, old, new, dest)


def prepare_rows(rows, folder, old, new, dest):
    applied = read_json(new / "applied.json")
    if not isinstance(applied, dict) or set(applied) != {r["product_id"] for r in rows}:
        raise ValueError("Supply application flags for every product")
    dest.mkdir()
    sheets = dest / "sheets"
    sheets.mkdir()
    ballots = {}
    for row in rows:
        code = row["product_id"]
        name = code + ".jpg"
        side = choice(("A", "B"))
        paths = [new / name, old / name] if side == "A" else [old / name, new / name]
        if type(applied[code]) is not bool:
            raise ValueError(f"Invalid application flag for {code}")
        try:
            sheet = make_sheet(folder / name, paths)
        except (OSError, Image.DecompressionBombError):
            sheet = None
        if sheet is None:
            row.update(new_side=side, failed=True, applied=False)
            continue
        sheet.save(sheets / name, quality=95)
        row.update(new_side=side, failed=False, applied=applied[code])
        ballots[code] = {"vote": None, "A": [], "B": []}
    write_json(sheets / "ballot.json", ballots)
    write_json(dest / "key.json", rows)


def reveal(dest):
    return reveal_rows(dest, synthetic_manifest())


def reveal_rows(dest, expected_rows, *, require_change=False):
    rows = read_json(dest / "key.json")
    for row, expected in zip(rows, expected_rows, strict=True):
        if any(row.get(key) != value for key, value in expected.items()):
            raise ValueError("Changed evaluation set")
    first, second, third = [read_json(dest / name) for name in ("1.json", "2.json", "3.json")]
    for row in rows:
        code = row["product_id"]
        row.update(votes=[], critical=[])
        if row["failed"]:
            continue
        ballots = [first[code], second[code]]
        if ballots[0]["vote"] != ballots[1]["vote"]:
            ballots.append(third[code])
        for ballot in ballots:
            row["votes"].append(ballot["vote"])
            changes = ballot[row["new_side"]]
            if not isinstance(changes, list):
                raise ValueError(f"Expected critical change list for {code}")
            row["critical"].extend(changes)
        if require_change and not row["applied"]:
            winner(row)  # Validate the votes before treating identical JPEGs as ties.
            row["votes"] = ["tie", "tie"]
    return score(rows)


if __name__ == "__main__":
    if argv[1] == "measure":
        measure(Path(argv[2]), Path(argv[3]))
    elif argv[1] == "audit":
        audit(Path(argv[2]), Path(argv[3]))
    elif argv[1] == "prepare":
        prepare(*map(Path, argv[2:]))
    elif argv[1] == "score":
        print(json.dumps(reveal(Path(argv[2])), indent=2))
    else:
        raise SystemExit("Expected measure, audit, prepare or score")
