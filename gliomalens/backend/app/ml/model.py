"""Loads the trained models saved by the notebooks and runs inference.

- Fusion survival model: v2/final_model/final_fusion_model.joblib (notebook cell 5.1)
- Phikon pathology foundation model (Hugging Face, same as cell 3.5)
- SegResNet BraTS bundle (v2/pretrained_models, same as cell 3.3) for auto-segmentation and MRI Grad-CAM
- Deep MRI risk head for Grad-CAM, rebuilt exactly as in cell 5.6 from v2/features/mri_segresnet_tumor.csv
"""
import hashlib
import threading
from pathlib import Path
import numpy as np
import pandas as pd
import joblib
import torch

from ..config import get_settings
from .mri import MRI_KINDS

N_CLUSTERS = 8


def _device():
    s = get_settings().DEVICE
    if s == "auto":
        return torch.device("cuda" if torch.cuda.is_available() else "cpu")
    return torch.device(s)


class FusionModel:
    """Wraps the saved bundle: raw features -> 38 standardised inputs -> Cox -> the three outputs."""
    def __init__(self, bundle: dict, path: Path):
        self.b = bundle
        f = bundle["featurizer"]
        self.rad_cols, self.loc_cols, self.clin_cols = f["rad_cols"], f["loc_cols"], f["clin_cols"]
        self.rad_med, self.loc_med, self.clin_med = f["rad_med"], f["loc_med"], f["clin_med"]
        self.kmeans, self.mean, self.sd = f["kmeans"], np.asarray(f["mean"]), np.asarray(f["sd"])
        self.cox = bundle["cox"]
        self.names, self.modality = bundle["feature_names"], bundle["feature_modality"]
        self.cutoff = float(bundle["cutoff_days"])
        self.risk_ref = np.asarray(bundle["risk_reference"])
        self.threshold = float(bundle["risk_threshold"])
        digest = hashlib.sha1(path.read_bytes()).hexdigest()[:8]
        self.version = f"fusion-cox-1.0+{digest}"
        self.hist_idx = [self.names.index(f"tissue_cluster_{k}") for k in range(N_CLUSTERS)]

    def histogram(self, emb):
        e = emb / np.linalg.norm(emb, axis=1, keepdims=True)
        return np.bincount(self.kmeans.predict(e), minlength=N_CLUSTERS) / len(e)

    def features(self, rad: dict, loc: dict, clin: dict, emb: np.ndarray):
        """Returns (raw vector, standardised vector, list of imputed feature names)."""
        imputed = [c for c in self.rad_cols if not np.isfinite(rad.get(c, np.nan))]
        r = pd.Series(rad, dtype=float).reindex(self.rad_cols).fillna(self.rad_med[self.rad_cols]).values
        l = pd.Series(loc, dtype=float).reindex(self.loc_cols).fillna(self.loc_med).values
        c = pd.Series(clin, dtype=float).reindex(self.clin_cols).fillna(self.clin_med).values
        raw = np.concatenate([r, l, self.histogram(emb), c]).astype(float)
        return raw, (raw - self.mean) / self.sd, imputed

    def predict(self, x_std: np.ndarray) -> dict:
        X = x_std[None]
        risk = float(self.cox.predict(X)[0])
        fn = self.cox.predict_survival_function(X)[0]
        p_long = float(fn(np.clip(self.cutoff, fn.x[0], fn.x[-1])))
        below = np.where(fn.y <= 0.5)[0]
        capped = not len(below)
        med = float(fn.x[below[0]]) if len(below) else float(fn.x[-1])
        contrib = x_std * self.cox.coef_
        shares = pd.Series(np.abs(contrib), index=self.modality).groupby(level=0).sum()
        shares = (shares / shares.sum()).to_dict() if shares.sum() > 0 else {}
        return {
            "risk_score": risk,
            "risk_percentile": float(100 * np.searchsorted(self.risk_ref, risk, side="right") / len(self.risk_ref)),
            "risk_group": "high" if risk > self.threshold else "low",
            "risk_threshold": self.threshold,
            "risk_range": [float(self.risk_ref.min()), float(self.risk_ref.max())],
            "p_long": p_long,
            "survival_category": "long" if p_long >= 0.5 else "short",
            "cutoff_days": self.cutoff, "cutoff_months": self.cutoff / 30.44,
            "median_days": med, "median_months": med / 30.44, "median_capped": capped,
            "curve": [{"months": float(t / 30.44), "survival": float(s)} for t, s in zip(fn.x, fn.y)],
            "contributions": [{"feature": n, "modality": m, "value": float(v)}
                              for n, m, v in sorted(zip(self.names, self.modality, contrib), key=lambda t: -abs(t[2]))],
            "modality_shares": shares,
        }


class Registry:
    """Lazy, thread-safe holder for all models."""
    def __init__(self):
        self.lock = threading.Lock()
        self.settings = get_settings()
        self.device = _device()
        self.fusion: FusionModel | None = None
        self.load_error = None
        self._fm = None
        self._segnet = None
        self._deep = None
        self.v2 = self.settings.v2_dir
        self.reload()

    # ---------------------------------------------------------------- fusion model
    def reload(self):
        self.fusion, self.load_error = None, None
        if self.v2 is None:
            self.load_error = "GLIOMA_V2_DIR is not set or does not exist (see backend/.env)."
            return
        p = self.v2 / "final_model" / (self.settings.MODEL_FILE or "final_fusion_model.joblib")
        if not p.exists():
            self.load_error = f"Trained model not found: run notebook Stage 5 to create final_model/{p.name}."
            return
        try:
            self.fusion = FusionModel(joblib.load(p), p)
        except Exception as e:
            self.load_error = f"Could not load the trained model ({type(e).__name__}: {e}). " \
                              "Run the backend in the same Python environment as the notebooks."

    @property
    def emb_dir(self):
        """Cohort patch embeddings that match the loaded model (stain-normalised or original)."""
        if self.fusion and self.fusion.b.get("stain_norm") and (self.v2 / "features" / "fm_patch_embeddings_stainnorm").exists():
            return "fm_patch_embeddings_stainnorm"
        return "fm_patch_embeddings"

    @property
    def fm_repo(self):
        return self.settings.FM_REPO or (self.fusion.b.get("fm_repo") if self.fusion else "owkin/phikon")

    # ---------------------------------------------------------------- Phikon
    def fm(self):
        with self.lock:
            if self._fm is None:
                from transformers import AutoImageProcessor, AutoModel
                proc = AutoImageProcessor.from_pretrained(self.fm_repo)
                model = AutoModel.from_pretrained(self.fm_repo).to(self.device).eval()
                mean = torch.tensor(proc.image_mean).view(1, 3, 1, 1)
                std = torch.tensor(proc.image_std).view(1, 3, 1, 1)
                self._fm = (model, mean, std)
            return self._fm

    def fm_input(self, P: np.ndarray):
        _, mean, std = self.fm()
        sn = self.fusion.b.get("stain_norm") if self.fusion else None
        if sn:                                  # model trained on stain-normalised patches
            from .histology import macenko_normalize
            P = np.stack([macenko_normalize(x, sn["HE"], sn["max_conc"]) for x in P])
        x = torch.from_numpy(np.ascontiguousarray(P[:, 16:240, 16:240, :])).permute(0, 3, 1, 2).float() / 255.0
        return ((x - mean) / std).to(self.device)

    def embed(self, P: np.ndarray, progress=None, batch=16) -> np.ndarray:
        model = self.fm()[0]
        out = []
        for i in range(0, len(P), batch):
            with torch.no_grad():
                out.append(model(pixel_values=self.fm_input(P[i:i + batch])).last_hidden_state[:, 0, :].float().cpu().numpy())
            if progress:
                progress(min(1.0, (i + batch) / len(P)), f"Phikon embeddings {min(i + batch, len(P))}/{len(P)} patches")
        return np.concatenate(out)

    # ---------------------------------------------------------------- SegResNet
    def segnet(self):
        with self.lock:
            if self._segnet is None:
                from monai.networks.nets import SegResNet
                ck = self.v2 / "pretrained_models" / "brats_mri_segmentation" / "models" / "model.pt"
                if not ck.exists():
                    raise FileNotFoundError("SegResNet weights not found in v2/pretrained_models (notebook cell 3.3).")
                net = SegResNet(blocks_down=[1, 2, 2, 4], blocks_up=[1, 1, 1], init_filters=16,
                                in_channels=4, out_channels=3, dropout_prob=0.2)
                state = torch.load(ck, map_location="cpu")
                if isinstance(state, dict) and "model" in state and not any(k.startswith("convInit") for k in state):
                    state = state["model"]
                net.load_state_dict(state)
                order = ["t1gd", "t1", "t2", "flair"]
                chk = self.v2 / "features" / "segresnet_channel_order_check.csv"
                if chk.exists():
                    m = pd.read_csv(chk).groupby("order")["dice_WT"].mean()
                    if m.max() - m.get("bundle (T1c,T1,T2,FLAIR)", 0) > 0.10:
                        order = MRI_KINDS
                self._segnet = (net.to(self.device).eval(), order)
            return self._segnet

    def deep_mri_head(self):
        """SegResNet tumour features -> scale -> PCA(10) -> scale -> Cox (alpha 10); identical to notebook cell 5.6."""
        with self.lock:
            if self._deep is None:
                from sklearn.decomposition import PCA
                from sksurv.linear_model import CoxPHSurvivalAnalysis
                from sksurv.util import Surv
                f = pd.read_csv(self.v2 / "features" / "mri_segresnet_tumor.csv", index_col=0)
                t = pd.read_csv(self.v2 / "features" / "targets.csv", index_col=0)
                emb = {q.name.split("_")[0] for q in (self.v2 / "features" / self.emb_dir).glob("*.npz")}
                ids = sorted(set(f.index) & set(t.index) & (emb or set(f.index)))     # same 56 patients as Stage 5
                X, tt = f.loc[ids].values, t.loc[ids]
                m1, s1 = X.mean(0), X.std(0) + 1e-8
                pca = PCA(n_components=10, random_state=42).fit((X - m1) / s1)
                Z = pca.transform((X - m1) / s1)
                m2, s2 = Z.mean(0), Z.std(0) + 1e-8
                y = Surv.from_arrays(event=tt["event"].values.astype(bool), time=tt["time_days"].values.astype(float))
                cox = CoxPHSurvivalAnalysis(alpha=10.0, n_iter=200).fit((Z - m2) / s2, y)
                T = lambda a: torch.tensor(a, dtype=torch.float32)
                self._deep = {"m1": T(m1), "s1": T(s1), "pc": T(pca.components_), "pm": T(pca.mean_),
                              "m2": T(m2), "s2": T(s2), "coef": T(cox.coef_)}
            return self._deep


_registry: Registry | None = None


def get_registry() -> Registry:
    global _registry
    if _registry is None:
        _registry = Registry()
    return _registry
