import io
import numpy as np
from PIL import Image
from matplotlib import cm, colors


def save_png(arr: np.ndarray, path, quality=None):
    img = Image.fromarray(arr)
    if str(path).endswith(".jpg"):
        img.convert("RGB").save(path, quality=quality or 90)
    else:
        img.save(path, optimize=True)


def png_bytes(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return buf.getvalue()


def jet(cam01: np.ndarray) -> np.ndarray:
    """0..1 map -> RGB uint8 with the jet colour map (blue = low, yellow = middle, red = high)."""
    return (cm.jet(np.clip(cam01, 0, 1))[..., :3] * 255).astype(np.uint8)


def diverging_rgba(values: np.ndarray, lim: float) -> np.ndarray:
    """NaN = transparent; negative = blue, positive = red (RdBu_r)."""
    norm = colors.Normalize(vmin=-lim, vmax=lim)
    rgba = cm.RdBu_r(norm(np.nan_to_num(values)))
    rgba[..., 3] = np.where(np.isfinite(values), 0.85, 0.0)
    return (rgba * 255).astype(np.uint8)
