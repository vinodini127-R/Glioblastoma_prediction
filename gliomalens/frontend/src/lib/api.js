import axios from "axios";

const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export const api = axios.create({ baseURL: BASE, timeout: 0 });

/** Absolute URL for files served by the API (images, PDFs). */
export const apiUrl = (path) => (path ? `${BASE}${path}` : null);

export function errorMessage(err) {
  if (err?.response?.data?.detail) {
    const d = err.response.data.detail;
    return Array.isArray(d) ? d.map((x) => x.msg).join("; ") : String(d);
  }
  if (err?.code === "ERR_NETWORK") return "Cannot reach the GliomaLens server. Is the backend running?";
  return err?.message || "Something went wrong";
}

export const Api = {
  health: () => api.get("/api/health").then((r) => r.data),
  upload: (file, kind, draftId, onProgress) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", kind);
    if (draftId) fd.append("draft_id", draftId);
    return api.post("/api/predictions/upload", fd, {
      onUploadProgress: (e) => onProgress?.(e.total ? e.loaded / e.total : 0),
    }).then((r) => r.data);
  },
  removeUpload: (draftId, kind) => api.delete(`/api/predictions/upload/${draftId}/${kind}`).then((r) => r.data),
  draft: (draftId) => api.get(`/api/drafts/${draftId}`).then((r) => r.data),
  preprocess: (draftId) => api.post("/api/predictions/preprocess", { draft_id: draftId }).then((r) => r.data),
  run: (body) => api.post("/api/predictions/run", body).then((r) => r.data),
  cohortPatients: () => api.get("/api/cohort/patients").then((r) => r.data),
  cohortExample: (patientId) => api.post("/api/predictions/cohort-example", { patient_id: patientId }).then((r) => r.data),
  prediction: (id) => api.get(`/api/predictions/${id}`).then((r) => r.data),
  history: (params) => api.get("/api/predictions/history", { params }).then((r) => r.data),
  gradcamMri: (id, modality) => api.get(`/api/predictions/${id}/gradcam`, { params: { kind: "mri", modality } }).then((r) => r.data),
  gradcamHisto: (id, patch) => api.get(`/api/predictions/${id}/gradcam`, { params: { kind: "histo", patch } }).then((r) => r.data),
  analytics: () => api.get("/api/analytics/model-performance").then((r) => r.data),
  deletePrediction: (id) => api.delete(`/api/predictions/${id}`).then((r) => r.data),
};

export const reportUrl = (id) => apiUrl(`/api/predictions/${id}/report`);
export const exportCsvUrl = (q) => apiUrl(`/api/predictions/export.csv${q ? `?q=${encodeURIComponent(q)}` : ""}`);
export const mriPreviewUrl = (draftId, kind, z) => apiUrl(`/api/drafts/${draftId}/mri/${kind}/preview${z != null ? `?z=${z}` : ""}`);
