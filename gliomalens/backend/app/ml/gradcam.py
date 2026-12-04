"""Grad-CAM for the two image branches.
MRI: gradients of the deep-MRI risk (SegResNet encoder -> tumour pooling -> PCA -> Cox) w.r.t. the deepest 3-D feature map.
Histology: gradients of a patch's risk push (Phikon CLS -> soft tissue-cluster assignment -> Cox weights)
           w.r.t. the tokens entering Phikon's last transformer block."""
import threading
import numpy as np
import torch
import torch.nn.functional as F
from .mri import bundle_input


def mri_gradcam(reg, vols: dict, seg: np.ndarray) -> tuple[np.ndarray, float, float]:
    """Returns (influence map 0..1 with the image's shape, deep-MRI risk, share of influence that raises risk)."""
    net, order = reg.segnet()
    h = reg.deep_mri_head()
    x = bundle_input(vols, order).to(reg.device)
    with torch.no_grad():
        deep, _ = net.encode(x)
    A = deep[0].float().cpu().requires_grad_(True)
    segb = seg > 0
    segp = np.pad(segb, [(0, (-s) % 16) for s in segb.shape])
    s8 = torch.from_numpy(segp.reshape(A.shape[1], 8, A.shape[2], 8, A.shape[3], 8).mean(axis=(1, 3, 5)) > 0.1)
    if not s8.any():
        s8 = torch.from_numpy(segp.reshape(A.shape[1], 8, A.shape[2], 8, A.shape[3], 8).mean(axis=(1, 3, 5)) > 0)
    f = A[:, s8].mean(dim=1)
    z = ((((f - h["m1"]) / h["s1"]) - h["pm"]) @ h["pc"].T - h["m2"]) / h["s2"]
    risk = (z * h["coef"]).sum()
    risk.backward()
    # Gradient x activation per location (HiResCAM). The model pools features only inside the tumour,
    # so only tumour locations can influence the risk; this map is faithful to that.
    signed = (A.grad * A).sum(0).detach()
    signed = F.interpolate(signed[None, None], size=segp.shape, mode="trilinear", align_corners=False)[0, 0].numpy()
    signed = signed[:segb.shape[0], :segb.shape[1], :segb.shape[2]]
    cam = np.abs(signed)
    cam = cam / (cam.max() + 1e-8)
    inside = float(signed[signed > 0].sum() / (np.abs(signed).sum() + 1e-12))     # share of influence raising risk
    return cam, float(risk.item()), inside


class PatchScorer:
    """Per-patch 'risk push' of the histology branch, differentiable for Grad-CAM."""
    def __init__(self, reg):
        fus = reg.fusion
        self.reg = reg
        self.cent = torch.tensor(fus.kmeans.cluster_centers_, dtype=torch.float32, device=reg.device)
        w = fus.cox.coef_[fus.hist_idx] / fus.sd[fus.hist_idx]
        self.w = torch.tensor(w, dtype=torch.float32, device=reg.device)
        self.base = float((w * fus.mean[fus.hist_idx]).sum())
        c = fus.kmeans.cluster_centers_
        files = sorted((reg.v2 / "features" / reg.emb_dir).glob("*.npz")) if reg.v2 else []
        if files:       # same temperature as notebook cell 5.5
            E = np.concatenate([np.load(f)["emb"] for f in files]).astype(np.float32)
            E /= np.linalg.norm(E, axis=1, keepdims=True)
            d2 = np.sort(((E[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
            self.tau = float(np.median(d2[:, 1] - d2[:, 0]) / 2)
        else:
            d = np.sort(((c[:, None, :] - c[None]) ** 2).sum(-1), axis=1)[:, 1]
            self.tau = float(np.median(d) / 8)

    def score(self, cls):
        e = cls / cls.norm(dim=1, keepdim=True)
        soft = torch.softmax(-((e[:, None, :] - self.cent[None]) ** 2).sum(-1) / self.tau, dim=1)
        return soft @ self.w - self.base

    def scores(self, emb: np.ndarray) -> np.ndarray:
        with torch.no_grad():
            return self.score(torch.tensor(emb, dtype=torch.float32, device=self.reg.device)).cpu().numpy()

    _lock = threading.Lock()

    def gradcam(self, patch: np.ndarray) -> tuple[np.ndarray, float]:
        with self._lock:
            return self._gradcam(patch)

    def _gradcam(self, patch: np.ndarray) -> tuple[np.ndarray, float]:
        model = self.reg.fm()[0]
        x = self.reg.fm_input(patch[None])
        out = model(pixel_values=x, output_hidden_states=True)
        tokens = out.hidden_states[-2]
        tokens.retain_grad()
        s = self.score(out.last_hidden_state[:, 0, :])
        sign = 1.0 if s.item() >= 0 else -1.0          # explain the direction the patch actually pushes
        (sign * s).sum().backward()
        g, a = tokens.grad[0, 1:, :], tokens[0, 1:, :]
        cam = torch.relu((g.mean(0, keepdim=True) * a).sum(-1))
        n = int(round(cam.shape[0] ** 0.5))
        cam = F.interpolate(cam.view(1, 1, n, n), size=(224, 224), mode="bilinear", align_corners=False)[0, 0]
        cam = (cam / (cam.max() + 1e-8)).detach().cpu().numpy()
        model.zero_grad()
        return cam, float(s.item())


_scorer = {}


def get_scorer(reg) -> PatchScorer:
    key = reg.fusion.version
    if key not in _scorer:
        _scorer.clear()
        _scorer[key] = PatchScorer(reg)
    return _scorer[key]
