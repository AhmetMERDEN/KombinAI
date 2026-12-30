from http.server import BaseHTTPRequestHandler, HTTPServer
from io import BytesIO

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter

from framing import frame
from geometry import align
from landmarks import locate
from lighting import relight


# Keep disabled until the Phase 0 blind review and CPU gates pass.
RELIGHT_ENABLED = False
GEOMETRY_ENABLED = False


options = ort.SessionOptions()
options.intra_op_num_threads = 2
options.enable_cpu_mem_arena = False
options.enable_mem_pattern = False
model = ort.InferenceSession("model.onnx", options, providers=["CPUExecutionProvider"])
limit = 5 * 1024 * 1024


def predict(image):
    # https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2net.py
    pixels = np.asarray(image.resize((320, 320), Image.Resampling.LANCZOS), dtype=np.float32)
    pixels /= max(1, pixels.max())
    pixels -= [0.485, 0.456, 0.406]
    pixels /= [0.229, 0.224, 0.225]
    inputs = {model.get_inputs()[0].name: pixels.transpose(2, 0, 1)[None]}
    mask = model.run(None, inputs)[0][0, 0]
    if mask.max() < 0.7 or not 0.01 < (mask > 0.5).mean() < 0.98:
        raise ValueError()
    return mask


def _mask(body, framed):
    with Image.open(BytesIO(body), formats=["JPEG"]) as source:
        if max(source.size) > 1600:
            raise ValueError()
        image = source.convert("RGB")
    direct = predict(image)
    flipped = predict(image.transpose(Image.Transpose.FLIP_LEFT_RIGHT))[:, ::-1]
    # Where the two views disagree, prefer colors from the confident foreground.
    low = np.minimum(direct, flipped)
    high = np.maximum(direct, flipped)
    rgb = np.asarray(image.resize((320, 320)), dtype=np.int32)
    red, green, blue = rgb.transpose(2, 0, 1)
    # Coarse brightness and finer chroma keep folds of the same fabric together.
    bins = (red + green + blue) // 192 * 128**2 + (red - blue + 256) // 4 * 128 + (green - blue + 256) // 4
    fg = np.bincount(bins[low > 0.9], minlength=4 * 128**2)
    bg = np.bincount(bins[high < 0.1], minlength=4 * 128**2)
    mask = np.where(fg[bins] * 2 > bg[bins], high, low)
    # A third view can reject background caught between a sleeve and the torso.
    disputed = high - low > 0.5
    if framed and disputed.mean() > 0.05:
        try:
            rotated = np.rot90(predict(image.transpose(Image.Transpose.ROTATE_270)))
            mask = np.where(disputed & (rotated < 0.12), low, mask)
            # A flipped prediction can lose both clipped sleeves. Per-pixel
            # colour votes then punch holes in folds. Require two other views.
            if np.all(disputed[:, [0, -1]].mean(axis=0) > .02):
                inverted = predict(image.transpose(Image.Transpose.ROTATE_180))[::-1, ::-1]
                # Soft transition between weak and strong joint evidence.
                support = np.clip((np.sqrt(high * rotated) - .18) * 4, 0, 1)
                mask = np.clip(np.minimum(inverted, support), low, high)
        except ValueError:
            pass  # The two original views are still usable.
    alpha = Image.fromarray((mask * 255).astype(np.uint8))
    if framed:
        # Remove isolated specks and narrow strips left at the mask boundary.
        # Only discard isolated pixels here. Opening would also erase straps.
        neighbors = alpha.filter(ImageFilter.Kernel((3, 3), (1, 1, 1, 1, 0, 1, 1, 1, 1), scale=1))
        alpha.paste(0, mask=neighbors.point(lambda value: 255 if value < 64 else 0))
    else:
        alpha = alpha.filter(ImageFilter.MedianFilter(5))
        # Close small gaps inside patterned fabric before restoring the original size.
        alpha = alpha.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))
    alpha = alpha.resize(image.size, Image.Resampling.LANCZOS)
    return image, alpha


def segment(body, framed=False):
    return _render(*_mask(body, framed), framed)


def _has_folds(image, alpha):
    # Look for broad, smooth troughs inside the fabric, away from hard print edges.
    gray = image.convert("L")
    gray.thumbnail((320, 320))
    interior = np.asarray(alpha.resize(gray.size).filter(ImageFilter.MinFilter(17))) >= 245
    if not interior.any():
        return False
    contrast = (np.asarray(gray.filter(ImageFilter.MaxFilter(3))) -
                np.asarray(gray.filter(ImageFilter.MinFilter(3))))
    depth = np.asarray(gray.filter(ImageFilter.GaussianBlur(6)), dtype=np.int16) - np.asarray(gray)
    return np.mean((depth[interior] > 14) & (contrast[interior] <= 12)) > 0.05


def studio(body, category, mode):
    if category not in ("top", "bottom", "one_piece", "outerwear", "footwear", "accessory"):
        raise ValueError()
    if mode not in ("flat", "hanger", "unknown"):
        raise ValueError()
    image, alpha = _mask(body, True)
    points, alpha, status = locate(image, alpha, category, mode)
    # Clipping and occlusion make reshaping unsafe, but the mask can still
    # isolate and center the visible fabric without inventing missing details.
    if status == "incomplete" or _is_clipped(alpha, category):
        return _render(image, alpha, True), "ok"
    candidate, mask = align(image, alpha, points) if GEOMETRY_ENABLED else (image, alpha)
    try:
        result = _render(candidate, mask, True)
    except ValueError:
        if candidate is image:
            raise
        result = _render(image, alpha, True)
    return result, "wrinkles" if _has_folds(image, alpha) else "ok"


def _is_clipped(alpha, category):
    foreground = np.asarray(alpha) >= 128
    # Ignore isolated edge noise. A continuous run suggests clipped fabric.
    for edge in (foreground[0], foreground[-1], foreground[:, 0], foreground[:, -1]):
        length = max(3, len(edge) // 50)
        if len(edge) >= length and np.convolve(edge, np.ones(length), "valid").max() == length:
            return True
    # A wide horizontal gap through a single garment can indicate occlusion.
    if category in ("top", "bottom", "one_piece", "outerwear"):
        rows = np.flatnonzero(foreground.mean(axis=1) > 0.1)
        if len(rows) and np.any(np.diff(rows) > max(3, alpha.height // 20)):
            return True
    return False


def _render(image, alpha, framed):
    output = BytesIO()
    if framed:
        if RELIGHT_ENABLED:
            image = relight(image, alpha)
        result = frame(image, alpha)
        if result is None:
            raise ValueError()
    else:
        result = Image.composite(image, Image.new("RGB", image.size, "white"), alpha)
    result.save(output, "JPEG", quality=90)
    return output.getvalue()


def catalog(body):
    # Strip provider metadata and only accept a portrait product frame.
    with Image.open(BytesIO(body), formats=["JPEG", "PNG"]) as source:
        if not 512 <= source.height <= 1600 or abs(source.width / source.height - 0.75) > 0.025:
            raise ValueError()
        output = BytesIO()
        product = source.convert("RGB")
        product.thumbnail((864, 1152), Image.Resampling.LANCZOS)
        product.save(output, "JPEG", quality=92)
        return output.getvalue()


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass

    def do_POST(self):
        try:
            status = "ok"
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= limit:
                raise ValueError()
            if self.path == "/catalog" and self.headers.get("Content-Type") == "application/octet-stream":
                result = catalog(self.rfile.read(length))
            elif self.path in ("/segment", "/flat-lay") and self.headers.get("Content-Type") == "image/jpeg":
                body = self.rfile.read(length)
                if self.path == "/flat-lay":
                    result, status = studio(body, self.headers.get("X-Studio-Category"),
                                            self.headers.get("X-Studio-Mode", "unknown"))
                else:
                    result = segment(body)
            else:
                raise ValueError()
        except (ValueError, OSError, Image.DecompressionBombError):
            self.send_error(422)
            return
        self.send_response(200)
        self.send_header("Content-Type", "image/jpeg")
        self.send_header("X-Studio-Result", status)
        self.send_header("Content-Length", str(len(result)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(result)


if __name__ == "__main__":
    HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
