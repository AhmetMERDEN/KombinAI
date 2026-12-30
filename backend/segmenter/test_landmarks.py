import unittest
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image, ImageDraw

from dataset import synthetic_image, synthetic_manifest
from landmarks import locate


def sample(row):
    image = synthetic_image(row)
    mask = np.max(abs(np.asarray(image, dtype=np.int16) - [238, 234, 225]), axis=2) > 25
    return image, Image.fromarray(mask.astype(np.uint8) * 255)


class LandmarkTests(unittest.TestCase):
    def setUp(self):
        self.image, self.mask = sample(synthetic_manifest()[0])

    def hook(self, end):
        for target, colour in ((self.image, "black"), (self.mask, 255)):
            draw = ImageDraw.Draw(target)
            draw.arc((264, 45, 336, 117), 90, 360, colour, 8)
            draw.line((300, 115, 300, end), colour, 8)

    def test_overlap(self):
        self.hook(260)
        self.assertEqual(locate(self.image, self.mask, "top", "hanger"), ({}, self.mask, "incomplete"))
        with patch.dict("sys.modules", onnxruntime=Mock()):
            import server
        with patch.object(server, "_mask", return_value=(self.image, self.mask)):
            self.assertEqual(server.studio(b"source", "top", "hanger"), (server._render(self.image, self.mask, True), "ok"))

    def test_tilted_hangers(self):
        for row in synthetic_manifest():
            if row["split"] == "development" and row["mode"] == "hanger":
                image, mask = sample(row)
                self.assertEqual(locate(image, mask, row["category"], "hanger")[2],
                                 "incomplete", row["product_id"])

    def test_detached_hook_only(self):
        original = self.mask.tobytes()
        self.hook(140)
        points, cleaned, status = locate(self.image, self.mask, "top", "hanger")
        self.assertEqual(status, "ok")
        self.assertEqual(cleaned.tobytes(), original)
        self.assertEqual(points["neck"], (300, 210))
        for mode in ("flat", "unknown"):
            self.assertIs(locate(self.image, self.mask, "top", mode)[1], self.mask)

    def test_mask_gap_with_visible_stem_is_unsafe(self):
        self.hook(140)
        ImageDraw.Draw(self.image).line((300, 140, 300, 240), "black", 8)
        self.assertEqual(locate(self.image, self.mask, "top", "hanger"), ({}, self.mask, "incomplete"))

    def test_matching_loop_is_preserved(self):
        self.hook(140)
        self.image.paste("black", mask=self.mask)
        self.assertEqual(locate(self.image, self.mask, "top", "hanger"), ({}, self.mask, "incomplete"))

    def test_straps_and_closed_neck(self):
        mask = Image.new("L", self.mask.size)
        draw = ImageDraw.Draw(mask)
        draw.rectangle((140, 210, 460, 570), 255)
        for x in (180, 420):
            draw.line((x, 120, x, 210), 255, 3)
        self.assertEqual(locate(self.image, mask, "top", "hanger"), ({}, mask, "ok"))
        ImageDraw.Draw(self.mask).rectangle((240, 160, 360, 210), 255)
        self.assertEqual(locate(self.image, self.mask, "top", "hanger"), ({}, self.mask, "ok"))

    def test_missing_shoulder_and_asymmetric_hem(self):
        for box in ((90, 150, 220, 260), (300, 430, 540, 600)):
            mask = self.mask.copy()
            ImageDraw.Draw(mask).rectangle(box, 0)
            self.assertEqual(locate(self.image, mask, "top", "flat")[0], {})

    def test_categories(self):
        for category in ("top", "outerwear", "one_piece", "bottom"):
            image, mask = sample(dict(synthetic_manifest()[0], category=category))
            points, _, _ = locate(image, mask, category, "flat")
            if category == "bottom":
                self.assertEqual(points["left_waist"], (167, 215))
                self.assertEqual(points["right_hem"][1], 652)
            else:
                self.assertAlmostEqual(points["left_shoulder"][0], 167, delta=3)
                self.assertEqual(points["right_sleeve"][0], 550)
            for point in points.values():
                self.assertGreaterEqual(mask.getpixel(point), 128)

    def test_default_framing(self):
        self.hook(260)
        for category in ("footwear", "accessory", "other"):
            self.assertEqual(locate(self.image, self.mask, category, "hanger"), ({}, self.mask, "ok"))


if __name__ == "__main__":
    # Run inside the segmenter image with its pinned CPU model.
    from collections import Counter
    from io import BytesIO
    from time import process_time_ns

    import server

    counts = Counter()
    elapsed = Counter()
    for row in synthetic_manifest():
        if row["split"] != "development":
            continue
        source = BytesIO()
        synthetic_image(row).save(source, "JPEG", quality=95)
        image, mask = server._mask(source.getvalue(), True)
        mode = "flat" if row["mode"] == "flat_lay" else "hanger"
        category = row["category"]
        for threshold in (.85, .95):
            with patch("landmarks.MIN_SYMMETRY", threshold):
                start = process_time_ns()
                for _ in range(10):
                    points, cleaned, status = locate(image, mask, category, mode)
                elapsed[threshold] += process_time_ns() - start
            counts[threshold, category, mode, "points" if points else status] += 1
    for group, count in sorted(counts.items()):
        print(*group, count)
    for threshold, duration in elapsed.items():
        print(threshold, duration / (40 * 10 * 1e6), "ms/image")
