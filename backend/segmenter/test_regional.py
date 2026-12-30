import unittest
from collections import Counter

from pathlib import Path
from tempfile import TemporaryDirectory

from benchmark import write_json
from regional import manifest, render, score_round


class RegionalTests(unittest.TestCase):
    def test_second_round_has_separate_ids_and_unseen_shapes(self):
        first, second = manifest(), manifest(2)
        self.assertEqual(len(second), 27)
        self.assertTrue({r["product_id"] for r in first}.isdisjoint(r["product_id"] for r in second))
        self.assertEqual(len({render(r).tobytes() for r in first + second if "photo" not in r}), 48)
        self.assertEqual(Counter(r["offset"] for r in second if "photo" not in r),
                         Counter({k: 3 for k in (-11, -9, -7, -5, 5, 7, 9, 11)}))

    def test_fixed_cohort(self):
        rows = manifest()
        self.assertEqual(rows, manifest())
        self.assertEqual(len(set(r["product_id"] for r in rows)), 27)
        cases = [r for r in rows if r["split"] == "evaluation"]
        self.assertEqual(Counter(r["defect"] for r in cases),
                         {"sleeve": 8, "shoulder_sleeve": 8, "hem": 8})
        for defect in {r["defect"] for r in cases}:
            self.assertEqual(sorted(r["offset"] for r in cases if r["defect"] == defect),
                             [-12, -10, -8, -6, 6, 8, 10, 12])
        self.assertEqual(len({render(r).tobytes() for r in cases}), 24)

    def test_real_photos_only_count_for_safety(self):
        controls = [r for r in manifest() if r["split"] != "evaluation"]
        self.assertEqual([r["category"] for r in controls], ["top", "top", "bottom"])
        self.assertTrue(all(r["split"] == "hard" for r in controls))

    def test_identical_pairs_cannot_win_and_real_damage_blocks_pass(self):
        with TemporaryDirectory() as folder:
            dest = Path(folder)
            rows = manifest()
            votes = {}
            for i, row in enumerate(rows):
                row.update(new_side="A", applied=i < 15, failed=False)
                votes[row["product_id"]] = dict(vote="A", A=[], B=[])
            write_json(dest / "key.json", rows)
            for name in ("1.json", "2.json", "3.json"):
                write_json(dest / name, votes)
            report = score_round(dest)
            self.assertEqual((report["wins"], report["eligible"]), (15, 24))
            self.assertTrue(report["passed"])
            votes["IMG-001"]["A"] = ["shape"]
            write_json(dest / "1.json", votes)
            self.assertFalse(score_round(dest)["passed"])
