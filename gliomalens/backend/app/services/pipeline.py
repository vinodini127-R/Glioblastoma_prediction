"""Background jobs: histology preprocessing (step 3 of the upload page) and the full prediction run.
Progress values reported here come from the actual work (files done, patches extracted, regions computed)."""
import json
import traceback
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import nibabel as nib

from ..db import SessionLocal, Draft, Prediction
from ..ml.model import get_registry
from ..ml import mri as M
from ..ml import histology as H
from ..ml.gradcam import mri_gradcam, get_scorer
from . import storage as S
from .images import save_png, jet, diverging_rgba
from . import cohort as C

EXECUTOR = ThreadPoolExecutor(max_workers=1)        # one heavy job at a time (GPU memory)

STAGES = [
    ("validate", "Validating uploaded files"),
    ("load", "Loading MRI and histopathology"),
    ("mri_pre", "MRI preprocessing"),
    ("histo_pre", "Histopathology preprocessing"),
    ("features", "Feature extraction (radiomics + Phikon foundation model)"),
    ("fusion", "Multimodal feature fusion"),
    ("classify", "Survival classification"),
    ("risk", "Risk score prediction"),
    ("time", "Survival time estimation"),
    ("explain", "Prediction explanation"),
    ("gradcam", "Generating Grad-CAM explanations"),
]
MOD_LABEL = {"MRI radiomics": "MRI radiomics", "MRI location/volume": "MRI tumour size/location",
             "Histology (Phikon clusters)": "histopathology", "Clinical": "age/sex"}


def initial_stages():
    return [{"key": k, "label": l, "status": "pending", "progress": 0.0, "detail": ""} for k, l in STAGES]


class Tracker:
    def __init__(self, pred_id):
        self.pred_id = pred_id

    def set(self, key, status=None, progress=None, detail=None):
        with SessionLocal() as db:
            p = db.get(Prediction, self.pred_id)
            stages = [dict(s) for s in p.stages]
            for s in stages:
                if s["key"] == key:
                    if status: s["status"] = status
                    if progress is not None: s["progress"] = float(round(progress, 3))
                    if detail is not None: s["detail"] = detail
                    if status == "done": s["progress"] = 1.0
            p.stages = stages
            if p.status == "queued":
                p.status = "running"
            db.commit()

    def cb(self, key):
        return lambda frac, detail="": self.set(key, "running", frac, detail)


# ---------------------------------------------------------------- histology preprocessing (draft level)
def _set_draft(draft_id, **kw):
    with SessionLocal() as db:
        d = db.get(Draft, draft_id)
        for k, v in kw.items():
            setattr(d, k, v)
        db.commit()


def preprocess_histology(draft_id: str, svs_path):
    out_dir = S.histo_dir(draft_id)
    try:
        _set_draft(draft_id, histo_status="running", histo_progress={"fraction": 0.0, "detail": "Opening slide"})
        res = H.extract_patches(svs_path, progress=lambda f, d="": _set_draft(
            draft_id, histo_progress={"fraction": float(f), "detail": d}))
        np.savez_compressed(out_dir / "patches.npz", patches=res["patches"], coords=res["coords"])
        save_png(res["mask_overlay"], out_dir / "slide_overlay.jpg")
        save_png(res["thumb"], out_dir / "slide_thumb.jpg")
        for i, p in enumerate(res["patches"]):
            save_png(p, out_dir / f"patch_{i:03d}.jpg")
        sx, sy = res["scale"]
        boxes = [[int(x / sx), int(y / sy), int(res["patch_l0"] / sx), int(res["patch_l0"] / sy)] for x, y in res["coords"]]
        info = res["info"] | {"thumb_size": list(res["thumb"].shape[1::-1]), "boxes": boxes}
        status = "done" if res["info"]["n_patches"] >= 1 else "failed"
        _set_draft(draft_id, histo_status=status, histo_info=info,
                   histo_progress={"fraction": 1.0, "detail": f"{res['info']['n_patches']} tissue patches extracted"
                                   if status == "done" else "No usable tissue patches were found on this slide"})
    except Exception as e:
        _set_draft(draft_id, histo_status="failed", histo_progress={"fraction": 0.0, "detail": f"{type(e).__name__}: {e}"})


def start_histology(draft_id: str, svs_path):
    _set_draft(draft_id, histo_status="running", histo_progress={"fraction": 0.0, "detail": "Queued"})
    EXECUTOR.submit(preprocess_histology, draft_id, svs_path)


# ---------------------------------------------------------------- helpers
def pick_slices(seg: np.ndarray, n=9) -> list[int]:
    area = (seg > 0).sum(axis=(0, 1))
    zs = np.where(area > 0)[0]
    if len(zs) == 0:
        return [seg.shape[2] // 2]
    best = int(np.argmax(area))
    sel = set(np.linspace(zs.min(), zs.max(), n).round().astype(int).tolist()) | {best}
    return sorted(sel)


def explanation_text(res: dict, imputed: list, warnings: list) -> str:
    pos = [c for c in res["contributions"] if c["value"] > 0][:3]
    neg = [c for c in res["contributions"] if c["value"] < 0][:2]
    shares = sorted(res["modality_shares"].items(), key=lambda kv: -kv[1])
    lead = MOD_LABEL.get(shares[0][0], shares[0][0]) if shares else "the combined features"

    def nice(c):
        n = c["feature"]
        return n.replace("tissue_cluster_", "histology tissue cluster ").replace("_", " ")

    pct = int(round(res["risk_percentile"]))
    suf = "th" if 10 <= pct % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(pct % 10, "th")
    txt = (f"The model ranks this patient at the {pct}{suf} percentile of risk among the "
           f"{len(get_registry().fusion.risk_ref)} training patients ({res['risk_group']} risk group). "
           f"The estimated probability of surviving beyond {res['cutoff_months']:.0f} months is {res['p_long']:.0%}, "
           f"so the predicted category is {res['survival_category']} survival, and the predicted median survival is "
           f"{res['median_months']:.1f} months{' (or longer: the curve does not fall below 50% within follow-up)' if res['median_capped'] else ''}. ")
    if pos:
        txt += "Factors that increased the risk most: " + ", ".join(nice(c) for c in pos) + ". "
    if neg:
        txt += "Factors that lowered it: " + ", ".join(nice(c) for c in neg) + ". "
    txt += f"Overall, {lead} contributed the largest share of this prediction."
    if imputed:
        txt += f" {len(imputed)} of the model's MRI radiomics inputs could not be measured and were filled with typical cohort values, which makes this prediction less specific."
    return txt


# ---------------------------------------------------------------- the prediction run
def run_prediction(pred_id: str):
    tr = Tracker(pred_id)
    reg = get_registry()
    fus = reg.fusion
    out = S.run_dir(pred_id)
    warnings, notes = [], {}
    try:
        with SessionLocal() as db:
            p = db.get(Prediction, pred_id)
            d = db.get(Draft, p.draft_id)
            files, inputs, age, sex = dict(d.files), dict(p.inputs), p.age, p.sex
            cohort_id = inputs.get("cohort_id")

        # 1. validate --------------------------------------------------------------------
        tr.set("validate", "running")
        if cohort_id:
            cp = C.cohort_paths(cohort_id)
            paths = {k: cp[k] for k in M.MRI_KINDS if isinstance(cp.get(k), str)}
            seg_path = cp["seg"]
        else:
            bad = [k for k, f in files.items() if not f.get("valid")]
            if bad:
                raise ValueError(f"Invalid uploads: {', '.join(bad)}")
            paths = {k: S.case_dir(p.draft_id) / "uploads" / files[k]["stored"] for k in M.MRI_KINDS if k in files}
            seg_path = S.case_dir(p.draft_id) / "uploads" / files["mask"]["stored"] if "mask" in files else None
            if not paths:
                raise ValueError("At least one MRI sequence is required.")
            if "svs" not in files:
                raise ValueError("A histopathology slide (.svs) is required.")
            if seg_path is None and set(paths) != set(M.MRI_KINDS):
                raise ValueError("Without a tumour mask, all four MRI sequences (FLAIR, T1, T1Gd, T2) are needed for automatic segmentation.")
        tr.set("validate", "done", detail=f"{len(paths)} MRI sequence(s), {'mask' if seg_path else 'no mask'}, 1 slide")

        # 2. load ------------------------------------------------------------------------
        tr.set("load", "running")
        vols, zooms = {}, (1.0, 1.0, 1.0)
        for i, (k, pth) in enumerate(paths.items()):
            img = nib.load(str(pth))
            vols[k] = np.asanyarray(img.dataobj).astype(np.float32)
            zooms = tuple(float(z) for z in img.header.get_zooms()[:3])
            tr.set("load", "running", (i + 1) / (len(paths) + 1), f"Loaded {k.upper()}")
        shapes = {v.shape for v in vols.values()}
        if len(shapes) > 1:
            raise ValueError(f"MRI sequences have different shapes: {sorted(shapes)}")
        tr.set("load", "done", detail=f"MRI {next(iter(shapes))}, slide ready")

        # 3. MRI preprocessing -----------------------------------------------------------
        tr.set("mri_pre", "running", 0.1, "Normalising intensities")
        unit = {k: M.to_unit(v) for k, v in vols.items()}
        if seg_path is not None:
            seg = np.asanyarray(nib.load(str(seg_path)).dataobj).astype(np.uint8)
            seg[seg == 3] = 4
            if seg.shape != next(iter(shapes)):
                raise ValueError(f"Tumour mask shape {seg.shape} does not match the MRI {next(iter(shapes))}.")
            seg_source = "uploaded mask"
        else:
            import torch
            tr.set("mri_pre", "running", 0.4, "Automatic tumour segmentation (SegResNet)")
            net, order = reg.segnet()
            x = M.bundle_input(vols, order).to(reg.device)
            with torch.no_grad():
                prob = torch.sigmoid(net(x))[0].float().cpu().numpy()
            sh = next(iter(shapes))
            seg = M.labels_from_segresnet(prob[:, :sh[0], :sh[1], :sh[2]])
            seg_path = out / "auto_segmentation.nii.gz"
            ref = nib.load(str(next(iter(paths.values()))))
            nib.save(nib.Nifti1Image(seg, ref.affine, ref.header), str(seg_path))
            seg_source = "automatic (SegResNet BraTS)"
            warnings.append("The tumour was segmented automatically; check the outline in the MRI viewer.")
        if (seg > 0).sum() < 1000:
            warnings.append(f"Very small tumour region ({int((seg > 0).sum())} voxels); MRI features may be unreliable.")
        zs = pick_slices(seg)
        for k in unit:
            for z in zs:
                save_png(M.axial_slice_png(unit[k], z), out / f"mri_{k}_z{z:03d}.png")
        for j, z in enumerate(zs):
            lab = np.flipud(seg[:, :, z].T)
            rgba = np.zeros(lab.shape + (4,), np.uint8)
            for v, col in ((2, (229, 163, 59)), (1, (140, 123, 209)), (4, (32, 166, 155))):
                rgba[lab == v] = (*col, 170)
            save_png(rgba, out / f"seg_z{z:03d}.png")
        tr.set("mri_pre", "done", detail=f"Tumour: {seg_source}")

        # 4. histology preprocessing ----------------------------------------------------
        tr.set("histo_pre", "running")
        if cohort_id:
            cf = C.cohort_features(cohort_id)
            patches, coords = cf["patches"], cf["coords"]
            tr.set("histo_pre", "done", detail=f"{len(patches)} stored cohort patches")
        else:
            hz = S.histo_dir(p.draft_id) / "patches.npz"
            if not hz.exists():
                svs = S.case_dir(p.draft_id) / "uploads" / files["svs"]["stored"]
                preprocess_histology(p.draft_id, svs)
            if not hz.exists():
                raise ValueError("Histopathology preprocessing failed: no tissue patches.")
            dz = np.load(hz)
            patches, coords = dz["patches"], dz["coords"]
            tr.set("histo_pre", "done", detail=f"{len(patches)} tissue patches at 0.5 µm/px")
        if len(patches) < 20:
            warnings.append(f"Only {len(patches)} usable tissue patches (training slides had about 100).")
        if len(patches) == 0:
            raise ValueError("No usable tissue patches on the slide.")

        # 5. feature extraction ---------------------------------------------------------
        tr.set("features", "running", 0.0, "Radiomics")
        missing = [k.upper() for k in M.RADIOMICS_SEQUENCES if k not in paths]
        if cohort_id:
            rad, loc, emb = cf["rad"], cf["loc"], cf["emb"]
            rad_notes = []
            locv = M.location_features(vols, seg, zooms)
            notes["volumes_ml"] = {k: round(float(v), 1) for k, v in locv["_volumes_ml"].items()}
            tr.set("features", "running", 1.0, "Loaded stored cohort features")
        else:
            rad, rad_notes = M.radiomics_features(paths, seg_path, fus.rad_cols,
                                                  progress=lambda f, dd="": tr.set("features", "running", 0.5 * f, dd))
            locv = M.location_features(vols, seg, zooms)
            notes["volumes_ml"] = {k: round(float(v), 1) for k, v in locv.pop("_volumes_ml").items()}
            loc = locv
            emb = reg.embed(patches, progress=lambda f, dd="": tr.set("features", "running", 0.5 + 0.5 * f, dd))
            if missing:
                warnings.append(f"Not uploaded: {', '.join(missing)}. Radiomics features from these sequences were filled with cohort-typical values.")
        clin = {"age": float(age), "sex_male": 1.0 if sex == "male" else 0.0}
        np.save(out / "patch_embeddings.npy", emb)
        tr.set("features", "done", detail=f"{len(fus.rad_cols)} radiomics + {len(fus.loc_cols)} location/volume + {emb.shape[1]}-d Phikon embeddings × {len(emb)} patches")

        # 6. fusion ----------------------------------------------------------------------
        tr.set("fusion", "running")
        raw, xstd, imputed = fus.features(rad, loc, clin, emb)
        far = [n for n, z in zip(fus.names, xstd) if abs(z) > 4]
        if far:
            warnings.append(f"Some inputs are far outside the training range: {', '.join(far[:5])}.")
        tr.set("fusion", "done", detail=f"{len(xstd)} fused inputs (early fusion: radiomics | location | tissue clusters | age, sex)")

        # 7-9. Cox model outputs ---------------------------------------------------------
        res = fus.predict(xstd)
        tr.set("classify", "done", detail=f"{res['survival_category'].title()} survival (P(>{res['cutoff_months']:.0f} mo) = {res['p_long']:.2f})")
        tr.set("risk", "done", detail=f"Risk score {res['risk_score']:+.2f}, percentile {res['risk_percentile']:.0f}")
        tr.set("time", "done", detail=f"Median {res['median_months']:.1f} months")

        # 10. explanation ----------------------------------------------------------------
        tr.set("explain", "running")
        res["explanation"] = explanation_text(res, imputed, warnings)
        res["imputed_features"] = imputed
        res["features_raw"] = {n: float(v) for n, v in zip(fus.names, raw)}
        tr.set("explain", "done")

        # 11. Grad-CAM -------------------------------------------------------------------
        tr.set("gradcam", "running", 0.05, "Radiomics region map")
        rc = {r: sum(c["value"] for c in res["contributions"] if c["feature"].startswith(r + "_") and c["modality"] == "MRI radiomics")
              for r in M.REGIONS}
        lim = max(1e-3, max(abs(v) for v in rc.values()))
        for z in zs:
            lab = np.flipud(seg[:, :, z].T)
            vm = np.full(lab.shape, np.nan)
            for L in (1, 2, 4):
                vm[lab == L] = sum(v for r, v in rc.items() if L in M.REGIONS[r])
            save_png(diverging_rgba(vm, lim), out / f"region_z{z:03d}.png")
        gc = {"slices": zs, "modalities": list(unit), "region_contrib": rc, "region_lim": lim}
        if set(vols) == set(M.MRI_KINDS):
            try:
                tr.set("gradcam", "running", 0.3, "MRI Grad-CAM (SegResNet)")
                cam, deep_risk, inside = mri_gradcam(reg, vols, seg)
                for z in zs:
                    c = np.flipud(cam[:, :, z].T)
                    rgba = np.dstack([jet(c), np.where(c > 0.02, 255, 0).astype(np.uint8)])     # transparent where no influence
                    save_png(rgba, out / f"cam_z{z:03d}.png")
                gc |= {"mri_available": True, "deep_risk": deep_risk, "raising_share": inside}
            except Exception as e:
                gc |= {"mri_available": False, "mri_message": f"MRI Grad-CAM failed: {type(e).__name__}: {e}"}
        else:
            gc |= {"mri_available": False,
                   "mri_message": "MRI Grad-CAM uses the SegResNet network, which needs all four sequences (FLAIR, T1, T1Gd, T2). "
                                  "The radiomics region map is shown instead."}
        tr.set("gradcam", "running", 0.7, "Histology patch scores")
        scorer = get_scorer(reg)
        scores = scorer.scores(emb)
        np.savez_compressed(out / "patches.npz", patches=patches)
        for i, ptc in enumerate(patches):
            save_png(ptc[16:240, 16:240], out / f"patch_{i:03d}.jpg")      # the 224 px centre the model sees
        order = np.argsort(-scores)
        gc["patches"] = [{"index": int(i), "score": float(scores[i]),
                          "cluster": int(fus.kmeans.predict((emb[i] / np.linalg.norm(emb[i]))[None])[0])} for i in range(len(patches))]
        gc["top_raising"] = [int(i) for i in order[:6]]
        gc["top_lowering"] = [int(i) for i in order[::-1][:6]]
        for i in gc["top_raising"][:3] + gc["top_lowering"][:3]:      # pre-compute a few for the report
            hc, _ = scorer.gradcam(patches[i])
            save_png(jet(hc), out / f"hcam_{i:03d}.png")
        if not cohort_id:
            hd = S.histo_dir(p.draft_id)
            if (hd / "slide_overlay.jpg").exists():
                (out / "slide_overlay.jpg").write_bytes((hd / "slide_overlay.jpg").read_bytes())
                with SessionLocal() as db:
                    gc["slide"] = db.get(Draft, p.draft_id).histo_info
        res["gradcam"] = gc
        res["warnings"] = warnings
        res["notes"] = notes | {"segmentation": seg_source, "radiomics_notes": rad_notes,
                                "n_patches": int(len(patches)), "mri_inputs": [k.upper() for k in paths]}
        tr.set("gradcam", "done", detail="MRI and histology explanations ready")

        (out / "result.json").write_text(json.dumps(res))
        with SessionLocal() as db:
            pp = db.get(Prediction, pred_id)
            pp.results, pp.status = res, "completed"
            pp.survival_category, pp.risk_score, pp.survival_months = res["survival_category"], res["risk_score"], res["median_months"]
            db.commit()
    except Exception as e:
        traceback.print_exc()
        with SessionLocal() as db:
            pp = db.get(Prediction, pred_id)
            stages = [dict(s) for s in pp.stages]
            for s in stages:
                if s["status"] == "running":
                    s["status"] = "failed"
            pp.stages, pp.status, pp.error = stages, "failed", f"{type(e).__name__}: {e}"
            db.commit()


def start_prediction(pred_id: str):
    EXECUTOR.submit(run_prediction, pred_id)
