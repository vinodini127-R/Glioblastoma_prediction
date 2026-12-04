"""Whole-slide image handling: validation, tissue detection and patch extraction.
Same parameters as notebook Stage 2 (0.5 um/px, 256 px patches, up to 100 per slide, tolerant tissue detector)."""
from pathlib import Path
import numpy as np
import cv2

TARGET_MPP, PATCH_SIZE, N_PATCHES, MIN_TISSUE_FRAC, SEED = 0.5, 256, 100, 0.6, 42


def open_slide(path: Path):
    import openslide
    return openslide.OpenSlide(str(path))


def slide_mpp(slide) -> tuple[float, str]:
    p = slide.properties
    for key in ("openslide.mpp-x", "aperio.MPP"):
        try:
            v = float(p.get(key))
            if np.isfinite(v) and v > 0:
                return v, "from slide metadata"
        except (TypeError, ValueError):
            pass
    try:
        obj = float(p.get("openslide.objective-power") or p.get("aperio.AppMag"))
        return 10.0 / obj, f"estimated from {obj:g}x objective"
    except (TypeError, ValueError):
        return 0.25, "unknown, assumed 40x (0.25 um/px)"


def inspect_svs(path: Path) -> tuple[bool, str, dict]:
    try:
        s = open_slide(path)
    except Exception as e:
        return False, f"Could not open as a whole-slide image ({type(e).__name__}).", {}
    mpp, src = slide_mpp(s)
    W, H = s.dimensions
    info = {"width": W, "height": H, "levels": s.level_count, "mpp": round(mpp, 4), "mpp_source": src,
            "magnification": f"{10 / mpp:.0f}x", "vendor": s.properties.get("openslide.vendor", "unknown")}
    s.close()
    return True, f"Valid slide, {W:,} x {H:,} px at {info['magnification']}", info


def thumbnail(path: Path, max_side=1024) -> np.ndarray:
    s = open_slide(path)
    W, H = s.dimensions
    f = max(W, H) / max_side
    t = np.array(s.get_thumbnail((int(W / f), int(H / f))).convert("RGB"))
    s.close()
    return t


def tissue_mask(slide, mpp0, mask_um=16.0):
    W, H = slide.dimensions
    ds = max(mask_um / mpp0, 1)
    thumb = np.array(slide.get_thumbnail((int(W / ds), int(H / ds))).convert("RGB"))
    hsv = cv2.cvtColor(thumb, cv2.COLOR_RGB2HSV)
    gray = cv2.GaussianBlur(cv2.cvtColor(thumb, cv2.COLOR_RGB2GRAY), (5, 5), 0)
    sat = cv2.GaussianBlur(hsv[..., 1], (5, 5), 0)
    ts, _ = cv2.threshold(sat, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    tg, _ = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    mask = ((sat > max(min(ts, 40), 8)) | (gray < min(tg, 225))) & (hsv[..., 2] > 40)
    mask = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    keep = np.zeros_like(mask)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= max(50, 0.001 * mask.size):
            keep[lab == i] = 1
    return keep.astype(bool), thumb, W / thumb.shape[1], H / thumb.shape[0]


def patch_ok(rgb):
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    if (((hsv[..., 1] > 12) | (gray < 215)) & (gray > 30)).mean() < 0.4:
        return False, "background"
    if gray.mean() < 50:
        return False, "dark"
    if cv2.Laplacian(gray, cv2.CV_64F).var() < 8:
        return False, "blurry"
    return True, ""


def extract_patches(path: Path, progress=None) -> dict:
    slide = open_slide(path)
    mpp0, mpp_src = slide_mpp(slide)
    patch_l0 = int(round(PATCH_SIZE * TARGET_MPP / mpp0))
    level = slide.get_best_level_for_downsample(patch_l0 / PATCH_SIZE + 1e-6)
    read_sz = int(round(patch_l0 / slide.level_downsamples[level]))
    if progress:
        progress(0.02, "Detecting tissue")
    mask, thumb, sx, sy = tissue_mask(slide, mpp0)
    W, H = slide.dimensions
    cands = []
    for frac in (MIN_TISSUE_FRAC, 0.4):                 # strict first, tolerant if too few tiles
        cands = []
        for y in range(0, H - patch_l0 + 1, patch_l0):
            for x in range(0, W - patch_l0 + 1, patch_l0):
                m = mask[int(y / sy): int((y + patch_l0) / sy) + 1, int(x / sx): int((x + patch_l0) / sx) + 1]
                if m.size and m.mean() >= frac:
                    cands.append((x, y))
        if len(cands) >= N_PATCHES:
            break
    order = np.random.default_rng(SEED).permutation(len(cands))
    patches, coords, rejects = [], [], {"background": 0, "dark": 0, "blurry": 0}
    for n_read, j in enumerate(order, 1):
        x, y = cands[j]
        arr = np.array(slide.read_region((x, y), level, (read_sz, read_sz)))
        alpha = arr[..., 3:4] / 255.0
        rgb = (arr[..., :3] * alpha + 255 * (1 - alpha)).astype(np.uint8)
        if read_sz != PATCH_SIZE:
            rgb = cv2.resize(rgb, (PATCH_SIZE, PATCH_SIZE), interpolation=cv2.INTER_AREA)
        ok, why = patch_ok(rgb)
        if not ok:
            rejects[why] += 1
            continue
        patches.append(rgb)
        coords.append((x, y))
        if progress and len(patches) % 5 == 0:
            progress(0.05 + 0.95 * len(patches) / N_PATCHES, f"Extracted {len(patches)} of up to {N_PATCHES} patches")
        if len(patches) >= N_PATCHES:
            break
    # display thumbnail (up to 1200 px) with the tissue mask and the sampled patches
    f = max(W, H) / 1200
    thumb = np.array(slide.get_thumbnail((max(1, int(W / f)), max(1, int(H / f)))).convert("RGB"))
    slide.close()
    mask_big = cv2.resize(mask.astype(np.uint8), (thumb.shape[1], thumb.shape[0]), interpolation=cv2.INTER_NEAREST).astype(bool)
    sx, sy = W / thumb.shape[1], H / thumb.shape[0]
    vis = thumb.copy()
    vis[mask_big] = (0.7 * vis[mask_big] + 0.3 * np.array([32, 166, 155])).astype(np.uint8)
    for (x, y) in coords:
        cv2.rectangle(vis, (int(x / sx), int(y / sy)), (int((x + patch_l0) / sx), int((y + patch_l0) / sy)), (40, 118, 184), 2)
    return {"patches": np.stack(patches) if patches else np.zeros((0, PATCH_SIZE, PATCH_SIZE, 3), np.uint8),
            "coords": np.array(coords).reshape(-1, 2), "mask_overlay": vis, "thumb": thumb,
            "scale": (sx, sy), "patch_l0": patch_l0,
            "info": {"mpp": round(mpp0, 4), "mpp_source": mpp_src, "patch_l0": patch_l0, "tissue_tiles": len(cands),
                     "n_patches": len(patches), "rejected": rejects, "tissue_fraction": round(float(mask.mean()), 3)}}


def macenko_normalize(img, ref_he, ref_max, Io=240, alpha=1, beta=0.15):
    """Macenko stain normalisation to the training reference (same as notebook cell 5.9)."""
    ref_he, ref_max = np.asarray(ref_he), np.asarray(ref_max)
    od = -np.log((img.reshape(-1, 3).astype(np.float64) + 1) / Io)
    odt = od[(od > beta).all(axis=1)]
    if len(odt) < 100:
        return img
    _, v = np.linalg.eigh(np.cov(odt.T))
    v = v[:, 1:3]
    phi = np.arctan2((odt @ v)[:, 1], (odt @ v)[:, 0])
    a0, a1 = np.percentile(phi, alpha), np.percentile(phi, 100 - alpha)
    v1, v2 = v @ np.array([np.cos(a0), np.sin(a0)]), v @ np.array([np.cos(a1), np.sin(a1)])
    HE = np.array([v1, v2]).T if v1[0] > v2[0] else np.array([v2, v1]).T
    HE = HE / np.linalg.norm(HE, axis=0)
    HE *= np.sign(HE.sum(axis=0))
    conc = np.linalg.lstsq(HE, od.T, rcond=None)[0]
    max_c = np.percentile(np.linalg.lstsq(HE, odt.T, rcond=None)[0], 99, axis=1)
    conc *= (ref_max / (max_c + 1e-6))[:, None]
    return np.clip(Io * np.exp(-(ref_he @ conc)).T.reshape(img.shape), 0, 255).astype(np.uint8)
