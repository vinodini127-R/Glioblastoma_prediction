"""Read-only access to the research cohort in v2/ (for cohort examples and the analytics page)."""
from functools import lru_cache
import numpy as np
import pandas as pd
from ..ml.model import get_registry


def _v2():
    return get_registry().v2


@lru_cache
def cohort_table() -> pd.DataFrame:
    v2 = _v2()
    if v2 is None or not (v2 / "features" / "targets.csv").exists():
        return pd.DataFrame()
    t = pd.read_csv(v2 / "features" / "targets.csv", index_col=0)
    c = pd.read_csv(v2 / "features" / "clinical.csv", index_col=0)
    emb = {f.name.split("_")[0] for f in (v2 / "features" / "fm_patch_embeddings").glob("*.npz")}
    df = t.join(c, how="inner")
    return df.loc[sorted(set(df.index) & emb)]


def cohort_ids() -> list[str]:
    return cohort_table().index.tolist()


def cohort_paths(pid: str) -> dict:
    v2 = _v2()
    co = pd.read_csv(v2 / "cohort_complete.csv").set_index("patient_id")
    row = co.loc[pid]
    return {k: row.get(f"{k}_path") for k in ("flair", "t1", "t1gd", "t2", "seg")} | {"svs": row.get("svs_path")}


def cohort_features(pid: str) -> dict:
    v2 = _v2()
    f = v2 / "features"
    rad = pd.read_csv(f / "mri_radiomics.csv", index_col=0).loc[pid].to_dict()
    loc = pd.read_csv(f / "mri_location_ratios.csv", index_col=0).loc[pid].to_dict()
    clin = pd.read_csv(f / "clinical.csv", index_col=0).loc[pid].to_dict()
    emb = np.load(f / get_registry().emb_dir / f"{pid}_phikon.npz")["emb"].astype(np.float32)
    d = np.load(v2 / "preprocessed" / "histo_patches" / f"{pid}.npz")
    return {"rad": rad, "loc": loc, "clin": clin, "emb": emb, "patches": d["patches"], "coords": d["coords"]}


def kaplan_meier(time, event):
    order = np.argsort(time)
    t, e = np.asarray(time)[order], np.asarray(event)[order].astype(bool)
    s, out, n = 1.0, [{"months": 0.0, "survival": 1.0}], len(t)
    for ut in np.unique(t[e]):
        at_risk = (t >= ut).sum()
        d = ((t == ut) & e).sum()
        s *= 1 - d / at_risk
        out.append({"months": float(ut / 30.44), "survival": float(s)})
    out.append({"months": float(t.max() / 30.44), "survival": float(s)})
    return out


@lru_cache
def analytics() -> dict:
    v2 = _v2()
    out = {"available": v2 is not None}
    if v2 is None:
        return out
    r, fm, ex = v2 / "results", v2 / "final_model", v2 / "explain"

    def csv(p, **kw):
        return pd.read_csv(p, **kw) if p.exists() else None

    cvsum = csv(r / "cv_metrics_summary.csv", header=[0, 1], index_col=[0, 1])
    if cvsum is not None:
        rows = []
        for (arm, model), row in cvsum.iterrows():
            rows.append({"arm": arm, "model": model,
                         "c_index": float(row[("C-index", "mean")]), "c_index_sd": float(row[("C-index", "std")]),
                         "cat_auc": float(row[("Cat AUC", "mean")]) if ("Cat AUC", "mean") in row else None,
                         "time_mae_days": float(row[("Time MAE (days)", "mean")]) if ("Time MAE (days)", "mean") in row else None})
        out["arms"] = rows
    perm = csv(r / "permutation_test.csv")
    if perm is not None:
        out["permutation"] = [{"arm": a, "observed_c": float(o), "null_mean": float(n), "null_95": float(q), "p": float(p)}
                              for a, o, n, q, p in perm[["arm", "observed C", "null mean", "null 95th pct", "p"]].values]
    fcv = csv(fm / "final_model_cv.csv")
    if fcv is not None:
        out["final_cv"] = {k: {"mean": float(fcv[k].mean()), "sd": float(fcv[k].std())}
                           for k in fcv.columns if k != "repeat"}
    imp = csv(ex / "feature_importance.csv")
    if imp is not None:
        out["feature_importance"] = imp.head(15).to_dict(orient="records")
    clu = csv(ex / "histology_cluster_effects.csv")
    if clu is not None:
        out["clusters"] = clu.to_dict(orient="records")
    t = cohort_table()
    if len(t):
        out["cohort"] = {"n": int(len(t)), "deaths": int(t["event"].sum()),
                         "median_days": float(np.median(t["time_days"])),
                         "age_mean": float(t["age"].mean()), "age_min": float(t["age"].min()), "age_max": float(t["age"].max()),
                         "male": int((t["sex_male"] == 1).sum()), "female": int((t["sex_male"] == 0).sum()),
                         "km": kaplan_meier(t["time_days"].values, t["event"].values)}
        pred = csv(fm / "final_model_training_predictions.csv", index_col=0)
        if pred is not None:
            pred = pred.loc[pred.index.intersection(t.index)]
            out["risk_groups_km"] = {g: kaplan_meier(d["time_days"].values, d["event"].values)
                                     for g, d in pred.groupby("risk_group")}
    return out
