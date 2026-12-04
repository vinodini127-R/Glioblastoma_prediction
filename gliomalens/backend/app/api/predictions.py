import csv
import io
import json
import shutil
from datetime import datetime, time as dtime, timezone
import numpy as np
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, Query
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from ..config import get_settings
from ..db import SessionLocal, Draft, Prediction, new_id
from ..ml import mri as M
from ..ml import histology as H
from ..ml.model import get_registry
from ..services import storage as S
from ..services import pipeline as P
from ..services import cohort as C
from ..services.images import png_bytes, save_png, jet
from ..services.report import build_report

router = APIRouter(prefix="/api", tags=["predictions"])
KINDS = M.MRI_KINDS + ["mask", "svs"]


# ---------------------------------------------------------------- helpers
def draft_or_404(db, draft_id) -> Draft:
    d = db.get(Draft, draft_id)
    if not d:
        raise HTTPException(404, "Upload session not found")
    return d


def pred_or_404(db, pred_id) -> Prediction:
    p = db.get(Prediction, pred_id)
    if not p:
        raise HTTPException(404, "Prediction not found")
    return p


def public_draft(d: Draft) -> dict:
    return {"draft_id": d.id, "files": {k: {kk: vv for kk, vv in f.items() if kk != "stored"} for k, f in d.files.items()},
            "histology": {"status": d.histo_status, "progress": d.histo_progress,
                          "info": {k: v for k, v in (d.histo_info or {}).items()}}}


def public_prediction(p: Prediction, full=True) -> dict:
    out = {"id": p.id, "patient_id": p.patient_id, "age": p.age, "sex": p.sex,
           "created_at": p.created_at.astimezone(timezone.utc).isoformat(), "model_version": p.model_version,
           "is_demo": p.is_demo, "status": p.status, "error": p.error,
           "survival_category": p.survival_category, "risk_score": p.risk_score, "survival_months": p.survival_months,
           "observed": p.observed or None}
    if full:
        out |= {"stages": p.stages, "results": p.results or None, "inputs": p.inputs}
    return out


# ---------------------------------------------------------------- uploads
@router.post("/predictions/upload")
async def upload(file: UploadFile = File(...), kind: str = Form(...), draft_id: str | None = Form(None)):
    if kind not in KINDS:
        raise HTTPException(400, f"Unknown file type '{kind}'")
    name = file.filename or ""
    low = name.lower()
    if kind == "svs" and not low.endswith(".svs"):
        raise HTTPException(400, "Histopathology must be an Aperio .svs whole-slide image")
    if kind != "svs" and not (low.endswith(".nii") or low.endswith(".nii.gz")):
        raise HTTPException(400, "MRI and mask files must be .nii or .nii.gz")
    st = get_settings()
    limit = (st.MAX_SVS_MB if kind == "svs" else st.MAX_MRI_MB) * 1024 * 1024
    with SessionLocal() as db:
        d = db.get(Draft, draft_id) if draft_id else None
        if d is None:
            d = Draft(id=new_id(), files={})
            db.add(d)
            db.commit()
        S.remove_upload(d.id, kind)
        dest = S.upload_path(d.id, kind, name)
        size = 0
        with open(dest, "wb") as fh:
            while chunk := await file.read(4 * 1024 * 1024):
                size += len(chunk)
                if size > limit:
                    fh.close()
                    dest.unlink(missing_ok=True)
                    raise HTTPException(413, f"File is larger than the {limit // 1024 // 1024} MB limit")
                fh.write(chunk)
        ok, msg, info = (H.inspect_svs(dest) if kind == "svs" else M.inspect_nifti(dest, kind))
        files = dict(d.files)
        files[kind] = {"filename": name, "size": size, "stored": dest.name, "valid": ok, "message": msg, "info": info}
        d.files = files
        if kind == "svs":
            d.histo_status, d.histo_progress, d.histo_info = "none", {}, {}
        db.commit()
        if not ok:
            dest.unlink(missing_ok=True)
        return public_draft(d) | {"kind": kind}


@router.delete("/predictions/upload/{draft_id}/{kind}")
def remove(draft_id: str, kind: str):
    with SessionLocal() as db:
        d = draft_or_404(db, draft_id)
        files = dict(d.files)
        files.pop(kind, None)
        d.files = files
        if kind == "svs":
            d.histo_status, d.histo_progress, d.histo_info = "none", {}, {}
        db.commit()
        S.remove_upload(draft_id, kind)
        return public_draft(d)


@router.get("/drafts/{draft_id}")
def get_draft(draft_id: str):
    with SessionLocal() as db:
        return public_draft(draft_or_404(db, draft_id))


@router.get("/drafts/{draft_id}/mri/{kind}/preview")
def mri_preview(draft_id: str, kind: str, z: int | None = None):
    if kind not in M.MRI_KINDS + ["mask"]:
        raise HTTPException(400, "Unknown MRI type")
    with SessionLocal() as db:
        d = draft_or_404(db, draft_id)
        f = d.files.get(kind)
        if not f or not f.get("valid"):
            raise HTTPException(404, "No valid file uploaded")
    vol = M.load_volume(S.case_dir(draft_id) / "uploads" / f["stored"])
    z = vol.shape[2] // 2 if z is None else z
    if kind == "mask":
        lab = np.flipud(vol[:, :, int(np.clip(z, 0, vol.shape[2] - 1))].T).astype(np.uint8)
        rgb = np.full(lab.shape + (3,), 245, np.uint8)
        for v, col in ((2, (229, 163, 59)), (1, (140, 123, 209)), (3, (32, 166, 155)), (4, (32, 166, 155))):
            rgb[lab == v] = col
        return Response(png_bytes(rgb), media_type="image/png")
    return Response(png_bytes(M.axial_slice_png(M.to_unit(vol), z)), media_type="image/png",
                    headers={"Cache-Control": "max-age=3600"})


@router.post("/predictions/preprocess")
def preprocess(body: dict):
    draft_id = body.get("draft_id")
    with SessionLocal() as db:
        d = draft_or_404(db, draft_id)
        f = d.files.get("svs")
        if not f or not f.get("valid"):
            raise HTTPException(400, "Upload a valid .svs slide first")
        if d.histo_status == "running":
            return public_draft(d)
    P.start_histology(draft_id, S.case_dir(draft_id) / "uploads" / f["stored"])
    with SessionLocal() as db:
        return public_draft(db.get(Draft, draft_id))


@router.get("/drafts/{draft_id}/histo/{name}")
def histo_file(draft_id: str, name: str):
    return FileResponse(S.safe_file(S.histo_dir(draft_id), name))


@router.get("/drafts/{draft_id}/slide-thumbnail")
def slide_thumbnail(draft_id: str):
    with SessionLocal() as db:
        f = draft_or_404(db, draft_id).files.get("svs")
    if not f or not f.get("valid"):
        raise HTTPException(404, "No valid slide")
    out = S.histo_dir(draft_id) / "preview_thumb.jpg"
    if not out.exists():
        save_png(H.thumbnail(S.case_dir(draft_id) / "uploads" / f["stored"]), out)
    return FileResponse(out)


# ---------------------------------------------------------------- runs
class RunRequest(BaseModel):
    draft_id: str
    patient_id: str = Field(min_length=1, max_length=64)
    age: float = Field(ge=0, le=120)
    sex: str = Field(pattern="^(male|female)$")


def _require_model():
    reg = get_registry()
    if reg.fusion is None:
        raise HTTPException(503, reg.load_error or "Model not loaded")
    return reg


@router.post("/predictions/run")
def run(req: RunRequest):
    reg = _require_model()
    with SessionLocal() as db:
        d = draft_or_404(db, req.draft_id)
        f = d.files
        mri = [k for k in M.MRI_KINDS if f.get(k, {}).get("valid")]
        problems = []
        if not mri:
            problems.append("Upload at least one MRI sequence.")
        if not f.get("svs", {}).get("valid"):
            problems.append("Upload a valid .svs histopathology slide.")
        if not f.get("mask", {}).get("valid") and len(mri) < 4:
            problems.append("Upload a tumour mask, or all four MRI sequences for automatic segmentation.")
        if any(not v.get("valid") for v in f.values()):
            problems.append("Remove or replace the invalid file(s).")
        if problems:
            raise HTTPException(400, " ".join(problems))
        p = Prediction(id=new_id(), draft_id=d.id, patient_id=req.patient_id.strip(), age=req.age, sex=req.sex,
                       model_version=reg.fusion.version, stages=P.initial_stages(),
                       inputs={"mri": mri, "mask": "mask" in f, "svs": f["svs"]["filename"]})
        db.add(p)
        db.commit()
    P.start_prediction(p.id)
    return {"prediction_id": p.id}


@router.get("/cohort/patients")
def cohort_patients():
    if get_registry().fusion is None:
        return []
    t = C.cohort_table()
    return [{"patient_id": pid, "age": float(r["age"]), "sex": "male" if r["sex_male"] == 1 else "female"}
            for pid, r in t.iterrows()]


@router.post("/predictions/cohort-example")
def cohort_example(body: dict):
    """Runs the real model on a training-cohort patient (stored features) - clearly flagged as in-sample."""
    reg = _require_model()
    pid = body.get("patient_id")
    t = C.cohort_table()
    if pid not in t.index:
        raise HTTPException(404, "Patient not in the research cohort")
    r = t.loc[pid]
    with SessionLocal() as db:
        d = Draft(id=new_id(), files={})
        db.add(d)
        p = Prediction(id=new_id(), draft_id=d.id, patient_id=pid, age=float(r["age"]),
                       sex="male" if r["sex_male"] == 1 else "female", model_version=reg.fusion.version, is_demo=True,
                       stages=P.initial_stages(), inputs={"cohort_id": pid, "mri": M.MRI_KINDS, "mask": True},
                       observed={"time_days": float(r["time_days"]), "event": int(r["event"])})
        db.add(p)
        db.commit()
    P.start_prediction(p.id)
    return {"prediction_id": p.id}


@router.get("/predictions/history")
def history(q: str | None = None, date_from: str | None = None, date_to: str | None = None,
            limit: int = Query(200, le=1000)):
    with SessionLocal() as db:
        s = select(Prediction).order_by(Prediction.created_at.desc()).limit(limit)
        if q:
            s = s.where(Prediction.patient_id.ilike(f"%{q.strip()}%"))
        if date_from:
            s = s.where(Prediction.created_at >= datetime.combine(datetime.fromisoformat(date_from).date(), dtime.min, timezone.utc))
        if date_to:
            s = s.where(Prediction.created_at <= datetime.combine(datetime.fromisoformat(date_to).date(), dtime.max, timezone.utc))
        return [public_prediction(p, full=False) for p in db.scalars(s)]


@router.get("/predictions/export.csv")
def export_csv(q: str | None = None):
    rows = history(q=q, limit=1000)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["prediction_id", "patient_id", "age", "sex", "prediction_date_utc", "model_version", "cohort_example",
                "status", "predicted_category", "predicted_risk_score", "predicted_median_survival_months",
                "observed_survival_days", "observed_event"])
    for r in rows:
        o = r["observed"] or {}
        w.writerow([r["id"], r["patient_id"], r["age"], r["sex"], r["created_at"], r["model_version"], r["is_demo"],
                    r["status"], r["survival_category"], r["risk_score"], r["survival_months"],
                    o.get("time_days", ""), o.get("event", "")])
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=gliomalens_predictions.csv"})


@router.get("/predictions/{pred_id}")
def get_prediction(pred_id: str):
    with SessionLocal() as db:
        return public_prediction(pred_or_404(db, pred_id))


@router.delete("/predictions/{pred_id}")
def delete_prediction(pred_id: str):
    with SessionLocal() as db:
        p = pred_or_404(db, pred_id)
        db.delete(p)
        db.commit()
    shutil.rmtree(S.run_dir(pred_id), ignore_errors=True)
    return {"deleted": pred_id}


@router.get("/predictions/{pred_id}/files/{name}")
def run_file(pred_id: str, name: str):
    return FileResponse(S.safe_file(S.run_dir(pred_id), name), headers={"Cache-Control": "max-age=86400"})


@router.get("/predictions/{pred_id}/gradcam")
def gradcam(pred_id: str, kind: str = "mri", modality: str = "flair", patch: int | None = None):
    with SessionLocal() as db:
        p = pred_or_404(db, pred_id)
        if p.status != "completed":
            raise HTTPException(409, "Prediction is not finished")
        gc = p.results.get("gradcam", {})
    base = f"/api/predictions/{pred_id}/files"
    if kind == "mri":
        if modality not in gc.get("modalities", []):
            raise HTTPException(404, f"{modality.upper()} was not uploaded")
        return {"available": gc.get("mri_available", False), "message": gc.get("mri_message"),
                "deep_risk": gc.get("deep_risk"), "raising_share": gc.get("raising_share"),
                "slices": [{"z": z, "original": f"{base}/mri_{modality}_z{z:03d}.png",
                            "heatmap": f"{base}/cam_z{z:03d}.png" if gc.get("mri_available") else None,
                            "region": f"{base}/region_z{z:03d}.png", "segmentation": f"{base}/seg_z{z:03d}.png"}
                           for z in gc.get("slices", [])],
                "region_contrib": gc.get("region_contrib"), "region_lim": gc.get("region_lim")}
    if kind == "histo":
        if patch is None or not (0 <= patch < len(gc.get("patches", []))):
            raise HTTPException(400, "Choose a valid patch index")
        out = S.run_dir(pred_id) / f"hcam_{patch:03d}.png"
        info = gc["patches"][patch]
        if not out.exists():
            reg = _require_model()
            from ..ml.gradcam import get_scorer
            img = np.load(S.run_dir(pred_id) / "patches.npz")["patches"][patch]
            cam, _ = get_scorer(reg).gradcam(img)
            save_png(jet(cam), out)
        return {"available": True, "patch": patch, "score": info["score"], "cluster": info["cluster"],
                "original": f"{base}/patch_{patch:03d}.jpg", "heatmap": f"{base}/hcam_{patch:03d}.png"}
    raise HTTPException(400, "kind must be 'mri' or 'histo'")


@router.get("/predictions/{pred_id}/report")
def report(pred_id: str):
    with SessionLocal() as db:
        p = pred_or_404(db, pred_id)
        if p.status != "completed":
            raise HTTPException(409, "Prediction is not finished")
    run_d = S.run_dir(pred_id)
    out = run_d / "report.pdf"
    if not out.exists():
        reg = get_registry()
        cv = C.analytics().get("final_cv", {}).get("C-index")
        cv_text = f"{cv['mean']:.3f} ± {cv['sd']:.3f} (5-fold × 10 repeats)" if cv else "see Research Analytics"
        build_report(p, run_d, out, cv_text)
    safe = "".join(ch for ch in p.patient_id if ch.isalnum() or ch in "-_")
    return FileResponse(out, media_type="application/pdf", filename=f"GliomaLens_report_{safe}_{p.created_at:%Y%m%d}.pdf")
