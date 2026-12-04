"""File locations. Nothing here is ever sent to the browser: the API serves files by id and a whitelisted name."""
import re
import shutil
from pathlib import Path
from fastapi import HTTPException
from ..config import get_settings

SAFE_NAME = re.compile(r"^[A-Za-z0-9_.-]{1,80}$")
EXT = {"flair": ".nii.gz", "t1": ".nii.gz", "t1gd": ".nii.gz", "t2": ".nii.gz", "mask": ".nii.gz", "svs": ".svs"}


def case_dir(draft_id: str) -> Path:
    d = get_settings().storage / "cases" / draft_id
    d.mkdir(parents=True, exist_ok=True)
    return d


def upload_path(draft_id: str, kind: str, original_name: str = "") -> Path:
    ext = EXT[kind]
    if kind != "svs" and original_name.lower().endswith(".nii") and not original_name.lower().endswith(".nii.gz"):
        ext = ".nii"
    d = case_dir(draft_id) / "uploads"
    d.mkdir(exist_ok=True)
    return d / f"{kind}{ext}"


def histo_dir(draft_id: str) -> Path:
    d = case_dir(draft_id) / "histo"
    d.mkdir(exist_ok=True)
    return d


def run_dir(pred_id: str) -> Path:
    d = get_settings().storage / "runs" / pred_id
    d.mkdir(parents=True, exist_ok=True)
    return d


def safe_file(base: Path, name: str) -> Path:
    if not SAFE_NAME.match(name):
        raise HTTPException(400, "Invalid file name")
    p = (base / name).resolve()
    if base.resolve() not in p.parents or not p.exists():
        raise HTTPException(404, "File not found")
    return p


def remove_upload(draft_id: str, kind: str):
    for p in (case_dir(draft_id) / "uploads").glob(f"{kind}.*"):
        p.unlink(missing_ok=True)
    if kind == "svs":
        shutil.rmtree(case_dir(draft_id) / "histo", ignore_errors=True)
