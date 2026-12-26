from http.server import BaseHTTPRequestHandler, HTTPServer
from io import BytesIO

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter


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


def flat_lay(image, alpha):
    bounds = alpha.point(lambda v: 255 if v >= 96 else 0).getbbox()
    if not bounds:
        raise ValueError()
    item = image.crop(bounds)
    item.putalpha(alpha.crop(bounds))
    item.thumbnail((810, 984), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (900, 1200), "#e5e5e5")
    x, y = (canvas.width - item.width) // 2, (canvas.height - item.height) // 2
    shadow = Image.new("L", canvas.size)
    shadow.paste(item.getchannel("A"), (x, y + 8))
    canvas.paste("#bcbcbc", (0, 0, *canvas.size), shadow.filter(ImageFilter.GaussianBlur(12)))
    canvas.paste(item, (x, y), item)
    return canvas


def segment(body, framed=False):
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
    if framed and (high - low > 0.5).mean() > 0.05:
        try:
            rotated = np.rot90(predict(image.transpose(Image.Transpose.ROTATE_270)))
            mask = np.where((high - low > 0.5) & (rotated < 0.12), low, mask)
        except ValueError:
            pass  # The two original views are still usable.
    alpha = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))
    # Close small gaps inside patterned fabric before restoring the original size.
    alpha = alpha.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))
    if framed:
        # Remove isolated specks and narrow strips left at the mask boundary.
        alpha = alpha.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
    alpha = alpha.resize(image.size, Image.Resampling.LANCZOS)
    output = BytesIO()
    if framed:
        result = flat_lay(image, alpha)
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
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= limit:
                raise ValueError()
            if self.path == "/catalog" and self.headers.get("Content-Type") == "application/octet-stream":
                result = catalog(self.rfile.read(length))
            elif self.path in ("/segment", "/flat-lay") and self.headers.get("Content-Type") == "image/jpeg":
                result = segment(self.rfile.read(length), framed=self.path == "/flat-lay")
            else:
                raise ValueError()
        except (ValueError, OSError, Image.DecompressionBombError):
            self.send_error(422)
            return
        self.send_response(200)
        self.send_header("Content-Type", "image/jpeg")
        self.send_header("Content-Length", str(len(result)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(result)


if __name__ == "__main__":
    HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
