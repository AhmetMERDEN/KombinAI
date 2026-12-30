import unittest
from io import BytesIO
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image, ImageDraw

from framing import frame


def dark_pixels(result):
    return np.asarray(result.convert("L")) < 120


class FramingTests(unittest.TestCase):
    def test_clipped_sleeves_require_support_from_both_rotations(self):
        with patch.dict("sys.modules", onnxruntime=Mock()):
            import server
        source = BytesIO()
        self.image.save(source, "JPEG")
        torso = np.zeros((320, 320), dtype=np.float32)
        torso[50:270, 95:225] = 1
        direct = torso.copy()
        direct[100:180] = .85
        rotated = direct.copy()
        rotated[120:140, :90] = 0
        inverted = direct.copy()
        inverted[120:140, 230:] = 0
        views = [direct, torso[:, ::-1], np.rot90(rotated, -1), inverted[::-1, ::-1]]
        with patch.object(server, "predict", side_effect=views):
            _, alpha = server._mask(source.getvalue(), True)
        self.assertGreater(alpha.getpixel((30, 110)), 192)
        self.assertGreater(alpha.getpixel((290, 110)), 192)
        self.assertEqual(alpha.getpixel((30, 130)), 0)
        self.assertEqual(alpha.getpixel((290, 130)), 0)

    def setUp(self):
        self.image = Image.new("RGB", (320, 320), "black")
        self.mask = Image.new("L", self.image.size)
        self.draw = ImageDraw.Draw(self.mask)

    def test_bad_masks_are_rejected(self):
        for mask in (self.mask, Image.new("L", (320, 320), 255),
                     Image.new("L", (320, 320), 100), Image.new("L", (20, 20))):
            self.assertIsNone(frame(self.image, mask))

    def test_scattered_noise_is_not_a_garment(self):
        noise = np.random.default_rng(109).integers(0, 256, (320, 320), dtype=np.uint8)
        self.assertIsNone(frame(self.image, Image.fromarray(noise)))

    def test_large_item_is_scaled_proportionally(self):
        mask = Image.new("L", (1200, 1000))
        ImageDraw.Draw(mask).rectangle((0, 100, 1079, 819), 255)
        pixels = dark_pixels(frame(Image.new("RGB", mask.size), mask))
        y, x = np.where(pixels)
        self.assertEqual((np.ptp(x) + 1, np.ptp(y) + 1), (810, 540))

    def test_flat_lay_jpeg_preserves_strap_and_rejects_empty_prediction(self):
        with patch.dict("sys.modules", onnxruntime=Mock()):
            import server

        source = BytesIO()
        self.image.save(source, "JPEG")
        mask = np.zeros((320, 320), dtype=np.float32)
        with patch.object(server, "predict", return_value=mask):
            with self.assertRaises(ValueError):
                server.segment(source.getvalue(), framed=True)
            mask[100:280, 60:260] = 1
            mask[40:100, [80, 239]] = 1
            with Image.open(BytesIO(server.segment(source.getvalue(), framed=True))) as result:
                self.assertEqual((result.format, result.size), ("JPEG", (900, 1200)))
                self.assertTrue(dark_pixels(result)[490, 370])

    def test_clipped_sleeve_still_gets_a_cutout(self):
        with patch.dict("sys.modules", onnxruntime=Mock()):
            import server
        source = BytesIO()
        self.image.save(source, "JPEG")
        mask = np.zeros((320, 320), dtype=np.float32)
        mask[60:260, 90:230] = 1
        mask[60:110, :] = 1
        with patch.object(server, "predict", return_value=mask):
            result, status = server.studio(source.getvalue(), "top", "flat")
            self.assertEqual(status, "ok")
            with Image.open(BytesIO(result)) as photo:
                self.assertEqual(photo.size, (900, 1200))
                self.assertGreater(min(photo.getpixel((0, 0))), 200)
                self.assertTrue(dark_pixels(photo)[600, 450])

    def test_studio_reports_risk_before_framing(self):
        with patch.dict("sys.modules", onnxruntime=Mock()):
            import server
        self.draw.rectangle((60, 40, 260, 280), 255)
        image = Image.new("RGB", self.image.size, "gray")
        with patch.object(server, "_mask", return_value=(image, self.mask)):
            self.assertEqual(server.studio(b"source", "top", "unknown")[1], "ok")
            for x in range(80, 245, 32):
                for i in range(-10, 11):
                    level = 80 + 5 * abs(i)
                    ImageDraw.Draw(image).line((x+i, 60, x+i, 260), (level,) * 3)
            self.assertEqual(server.studio(b"source", "top", "flat")[1], "wrinkles")
            self.draw.rectangle((0, 130, 319, 155), 0)
            self.assertEqual(server.studio(b"source", "top", "hanger"), (server._render(image, self.mask, True), "ok"))
            self.draw.rectangle((0, 0, 319, 319), 0)
            with self.assertRaises(ValueError):
                server.studio(b"source", "top", "unknown")

    def test_edge_touching_item_keeps_size_center_and_shadow(self):
        self.draw.rectangle((0, 40, 99, 239), 255)
        result = frame(self.image, self.mask)
        self.assertEqual((result.mode, result.size), ("RGB", (900, 1200)))
        self.assertEqual(result.getpixel((0, 0)), (229, 229, 229))
        y, x = np.where(dark_pixels(result))
        self.assertEqual((x.min(), y.min(), x.max(), y.max()), (400, 500, 499, 699))
        self.assertTrue(205 < result.getpixel((450, 705))[0] < 229)

    def test_thin_straps_lace_and_hole_survive_fringe_cleanup(self):
        self.draw.rectangle((56, 96, 263, 283), 55)
        self.draw.rectangle((60, 100, 259, 279), 255)
        for x in (80, 239):
            self.draw.line((x, 40, x, 100), 255)
        self.draw.rectangle((120, 130, 199, 170), 0)
        self.draw.line((120, 150, 199, 150), 255)
        result = frame(self.image, self.mask)
        pixels = dark_pixels(result)
        self.assertTrue(pixels[490, 370] and pixels[490, 529])
        self.assertFalse(pixels[580, 450])
        self.assertTrue(pixels[590, 450])
        self.assertGreater(result.getpixel((348, 620))[0], 200)

    def test_light_asymmetric_cut_keeps_outline(self):
        self.draw.polygon([(60, 40), (259, 40), (210, 200), (60, 279)], 255)
        result = frame(Image.new("RGB", self.mask.size, "ivory"), self.mask)
        np.testing.assert_array_equal(np.asarray(result)[480:720, 350:550, 0] > 240,
                                      np.asarray(self.mask)[40:280, 60:260] > 0)

    def test_tilted_shirt_recovers_vertical_axis(self):
        self.draw.rectangle((90, 40, 229, 279), 255)
        self.draw.rectangle((30, 40, 289, 109), 255)
        for angle in (-12, 9):
            pixels = dark_pixels(frame(self.image, self.mask.rotate(angle)))
            y, x = np.where(pixels)
            self.assertAlmostEqual(np.ptp(x), 259, delta=3)
            self.assertAlmostEqual(np.ptp(y), 239, delta=3)
            self.assertLess(abs(np.where(pixels[690])[0].mean() - 449.5), 2)

    def test_trapezoid_needs_independent_plane_evidence(self):
        self.draw.polygon([(90, 40), (229, 40), (239, 279), (80, 279)], 255)
        raw = dark_pixels(frame(self.image, self.mask))
        self.assertGreater(raw[700].sum() - raw[500].sum(), 12)
        ImageDraw.Draw(self.image).polygon([(34, 10), (285, 10), (310, 309), (9, 309)], "white")
        self.image.paste("black", (0, 0, 320, 320), self.mask)
        corrected = dark_pixels(frame(self.image, self.mask))
        self.assertAlmostEqual(corrected[700].sum(), corrected[500].sum(), delta=5)
        self.assertGreater(corrected.sum(), 33000)
