from fastapi import APIRouter
from ..ml.model import get_registry
from ..services.cohort import analytics

router = APIRouter(prefix="/api", tags=["analytics"])


@router.get("/health")
def health():
    reg = get_registry()
    a = analytics() if reg.v2 else {}
    cv = a.get("final_cv", {}).get("C-index")
    return {"status": "ok", "model_loaded": reg.fusion is not None, "model_error": reg.load_error,
            "model_version": reg.fusion.version if reg.fusion else None, "device": str(reg.device),
            "cohort_available": bool(a.get("cohort")), "cv_c_index": cv,
            "n_train": int(reg.fusion.b.get("n_train", 0)) if reg.fusion else None,
            "cutoff_months": reg.fusion.cutoff / 30.44 if reg.fusion else None}


@router.get("/analytics/model-performance")
def model_performance():
    return analytics()
