"""Bounded vertical alignment of paired garment landmarks."""

import numpy as np
from PIL import Image, ImageFilter

from landmarks import locate


def _has_detail(image, alpha):
    # Protect print, seams and fasteners, excluding the background boundary.
    interior = np.asarray(alpha.filter(ImageFilter.MinFilter(5))) >= 220
    rgb = np.asarray(image, dtype=np.int16)
    for axis in (0, 1):
        edges = np.max(abs(np.diff(rgb, axis=axis)), axis=2) > 24
        inside = np.swapaxes(interior, 0, axis)
        if (np.swapaxes(edges, 0, axis) & inside[1:] & inside[:-1]).any():
            return True
    return False


def align(image: Image.Image, alpha: Image.Image, points: dict) -> tuple[Image.Image, Image.Image]:
    original = image, alpha
    if not points or image.size != alpha.size or image.mode != "RGB" or alpha.mode != "L":
        return original
    pants = "left_hem" in points
    # Reject stale points and asymmetric silhouettes using the detector's own gates.
    if locate(image, alpha, "bottom" if pants else "top", "flat")[0] != points:
        return original
    mask = np.asarray(alpha) >= 128
    left, top, right, bottom = Image.fromarray(mask).getbbox()
    height, width = bottom - top, right - left
    cap = min(12, int(.02 * height))
    if top <= cap or bottom + cap >= image.height:
        return original
    mid = (left + right) // 2
    if pants:
        # A continuous gap between both legs must reach the cuffs.
        if mask[bottom - height // 3:bottom, mid].any():
            return original

    anchors = [(mid, 0)]
    for name in (("hem",) if pants else ("shoulder", "sleeve")):
        lx, ly = points["left_" + name]
        rx, ry = points["right_" + name]
        shift = round((ry - ly) / 2)
        if abs(shift) > cap or abs(lx + rx - (left + right - 1)) > .04 * width:
            return original
        anchors.extend([(lx, shift), (rx, -shift)])
    region = (left, top + height // 2 if pants else top, right, bottom)
    if not any(delta for _, delta in anchors) or _has_detail(image.crop(region), alpha.crop(region)):
        return original

    # Interpolate across each side. Fade to zero toward the torso or waist.
    x, delta = zip(*sorted(anchors))
    columns = np.arange(image.width)
    offsets = np.interp(columns, x, delta)
    rows = np.arange(image.height)[:, None]
    if pants:
        weight = np.clip((rows - top) / height * 3 - 1.5, 0, 1)
    else:
        cuff = max(points["left_sleeve"][1], points["right_sleeve"][1])
        weight = np.clip(1 - (rows - cuff) / (.25 * height), 0, 1)
    source = (rows - np.rint(weight * offsets).astype(int)).clip(0, image.height - 1)
    aligned = mask[source, columns]
    area = mask.sum()
    if abs(int(aligned.sum()) - int(area)) > .01 * area:
        return original

    def mismatch(values):
        crop = values[:, left:right]
        return np.count_nonzero(crop != crop[:, ::-1])

    if mismatch(aligned) >= mismatch(mask):
        return original
    return tuple(Image.fromarray(np.asarray(layer)[source, columns]) for layer in original)
