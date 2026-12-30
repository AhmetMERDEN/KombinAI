"""Conservative framing for a single segmented garment."""

import numpy as np
from PIL import Image, ImageFilter


def _rectify_plane(image, item):
    # Only trust a separate, straight-sided mat on a uniform surround.
    # A flared garment alone gives no evidence of perspective.
    gray = np.asarray(image.convert("L"), dtype=np.int16)
    corners = gray[[0, -1]][:, [0, -1]]
    if np.ptp(corners) > 10:
        return item
    mat = np.abs(gray - int(corners.mean())) > 40
    rows = np.flatnonzero(mat.any(axis=1))
    if len(rows) < image.height * 0.65 or np.any(np.diff(rows) != 1):
        return item
    top, bottom = int(rows[0]), int(rows[-1]) + 1
    left = mat[rows].argmax(axis=1)
    right = image.width - mat[rows, ::-1].argmax(axis=1)
    widths = right - left
    if (top == 0 or bottom == image.height or left.min() == 0 or right.max() == image.width
            or widths.min() < image.width * 0.6 or np.ptp(left + right) > 4
            or np.max(np.abs(widths - np.linspace(widths[0], widths[-1], len(rows)))) > 3):
        return item
    x0, y0, x1, y1 = item.getbbox()
    if x0 <= left.max() or x1 >= right.min() or y0 <= top or y1 >= bottom:
        return item
    # Reject outlines and clutter that only resemble a mat at the edges.
    interior = mat[:, left.max():right.min()]
    if interior[top:y0].mean() < 0.95 or interior[y1:bottom].mean() < 0.95:
        return item
    ratio = float(widths[0]) / float(widths[-1])
    if not 0.05 < abs(ratio - 1) < 0.25:
        return item

    # Inverse projective map. Keep the mean width and the original height.
    height = bottom - top
    center = float((left + right).mean()) / 2
    scale = 2 * ratio / (1 + ratio)
    slope = (ratio - 1) / height
    return item.crop((0, top, image.width, bottom)).transform(
        (image.width, height), Image.Transform.PERSPECTIVE,
        (scale, center * slope, center * (1 - scale), 0, ratio, 0, 0, slope),
        Image.Resampling.BICUBIC,
    )


def _upright(item):
    # Score the silhouette only. Never mirror or reshape garment pixels.
    mask = item.getchannel("A")
    mask.thumbnail((200, 200))
    mask = mask.point(lambda value: 255 if value >= 128 else 0)
    if not mask.getbbox():
        return item

    def mismatch(angle):
        rotated = mask.rotate(angle, expand=True)
        pixels = np.asarray(rotated.crop(rotated.getbbox()))
        area = np.count_nonzero(pixels)
        return np.count_nonzero(pixels != pixels[:, ::-1]) / area if area else 1.0

    errors = {angle: mismatch(angle) for angle in range(-15, 16)}
    angle = min(errors, key=errors.get)
    if abs(angle) < 2 or errors[angle] > 0.08 or errors[0] - errors[angle] < 0.06:
        return item
    if any(abs(other - angle) > 4 and error < errors[angle] + 0.02
           for other, error in errors.items()):
        return item
    return item.rotate(angle, Image.Resampling.BICUBIC, expand=True)


def frame(image: Image.Image, alpha: Image.Image) -> Image.Image | None:
    if alpha.mode != "L" or alpha.size != image.size or min(image.size) < 2:
        return None
    values = np.asarray(alpha)
    foreground = values >= 128
    if not 0.01 < foreground.mean() < 0.98 or values.max() < 179:
        return None
    # Speckle can pass the area test but has far more edges than fabric.
    edges = sum(np.count_nonzero(np.diff(foreground, axis=axis)) for axis in (0, 1))
    if edges > foreground.sum() * 0.5:
        return None

    # Suppress uncertain fringes without eroding narrow opaque details.
    alpha = alpha.point(lambda value: max(0, min(255, (value - 64) * 2)))
    item = image.convert("RGB")
    item.putalpha(alpha)
    item = _rectify_plane(image, item)
    item = _upright(item.crop(item.getbbox()))
    item = item.crop(item.getbbox())
    item.thumbnail((810, 984), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (900, 1200), "#e5e5e5")
    x, y = (canvas.width - item.width) // 2, (canvas.height - item.height) // 2
    shadow = Image.new("L", canvas.size)
    shadow.paste(item.getchannel("A"), (x, y + 6))
    canvas.paste("#cfcfcf", (0, 0, *canvas.size), shadow.filter(ImageFilter.GaussianBlur(9)))
    canvas.paste(item, (x, y), item)
    return canvas
