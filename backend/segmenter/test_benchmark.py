import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

from benchmark import prepare, read_json, reveal, score, tilted, write_json
from dataset import synthetic_manifest


def sample(**changes):
    return dict(dict(category="top", mode="flat_lay", split="evaluation", defect="tilt",
                     new_side="B", votes=["B", "B"], applied=True, failed=False,
                     critical=[]), **changes)


class BenchmarkTests(unittest.TestCase):
    def test_hem_tilt(self):
        image = Image.new("RGB", (900, 1200), "#e5e5e5")
        image.paste("red", (200, 300, 700, 900))
        self.assertFalse(tilted(image, (255, 0, 0)))
        for angle in (-8, 8):
            self.assertTrue(tilted(image.rotate(angle), (255, 0, 0)))
        self.assertIsNone(tilted(image, (0, 255, 0)))

    def test_empty(self):
        self.assertFalse(score([])["passed"])
        result = score([sample(defect="none")])
        self.assertIsNone(result["preference"])
        self.assertFalse(result["passed"])

    def test_tie_is_not_a_win(self):
        result = score([sample(votes=["tie", "tie"])])
        self.assertEqual(result["preference"], 0)
        self.assertFalse(result["passed"])

    def test_third_vote_decides_disagreement(self):
        self.assertTrue(score([sample(new_side="A", votes=["A", "B", "A"])])["passed"])
        self.assertFalse(score([sample(votes=["A", "B", "tie"])])["passed"])
        with self.assertRaises(ValueError):
            score([sample(votes=["A", "B"])])

    def test_critical_logo_outside_evaluation_blocks_pass(self):
        result = score([sample(), sample(split="hard", critical=["logo"])])
        self.assertEqual(result["preference"], 1)
        self.assertFalse(result["passed"])

    def test_threshold_includes_failures_and_skips(self):
        rows = [sample() for _ in range(3)]
        rows.extend([sample(failed=True, applied=False, votes=[]),
                     sample(applied=False, votes=["A", "A"]),
                     sample(mode="hanger", split="development")])
        result = score(rows)
        self.assertTrue(result["passed"])
        self.assertEqual(result["total"], 6)
        group = result["groups"]["top/flat_lay"]
        self.assertEqual((group["wins"], group["eligible"], group["failed"]), (3, 5, 1))
        self.assertEqual(group["application_rate"], 0.6)
        self.assertFalse(result["groups"]["top/hanger"]["passed"])
        self.assertFalse(score(rows + [sample(votes=["tie", "tie"])])["passed"])

    def test_reject_invalid_ballots(self):
        for votes in (["X", "X"], ["B"], ["B", "B", "A"]):
            with self.assertRaises(ValueError):
                score([sample(votes=votes)])

    def test_blind_round_trip_counts_missing_files(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            old, new, dest = folder / "old", folder / "new", folder / "round"
            old.mkdir()
            new.mkdir()
            rows = synthetic_manifest()
            write_json(folder / "manifest.json", rows)
            write_json(new / "applied.json", {r["product_id"]: True for r in rows})
            code = "SYN-008"
            for path, color in [(folder, "white"), (old, "black"), (new, "red")]:
                Image.new("RGB", (30, 40), color).save(path / f"{code}.jpg")
            with patch("benchmark.choice", return_value="A"):
                prepare(folder, old, new, dest)
            with Image.open(dest / "sheets" / f"{code}.jpg") as sheet:
                self.assertEqual(sheet.getpixel((450, 600)), (255, 255, 255))
                self.assertGreater(sheet.getpixel((1350, 600))[0], 250)
                self.assertEqual(sheet.getpixel((2250, 600)), (0, 0, 0))
            ballot = read_json(dest / "sheets" / "ballot.json")
            self.assertEqual(ballot, {code: {"vote": None, "A": [], "B": []}})
            for index, vote in enumerate(["B", "A", "A"], 1):
                ballot[code]["vote"] = vote
                ballot[code]["B"] = ["logo"]
                write_json(dest / f"{index}.json", ballot)
            report = reveal(dest)
            self.assertEqual((report["total"], report["failed"]), (100, 99))
            self.assertEqual((report["wins"], report["eligible"]), (1, 24))
            self.assertEqual(report["critical"], 0)
            write_json(dest / "key.json", rows[:-1])
            with self.assertRaises(ValueError):
                reveal(dest)
