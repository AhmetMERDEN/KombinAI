import unittest
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image, ImageDraw

from benchmark import summarize
from dataset import synthetic_manifest
from geometry import align
from landmarks import locate
from test_landmarks import sample


def garment(category, offset=6):
    image, mask = sample(dict(synthetic_manifest()[0], category=category))
    # Drop the right side slightly, leaving the centre seam fixed.
    start = 400 if category == "bottom" else 0
    for layer in (image, mask):
        layer.paste(layer.crop((360, start, 600, 800 - offset)), (360, start + offset))
    return image, mask, locate(image, mask, category, "flat")[0]


class GeometryTests(unittest.TestCase):
    def test_sleeve_alignment_moves_the_inner_cuff_too(self):
        from regional import render
        image = render(dict(product_id="REG-004", defect="sleeve", offset=12))
        mask = sample_mask(image)
        points = locate(image, mask, "top", "flat")[0]
        _, aligned = align(image, mask, points)
        lower = 799 - np.asarray(aligned)[::-1].argmax(axis=0)
        self.assertEqual(lower[50:130].max(), lower[471:551].max())

    def test_level_cuffs_stay_level_across_each_leg(self):
        from regional import render
        image = render(dict(product_id="REG-024", defect="hem", offset=-12))
        mask = sample_mask(image)
        points = locate(image, mask, "bottom", "flat")[0]
        _, aligned = align(image, mask, points)
        bottoms = 799 - np.asarray(aligned)[::-1].argmax(axis=0)
        self.assertEqual(np.ptp(bottoms[np.r_[190:265, 335:410]]), 0)

    def test_shoulder_correction_leaves_neckline_fixed(self):
        image, mask, points = garment("top", 10)
        rgb, aligned = align(image, mask, points)
        self.assertIsNot(aligned, mask)
        for old, new in ((image, rgb), (mask, aligned)):
            self.assertEqual(old.crop((245, 140, 355, 240)), new.crop((245, 140, 355, 240)))

    def test_rounded_waist_and_cuffs_ignore_single_pixel_extremes(self):
        image, mask, _ = garment("bottom")
        draw = ImageDraw.Draw(mask)
        draw.point((300, 214), 255)
        draw.point((200, 653), 255)
        draw.point((400, 659), 255)
        points = locate(image, mask, "bottom", "flat")[0]
        self.assertTrue(points)
        self.assertEqual(points["left_waist"], (167, 215))
        self.assertEqual(points["left_hem"][1], 652)
        self.assertEqual(points["right_hem"][1], 658)
        self.assertIsNot(align(image, mask, points)[1], mask)

    def test_bounded_shift_can_restore_symmetry(self):
        image, mask, points = garment("top", 10)
        self.assertTrue(points)
        _, aligned = align(image, mask, points)
        self.assertIsNot(aligned, mask)
        for name in ("shoulder", "sleeve"):
            rows = [np.flatnonzero(np.asarray(aligned)[:, points[side + name][0]])[0]
                    for side in ("left_", "right_")]
            self.assertEqual(*rows)

    def test_alignment_cannot_fix_missing_fabric(self):
        image, mask, _ = garment("top")
        ImageDraw.Draw(mask).rectangle((167, 380, 245, 490), 0)
        points = locate(image, mask, "top", "flat")[0]
        self.assertTrue(points)
        self.assertIs(align(image, mask, points)[1], mask)

    def test_bounded_shared_mapping(self):
        for category, names in (("top", ("shoulder", "sleeve")), ("bottom", ("hem",))):
            with self.subTest(category=category):
                image, mask, points = garment(category)
                before = mask.copy()
                rgb, alpha = align(image, mask, points)
                self.assertIsNot(alpha, mask)
                self.assertEqual(mask, before)
                self.assertEqual(sample_mask(rgb), alpha)
                self.assertEqual(rgb.crop((290, 0, 310, 800)), image.crop((290, 0, 310, 800)))
                for name in names:
                    for side, delta in (("left", 3), ("right", -3)):
                        x, y = points[side + "_" + name]
                        rows = np.flatnonzero(np.asarray(alpha)[:, x])
                        self.assertEqual(rows[-1 if name == "hem" else 0], y + delta)

    def test_unsafe_or_missing_points(self):
        image, mask, points = garment("one_piece")
        self.assertTrue(points)
        for invalid in ({}, dict(points, neck=None), dict(points, right_sleeve=(550, 440))):
            self.assertIs(align(image, mask, invalid)[1], mask)
        ImageDraw.Draw(mask).rectangle((0, 0, 159, 450), 0)
        self.assertIs(align(image, mask, points)[1], mask)
        image, mask, points = garment("bottom")
        ImageDraw.Draw(mask).line((240, 495, 360, 564), 255, 6)
        self.assertTrue(points)
        self.assertEqual(locate(image, mask, "bottom", "flat")[0], points)
        self.assertIs(align(image, mask, points)[1], mask)

    def test_excessive_sleeve_shift_with_valid_points(self):
        image, mask, _ = garment("top", 0)
        for layer in (image, mask):
            layer.paste(layer.crop((520, 0, 600, 780)), (520, 20))
        points = locate(image, mask, "top", "flat")[0]
        self.assertEqual(points["right_sleeve"][1] - points["left_sleeve"][1], 20)
        self.assertIs(align(image, mask, points)[1], mask)

    def test_print_pattern_and_zipper(self):
        for box in ((110, 300, 130, 320), (150, 270, 460, 280), (298, 220, 302, 500)):
            image, mask, points = garment("top")
            ImageDraw.Draw(image).rectangle(box, "white")
            self.assertIs(align(image, mask, points)[0], image)

    def test_switch_and_frame_fallback(self):
        with patch.dict("sys.modules", onnxruntime=Mock()):
            import server
        image, mask, _ = garment("top")
        self.assertFalse(server.GEOMETRY_ENABLED)
        with patch.object(server, "_mask", return_value=(image, mask)):
            expected = server.segment(b"", True)
            self.assertEqual(server.studio(b"", "top", "flat")[0], expected)
            with patch.object(server, "GEOMETRY_ENABLED", True):
                self.assertNotEqual(server.studio(b"", "top", "flat")[0], expected)
                with patch.object(server, "frame", side_effect=[None, server.frame(image, mask)]):
                    self.assertEqual(server.studio(b"", "top", "flat")[0], expected)

    def test_empty_subset_fails(self):
        self.assertFalse(summarize([])["passed"])


def sample_mask(image):
    mask = np.max(abs(np.asarray(image, dtype=np.int16) - [238, 234, 225]), axis=2) > 25
    return Image.fromarray(mask.astype(np.uint8) * 255)


if __name__ == "__main__":
    # Run inside the segmenter image to measure the actual U²-Net masks.
    from io import BytesIO

    import server

    def gaps(points, names):
        return [abs(points["left_" + key][1] - points["right_" + key][1]) for key in names]

    for category, names in (("top", ("shoulder", "sleeve")), ("bottom", ("hem",))):
        for offset in range(2, 13, 2):
            source, _, _ = garment(category, offset)
            for side, photo in (("right", source), ("left", source.transpose(Image.Transpose.FLIP_LEFT_RIGHT))):
                jpeg = BytesIO()
                photo.save(jpeg, "JPEG", quality=95)
                image, mask = server._mask(jpeg.getvalue(), True)
                points, alpha, _ = locate(image, mask, category, "flat")
                rgb, aligned = align(image, alpha, points)
                result, _, _ = locate(rgb, aligned, category, "flat")
                if not points or not result:
                    raise AssertionError((category, side, offset, "missing landmarks"))
                before, after = gaps(points, names), gaps(result, names)
                print(category, side, offset, before, after)
                if any(end >= start or end > 1 for start, end in zip(before, after)):
                    raise AssertionError("Each controlled pair must improve to within one pixel")
