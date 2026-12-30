import unittest
from io import BytesIO
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image, ImageDraw

from dataset import synthetic_image, synthetic_manifest
from lighting import relight


class LightingTests(unittest.TestCase):
    def setUp(self):
        self.mask = Image.new("L", (240, 240))
        self.mask.paste(255, (12, 12, 228, 228))
        self.x = np.indices((240, 240))[1]

    def test_protected(self):
        for name, pattern in (
            ("stripes", self.x // 4 % 2),
            ("denim", (self.x + self.x.T * 2) % 3),
        ):
            with self.subTest(name=name):
                image = Image.fromarray((80 + 35 * pattern).astype("uint8")).convert("RGB")
                self.assertEqual(relight(image, self.mask).tobytes(), image.tobytes())

    def test_solid_and_shadowed_white_shirt(self):
        solid = Image.new("RGB", self.mask.size, (90, 120, 160))
        self.assertEqual(relight(solid, self.mask).tobytes(), solid.tobytes())
        for base in (130, 232):
            shade = 20 * np.exp(-((self.x - 120) / 22) ** 2)
            image = Image.fromarray((base - shade).astype("uint8")).convert("RGB")
            before = np.array(image, dtype=int)
            after = np.asarray(relight(image, self.mask))
            self.assertLess(np.ptp(after[120, 40:200, 0]), 20)
            self.assertLessEqual(np.abs(after - before).max(), 8)
            np.testing.assert_array_equal(image, before)

    def test_text_seam_fold_and_uncertain_mask_on_shaded_fabric(self):
        image = Image.fromarray((120 + self.x // 6).astype("uint8")).convert("RGB")
        draw = ImageDraw.Draw(image)
        draw.text((40, 60), "KOMBİN", fill="red")
        draw.line((50, 20, 50, 220), fill="black")
        draw.rectangle((60, 110, 90, 180), fill="#555555")
        self.mask.paste(200, (150, 40, 200, 80))
        before = np.asarray(image)
        changed = (np.asarray(relight(image, self.mask)) != before).any(axis=2)
        self.assertTrue(changed[150, 190])
        self.assertFalse(changed[np.asarray(self.mask) < 255].any())
        self.assertFalse(changed[before[:, :, 0] != 120 + self.x // 6].any())
        self.assertFalse(changed[:, 12:14].any())

    def test_fine_weave_keeps_local_contrast(self):
        pixels = np.where(self.x < 80, 120 + 6 * (self.x % 2), 140)
        image = Image.fromarray(pixels.astype("uint8")).convert("RGB")
        result = np.asarray(relight(image, self.mask))
        self.assertGreater(result[50, 40, 0], 120)
        self.assertEqual(result[50, 41, 0] - result[50, 40, 0], 6)

    def test_invalid_mask(self):
        image = Image.new("RGB", self.mask.size)
        for mask in (image, self.mask.crop((0, 0, 20, 20))):
            self.assertIs(relight(image, mask), image)

    def test_same_shirt_with_five_fabric_variants(self):
        shirt = synthetic_image(synthetic_manifest()[0])
        fabric = np.all(np.asarray(shirt) == shirt.getpixel((300, 300)), axis=2)
        mask = Image.fromarray(fabric.astype("uint8") * 255)
        y, x = np.indices(fabric.shape)
        for name in ("solid", "denim", "stripes", "lettering", "white"):
            with self.subTest(name=name):
                pixels = np.array(shirt)
                if name == "denim":
                    pixels[fabric] = [40, 80, 130] + ((x + 2 * y) % 3)[fabric, None] * 16
                elif name == "stripes":
                    pixels[fabric & (y % 20 < 10)] = 240
                elif name == "white":
                    pixels[fabric] = (235 - 20 * np.exp(-((x - 300) / 28) ** 2))[fabric, None]
                image = Image.fromarray(pixels)
                if name == "lettering":
                    ImageDraw.Draw(image).text((230, 280), "KOMBIN", fill="white", font_size=32)
                result = relight(image, mask)
                if name == "white":
                    self.assertGreater(result.getpixel((300, 300))[0], 215)
                    np.testing.assert_array_equal(np.asarray(result)[~fabric], pixels[~fabric])
                else:
                    self.assertEqual(result.tobytes(), image.tobytes())

    def test_only_opted_in_flat_lay_relights_before_frame(self):
        with patch.dict("sys.modules", onnxruntime=Mock()):
            import server

        source = BytesIO()
        Image.new("RGB", self.mask.size).save(source, "JPEG")
        mask = np.zeros((320, 320), dtype=np.float32)
        mask[40:280, 40:280] = 1
        corrected = Image.new("RGB", self.mask.size, "white")
        with (patch.object(server, "predict", return_value=mask),
              patch.object(server, "relight", return_value=corrected) as lighting,
              patch.object(server, "frame", return_value=corrected) as framing):
            server.segment(source.getvalue(), framed=True)
            lighting.assert_not_called()
            with patch.object(server, "RELIGHT_ENABLED", True):
                server.segment(source.getvalue())
                lighting.assert_not_called()
                server.segment(source.getvalue(), framed=True)
                lighting.assert_called_once()
                framing.assert_called_with(corrected, lighting.call_args.args[1])
