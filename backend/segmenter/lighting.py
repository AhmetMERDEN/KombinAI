"""Bounded lighting correction for smooth, dominant fabric only."""

import numpy as np
from PIL import Image, ImageFilter


def relight(image: Image.Image, alpha: Image.Image) -> Image.Image:
    if image.mode != "RGB" or alpha.mode != "L" or alpha.size != image.size or min(image.size) < 5:
        return image

    # Keep a two-pixel buffer around uncertain edges, stitching and texture.
    interior = np.asarray(alpha.filter(ImageFilter.MinFilter(5))) >= 245
    if not interior.any():
        return image
    smooth = interior.copy()
    for channel in image.split():
        high = np.asarray(channel.filter(ImageFilter.MaxFilter(5)))
        low = np.asarray(channel.filter(ImageFilter.MinFilter(5)))
        smooth &= (high - low <= 8) & (low >= 12) & (high <= 247)
    if smooth.sum() <= interior.sum() / 2:
        return image

    # A lighting shift should move all channels together. Reject other colours
    # and deep folds even when their interiors have little local contrast.
    rgb = np.asarray(image)
    reference = np.median(rgb[smooth], axis=0).round().astype(np.int16)
    diff = reference - rgb
    shift = diff.mean(axis=2, dtype=np.float32)
    fabric = smooth & (np.ptp(diff, axis=2) <= 10) & (np.abs(shift) <= 32)
    if fabric.sum() <= interior.sum() / 2:
        return image

    # Estimate light over the checked neighbourhood, leaving fine weave intact.
    light = np.asarray(image.convert("L").filter(ImageFilter.BoxBlur(1.5)))
    shift = np.median(light[fabric]).astype(np.float32) - light
    # Fade near the confidence limits. Equal offsets retain channel differences.
    weight = np.clip((32 - np.abs(shift)) / 10, 0, 1)
    delta = np.rint(np.clip(shift * 0.35, -8, 8) * weight).astype(np.int16)
    changed = fabric & (delta != 0)
    if not changed.any():
        return image
    result = rgb.copy()
    result[changed] = rgb[changed] + delta[changed, None]
    return Image.fromarray(result)
