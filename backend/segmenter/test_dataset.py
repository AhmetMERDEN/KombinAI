import unittest
from hashlib import sha256

from dataset import synthetic_image, synthetic_manifest, validate_manifest


class DatasetTests(unittest.TestCase):
    def setUp(self):
        self.rows = synthetic_manifest()

    def test_valid_manifest(self):
        self.assertTrue(validate_manifest(self.rows))
        self.assertEqual(len(self.rows), 100)
        self.assertEqual(self.rows, synthetic_manifest())

    def test_split(self):
        first = self.rows[0]
        for split in ("development", "evaluation", "hard"):
            with self.subTest(split=split):
                other = next(row for row in self.rows[1:] if row["split"] == split)
                original = other["product_id"]
                other["product_id"] = first["product_id"]
                self.assertFalse(validate_manifest(self.rows))
                other["product_id"] = original

    def test_missing_group_or_underfilled_split(self):
        group = [row for row in self.rows if row["category"] == "bottom"
                 and row["mode"] == "hanger" and row["split"] != "hard"]
        self.assertEqual(len(group), 10)
        self.assertFalse(validate_manifest([row for row in self.rows if row not in group]))
        for row in group:
            self.assertFalse(validate_manifest([r for r in self.rows if r != row]))

    def test_hard_cases_are_additional_and_cover_all_labels(self):
        hard = [row for row in self.rows if row["split"] == "hard"]
        self.assertEqual(len(hard), 20)
        self.assertFalse(validate_manifest(self.rows + [dict(hard[0])]))
        self.assertFalse(validate_manifest([row for row in self.rows if row != hard[0]]))
        for defect in ("incomplete", "pattern", "hanger", "asymmetry", "footwear", "accessory"):
            with self.subTest(defect=defect):
                rows = [dict(row, category="top", mode="hanger", defect="hanger"
                             if defect != "hanger" else "pattern")
                        if row["defect"] == defect else row for row in self.rows]
                self.assertFalse(validate_manifest(rows))

    def test_bad_labels(self):
        for key, value in (("product_id", " "), ("category", "unknown"), ("mode", None),
                           ("split", []), ("defect", "typo"), ("category", "accessory")):
            with self.subTest(key=key, value=value):
                extra = dict(self.rows[0], product_id="extra")
                extra[key] = value
                self.assertFalse(validate_manifest(self.rows + [extra]))
        self.assertFalse(validate_manifest(self.rows + [{}]))

    def test_distinct_images(self):
        hashes = {sha256(synthetic_image(row).tobytes()).digest() for row in self.rows}
        self.assertEqual(len(hashes), 100)
