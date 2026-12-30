"""Bounded vertical alignment of paired garment landmarks."""

import numpy as np
from PIL import Image, ImageFilter

from landmarks import MIN_SYMMETRY, locate, symmetry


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
    # Reject stale points before computing offsets.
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

    shifts = {}
    for name in (("hem",) if pants else ("shoulder", "sleeve")):
        lx, ly = points["left_" + name]
        rx, ry = points["right_" + name]
        shift = round((ry - ly) / 2)
        if abs(shift) > cap or abs(lx + rx - (left + right - 1)) > .04 * width:
            return original
        shifts[name] = shift
    region = (left, top + height // 2 if pants else top, right, bottom)
    if not any(shifts.values()) or _has_detail(image.crop(region), alpha.crop(region)):
        return original

    columns = np.arange(image.width)
    rows = np.arange(image.height)[:, None]
    if pants:
        # Both edges of a cuff must move together. Only split below the crotch.
        offsets = np.where(columns < mid, shifts["hem"], -shifts["hem"])
        weight = np.clip((rows - top) / height * 6 - 4, 0, 1)
    else:
        # Stop the shoulder displacement at each collar peak, not at the neck centre.
        anchors, cuffs = [], []
        for side, sign, outer in (("left", 1, left), ("right", -1, right - 1)):
            shoulder = points[side + "_shoulder"][0]
            profile = mask[top:bottom, outer:mid:sign].argmax(axis=0)
            collar = outer + sign * int(profile.argmin())
            # Keep the shoulder bend intact before tapering into the collar.
            bend = shoulder + sign * (abs(collar - shoulder) // 6)
            anchors.extend([(outer, sign * shifts["sleeve"]),
                            (shoulder, sign * shifts["shoulder"]),
                            (bend, sign * shifts["shoulder"]), (collar, 0)])
            # The lower edge of the sleeve moves with its tip up to the inner cuff.
            span = abs(shoulder - outer)
            sleeve = mask[::-1, outer:outer + sign * (span * 4 // 5):sign]
            inner = outer + sign * int(sleeve.argmax(axis=0).argmin())
            cuffs.extend([(inner, sign * shifts["sleeve"]), (shoulder, 0)])
        x, delta = zip(*sorted(anchors))
        offsets = np.interp(columns, x, delta)
        cuff = max(points["left_sleeve"][1], points["right_sleeve"][1])
        shoulder_y = max(points["left_shoulder"][1], points["right_shoulder"][1])
        blend = np.clip((rows - shoulder_y) / (cuff - shoulder_y), 0, 1)
        lower = np.interp(columns, *zip(*sorted(cuffs)))
        offsets = offsets + blend * (lower - offsets)
        weight = np.clip((bottom - rows) / (.25 * height), 0, 1)
    source = (rows - np.rint(weight * offsets).astype(int)).clip(0, image.height - 1)
    aligned = mask[source, columns]
    area = mask.sum()
    if abs(int(aligned.sum()) - int(area)) > .01 * area:
        return original

    # A correctable offset can itself cause low symmetry before alignment.
    score = symmetry(aligned[:, left:right])
    if score < MIN_SYMMETRY or score <= symmetry(mask[:, left:right]):
        return original
    return tuple(Image.fromarray(np.asarray(layer)[source, columns]) for layer in original)
