"""MRI loading, validation, previews, auto-segmentation, radiomics and location features.
Same settings as notebook Stage 3 (cells 3.1-3.3), so features match what the model was trained on."""
import logging
from pathlib import Path
import numpy as np
import nibabel as nib

MRI_KINDS = ["flair", "t1", "t1gd", "t2"]
MRI_LABELS = {"flair": "FLAIR", "t1": "T1", "t1gd": "T1Gd (contrast)", "t2": "T2", "mask": "Tumour mask"}
EXPECTED_SHAPE = (240, 240, 155)
RADIOMICS_SEQUENCES = ["flair", "t1gd", "t2"]
REGIONS = {"NEC": [1], "ED": [2], "ET": [4], "TC": [1, 4], "WT": [1, 2, 4]}
RADIOMICS_SETTINGS = {
    "normalize": False, "binWidth": 10, "voxelArrayShift": 300, "resampledPixelSpacing": None,
    "label": 1, "force2D": False, "minimumROIDimensions": 2, "minimumROISize": 30,
    "correctMask": True, "geometryTolerance": 1e-3,
}
TEXTURE_CLASSES = ["firstorder", "glcm", "glrlm", "glszm", "gldm", "ngtdm"]


# ---------------------------------------------------------------- loading / validation
def load_volume(path: Path) -> np.ndarray:
    return np.asanyarray(nib.load(str(path)).dataobj)


def inspect_nifti(path: Path, kind: str) -> tuple[bool, str, dict]:
    """Validate an uploaded NIfTI. Returns (ok, message, info)."""
    try:
        img = nib.load(str(path))
        shape = tuple(int(s) for s in img.shape)
        zooms = tuple(round(float(z), 3) for z in img.header.get_zooms()[:3])
    except Exception as e:
        return False, f"Not a readable NIfTI file ({type(e).__name__}).", {}
    if len(shape) != 3:
        return False, f"Expected a 3-D volume, got shape {shape}.", {"shape": shape}
    info = {"shape": list(shape), "spacing_mm": list(zooms), "n_slices": shape[2]}
    warnings = []
    if shape != EXPECTED_SHAPE:
        warnings.append(f"shape {shape} differs from BraTS {EXPECTED_SHAPE}")
    if any(abs(z - 1) > 0.05 for z in zooms):
        warnings.append(f"voxel size {zooms} mm differs from 1 mm")
    if kind == "mask":
        vals = set(np.unique(np.asanyarray(img.dataobj)).astype(int).tolist())
        if not vals <= {0, 1, 2, 3, 4}:
            return False, f"Mask labels {sorted(vals)} are not BraTS labels (0, 1, 2, 4).", info
        if vals <= {0}:
            return False, "Mask is empty (no tumour voxels).", info
        info["labels"] = sorted(vals)
    info["warnings"] = warnings
    msg = "Valid NIfTI" + (f" (warning: {'; '.join(warnings)})" if warnings else "")
    return True, msg, info


def to_unit(vol: np.ndarray) -> np.ndarray:
    v = vol.astype(np.float32)
    nz = v[v != 0]
    if nz.size == 0:
        return np.zeros_like(v)
    lo, hi = np.percentile(nz, [0.5, 99.5])
    out = np.clip((v - lo) / (hi - lo + 1e-6), 0, 1)
    out[v == 0] = 0
    return out


def axial_slice_png(vol_unit: np.ndarray, z: int) -> np.ndarray:
    """(X, Y) slice -> displayable uint8 image, radiological orientation like the notebook (transpose + flip up/down)."""
    z = int(np.clip(z, 0, vol_unit.shape[2] - 1))
    return (np.flipud(vol_unit[:, :, z].T) * 255).astype(np.uint8)


# ---------------------------------------------------------------- segmentation
def labels_from_segresnet(prob: np.ndarray) -> np.ndarray:
    """Bundle output channels: TC, WT, ET (sigmoid). Convert to BraTS labels 1/2/4."""
    tc, wt, et = prob[0] > 0.5, prob[1] > 0.5, prob[2] > 0.5
    seg = np.zeros(tc.shape, np.uint8)
    seg[wt] = 2
    seg[tc] = 1
    seg[et] = 4
    return seg


def bundle_input(vols: dict, order: list[str]):
    import torch
    chans = []
    for k in order:
        v = vols[k].astype(np.float32).copy()
        nz = v != 0
        v[nz] = (v[nz] - v[nz].mean()) / (v[nz].std() + 1e-8)
        chans.append(v)
    x = np.stack(chans)
    pad = [(0, 0)] + [(0, (-s) % 16) for s in x.shape[1:]]
    return torch.from_numpy(np.pad(x, pad))[None]


# ---------------------------------------------------------------- features
def location_features(vols: dict, seg: np.ndarray, zooms=(1, 1, 1)) -> dict:
    seg = seg.astype(np.int16).copy()
    seg[seg == 3] = 4
    ref = vols.get("flair")
    if ref is None:
        ref = next(iter(vols.values()))
    brain = (ref > 0) | (seg > 0)
    vox_ml = float(np.prod(zooms)) / 1000
    v = {lab: (seg == lab).sum() * vox_ml for lab in (1, 2, 4)}
    wt = v[1] + v[2] + v[4]
    tc = v[1] + v[4]
    bidx = np.argwhere(brain)
    bmin, bmax = bidx.min(0), bidx.max(0)
    bc = (bmin + bmax) / 2
    bhalf = (bmax - bmin) / 2 + 1e-6
    tidx = np.argwhere(seg > 0)
    rel = (tidx.mean(0) - bc) / bhalf
    return {
        "vol_WT_log": np.log1p(wt), "vol_TC_log": np.log1p(tc),
        "vol_ET_log": np.log1p(v[4]), "vol_NEC_log": np.log1p(v[1]), "vol_ED_log": np.log1p(v[2]),
        "ratio_NEC_WT": v[1] / wt, "ratio_ED_WT": v[2] / wt, "ratio_ET_WT": v[4] / wt,
        "ratio_TC_WT": tc / wt, "ratio_ET_TC": v[4] / (tc + 1e-6), "ratio_NEC_TC": v[1] / (tc + 1e-6),
        "ratio_WT_brain": wt / (brain.sum() * vox_ml),
        "loc_x_rel": rel[0], "loc_y_rel": rel[1], "loc_z_rel": rel[2],
        "loc_lateral_abs": abs(rel[0]), "loc_dist_center": float(np.linalg.norm(rel)),
        "loc_crosses_midline": float(((tidx[:, 0] < bc[0]).any() and (tidx[:, 0] > bc[0]).any())),
        "_volumes_ml": {"necrosis": v[1], "edema": v[2], "enhancing": v[4], "whole_tumour": wt},
    }


def parse_radiomics_name(col: str):
    """'ET_flair_glcm_Contrast' -> ('ET', 'flair', 'glcm'); 'WT_shape_Sphericity' -> ('WT', None, 'shape')."""
    parts = col.split("_")
    region = parts[0]
    if parts[1] == "shape":
        return region, None, "shape"
    return region, parts[1], parts[2]


def radiomics_features(paths: dict, seg_path: Path, needed: list[str], progress=None) -> tuple[dict, list[str]]:
    """Compute only the radiomics features the model uses. Missing sequences -> NaN (imputed by the model).
    Returns (features, notes)."""
    import SimpleITK as sitk
    from radiomics import featureextractor
    logging.getLogger("radiomics").setLevel(logging.ERROR)

    seg_img = sitk.ReadImage(str(seg_path))
    seg = sitk.GetArrayFromImage(seg_img)
    seg[seg == 3] = 4
    plan = {}
    for col in needed:
        region, seq, cls = parse_radiomics_name(col)
        if cls == "shape":
            seq = next((s for s in RADIOMICS_SEQUENCES if s in paths), next(iter(paths), None))
        plan.setdefault((region, seq), set()).add(cls)

    feats, notes = {c: np.nan for c in needed}, []
    images = {}
    for i, ((region, seq), classes) in enumerate(sorted(plan.items(), key=lambda kv: str(kv[0]))):
        if progress:
            progress(i / max(len(plan), 1), f"Radiomics {region} / {seq or 'shape'}")
        if seq is None or seq not in paths:
            notes.append(f"{region} {seq.upper() if seq else ''} not uploaded")
            continue
        if seq not in images:
            img = sitk.ReadImage(str(paths[seq]))
            a = sitk.GetArrayFromImage(img).astype(np.float32)
            if a.shape != seg.shape:
                raise ValueError(f"{seq.upper()} and the tumour mask have different shapes {a.shape} vs {seg.shape}")
            brain = (a != 0) | (seg > 0)
            a[brain] = (a[brain] - a[brain].mean()) / (a[brain].std() + 1e-6) * 100
            a[~brain] = 0
            im = sitk.GetImageFromArray(a)
            im.CopyInformation(img)
            images[seq] = im
        m = np.isin(seg, REGIONS[region]).astype(np.uint8)
        if m.sum() < RADIOMICS_SETTINGS["minimumROISize"]:
            notes.append(f"region {region} too small")
            continue
        mask = sitk.GetImageFromArray(m)
        mask.CopyInformation(images[seq])
        ex = featureextractor.RadiomicsFeatureExtractor(**RADIOMICS_SETTINGS)
        ex.disableAllFeatures()
        ex.enableImageTypes(Original={})
        for c in classes:
            ex.enableFeatureClassByName(c)
        try:
            res = ex.execute(images[seq], mask)
        except Exception as e:
            notes.append(f"{region}/{seq} failed: {type(e).__name__}")
            continue
        for name, val in res.items():
            if name.startswith("diagnostics"):
                continue
            short = name.replace("original_", "")
            key = f"{region}_shape_{short.split('_', 1)[1]}" if short.startswith("shape_") else f"{region}_{seq}_{short}"
            if key in feats:
                feats[key] = float(val)
    if progress:
        progress(1.0, "Radiomics done")
    return feats, notes
