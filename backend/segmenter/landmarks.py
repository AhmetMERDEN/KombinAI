"""Conservative studio landmarks in source pixel coordinates."""

import numpy as np
from PIL import Image


MIN_SYMMETRY = 0.95


def symmetry(mask):
    """Intersection over union with the horizontal reflection of a tight crop."""
    mirror = mask[:, ::-1]
    return (mask & mirror).sum() / (mask | mirror).sum()


def _hook_cut(image, alpha, mask, left, top, right, bottom):
    """Return a safe horizontal cut, zero for no hook, or None for overlap."""
    width = right - left
    height = bottom - top
    head = mask[top:top + max(3, height // 20), left:right]
    columns = np.flatnonzero(head.any(axis=0))
    # Two widely spaced straps and broad collars are part of the garment.
    if (columns[0] < width * .28 or columns[-1] > width * .72
            or columns[-1] - columns[0] > width * .23):
        return 0
    rows = mask[top:bottom, left:right].any(axis=1)
    gaps = np.flatnonzero(~rows)
    if not gaps.size:
        return None
    cut = int(gaps[0])
    start = cut + int(rows[cut:].argmax())
    hook = mask[top:top + cut, left:right]
    xs = np.flatnonzero(hook.any(axis=0))
    span = xs[-1] - xs[0] + 1
    # Require an arch with an open interior and a narrow central stem.
    stem = np.flatnonzero(hook[-max(2, cut // 6):].any(axis=0))
    runs = np.count_nonzero(np.diff(hook, axis=1), axis=1)
    if not (8 <= cut <= height * .35 and width * .05 <= span <= width * .30
            and np.diff(xs).max(initial=0) == 1
            and span <= cut <= span * 3 and (runs == 4).sum() >= cut * .12
            and stem.size <= span * .35 and abs(stem.mean() - width / 2) <= width * .05
            and start - cut >= 3 and alpha[top + cut:top + start].max() < 16):
        return None
    # A matching fabric colour may indicate a detached loop or a mask error.
    rgb = np.asarray(image)
    colour = np.median(rgb[top:top + cut, left:right][hook], axis=0)
    # A gap in the segmentation may hide a continuous stem in the photo.
    gap = rgb[top + cut:top + start, left + xs[0]:left + xs[-1] + 1]
    if np.any(np.max(abs(gap - colour), axis=2) < 35):
        return None
    region = np.s_[top + start:bottom:4, left:right:4]
    chest = rgb[region][mask[region]]
    if not chest.size:
        return None
    if np.max(abs(colour - np.median(chest, axis=0))) < 45:
        return None
    return top + (cut + start) // 2


def _points(mask, category, x, y):
    h, w = mask.shape
    if not mask.any(axis=0).all():
        return {}
    profile = mask.argmax(axis=0)
    mid = w // 2
    if category == "bottom":
        # Rounded corners and segmentation noise make the extreme row unreliable.
        band = mask[:max(2, h // 20)]
        widths = band.sum(axis=1)
        spans = w - band.argmax(axis=1) - band[:, ::-1].argmax(axis=1)
        rows = np.flatnonzero((widths >= .45 * w) & (widths >= .9 * spans))
        if not rows.size or mask[-h // 8:, mid].any() or not mask[h // 8, mid]:
            return {}
        waist_y = int(rows[0])
        waist = np.flatnonzero(mask[waist_y])
        # Measure each cuff separately, requiring a broad, nearly level pair.
        hems = []
        for leg in (mask[:, :mid], mask[:, ::-1][:, :mid]):
            band = leg[-max(2, h // 16):]
            columns = np.flatnonzero(band.any(axis=0))
            if columns.size < .225 * w:
                return {}
            depths = band[::-1, columns].argmax(axis=0)
            depth = int(np.median(depths))
            if depth > .04 * h or np.count_nonzero(abs(depths - depth) <= .02 * h) < .225 * w:
                return {}
            row = h - 1 - depth
            support = np.flatnonzero(leg[row])
            if not support.size:
                return {}
            hems.append((int(support[0]), y + row))
        return {"left_waist": (x + int(waist[0]), y + waist_y),
                "right_waist": (x + int(waist[-1]), y + waist_y),
                "left_hem": (x + hems[0][0], hems[0][1]),
                "right_hem": (x + w - 1 - hems[1][0], hems[1][1])}

    neck = int(profile[mid])
    if not .035 * h <= neck <= .22 * h:
        return {}
    points = {"neck": (x + mid, y + neck)}
    for side, sign in (("left", 1), ("right", -1)):
        # The shoulder is the bend between the steeper sleeve and the collar.
        edge = profile[::sign][:mid]
        collar = int(edge.argmin())
        shoulder = int((edge + .65 * np.arange(mid)).argmin())
        if not (.30 * w <= collar < .48 * w and .09 * w <= shoulder < collar - .05 * w
                and edge[0] - edge[shoulder] >= .10 * h and edge[0] < .75 * h):
            return {}
        outer = x if sign == 1 else x + w - 1
        points[side + "_shoulder"] = (outer + sign * shoulder, y + int(edge[shoulder]))
        points[side + "_sleeve"] = (outer, y + int(edge[0]))
    # A missing half of the lower garment is not a sleeve displacement.
    if not all(half[-max(2, h // 25):].any() for half in (mask[:, :mid], mask[:, -mid:])):
        return {}
    return points


def locate(image: Image.Image, alpha: Image.Image, category: str, mode: str) -> tuple[dict, Image.Image, str]:
    if category not in ("top", "outerwear", "one_piece", "bottom"):
        return {}, alpha, "ok"
    values = np.asarray(alpha)
    mask = values >= 128
    box = Image.fromarray(mask).getbbox()
    if not box:
        return {}, alpha, "ok"
    left, top, right, bottom = box
    if min(right - left, bottom - top) < 32:
        return {}, alpha, "ok"
    if mode == "hanger":
        cut = _hook_cut(image, values, mask, *box)
        if cut is None:
            return {}, alpha, "incomplete"
        if cut:
            alpha = alpha.copy()
            hook_box = Image.fromarray(mask[:cut]).getbbox()
            alpha.paste(0, hook_box)
            mask[:cut] = False
            left, top, right, bottom = Image.fromarray(mask).getbbox()
    points = _points(mask[top:bottom, left:right], category, left, top)
    return points, alpha, "ok"
