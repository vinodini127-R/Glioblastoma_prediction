# GliomaLens

GliomaLens is a web app for **AI-based glioblastoma survival prediction from MRI and histopathology**. It serves the Stage 5 fusion model from your notebooks:

- Radiomics, tumour location/volume, Phikon histology clusters, age and sex
- A Cox model with ridge penalty

It returns three results:

- a survival risk score
- a short/long survival category
- an estimated median survival time

It also shows MRI and histology Grad-CAM explanations, a PDF report, patient history and a research-analytics dashboard.

> **Research use only.** GliomaLens is not a medical device and is not clinically validated. It must not be used for diagnosis or treatment decisions.

---

## 1. Folder structure

```
gliomalens/
├── README.md
├── backend/                      FastAPI + SQLAlchemy + PyTorch
│   ├── requirements.txt
│   ├── .env.example              copy to .env and edit
│   └── app/
│       ├── main.py               app, CORS, routers, DB init
│       ├── config.py             settings read from .env
│       ├── db.py                 database tables (drafts, predictions)
│       ├── api/
│       │   ├── predictions.py    upload, preprocess, run, results, Grad-CAM, report, history, CSV
│       │   └── analytics.py      /api/health, /api/analytics/model-performance
│       ├── ml/
│       │   ├── model.py          loads the saved fusion model, Phikon, SegResNet
│       │   ├── mri.py            NIfTI checks, tumour masks, location + radiomics features
│       │   ├── histology.py      OpenSlide, tissue detection, patch extraction, Macenko
│       │   └── gradcam.py        MRI HiResCAM (SegResNet) and Phikon ViT Grad-CAM
│       └── services/
│           ├── pipeline.py       the 11-stage prediction pipeline (real progress)
│           ├── report.py         PDF report (ReportLab)
│           ├── cohort.py         training-cohort data, Kaplan–Meier, analytics
│           ├── images.py         PNG/colour-map helpers
│           └── storage.py        safe file paths for uploads and results
└── frontend/                     React 18 + Vite + Tailwind + shadcn/ui (Radix)
    ├── package.json
    ├── .env.example
    ├── vite.config.js            dev proxy /api -> http://localhost:8000
    ├── tailwind.config.js        GliomaLens colour palette
    └── src/
        ├── App.jsx               routes
        ├── lib/api.js            Axios API client
        ├── components/ui/        shadcn-style components
        ├── components/           layout, upload dropzone, previews, legend, zoom
        ├── components/results/   result cards, survival curve, contributions, Grad-CAM viewers
        └── pages/                Home, NewPrediction, Results, History, Analytics, About
```

## 2. What the backend needs from your notebooks

`GLIOMA_V2_DIR` must point to the `v2` folder your notebooks wrote. The app reads these files:

| File | Written by | Used for |
|---|---|---|
| `final_model/final_fusion_model.joblib` | cell 5.1 | the prediction model (required) |
| `final_model/final_fusion_model_stainnorm.joblib` | cell 5.9 | optional stain-normalised model |
| `final_model/final_model_cv.csv`, `final_model_training_predictions.csv` | cell 5.1 | analytics and risk-group curves |
| `features/*.csv` (targets, clinical, mri_radiomics, mri_location_ratios, mri_segresnet_tumor) | Stage 3–4 | cohort examples, deep MRI head for Grad-CAM |
| `features/fm_patch_embeddings/` (and `_stainnorm/`) | Stage 3 / cell 5.9 | histology patch scoring |
| `preprocessed/macenko_reference.json` | Stage 2 | stain normalisation |
| `pretrained_models/brats_mri_segmentation/` | Stage 3 | SegResNet (auto-segmentation, MRI Grad-CAM) |
| `results/*.csv`, `explain/*.csv` | Stages 4–5 | Research Analytics page |

If a file is missing, the related feature is switched off and the app says so. The app never invents a value to replace it.

## 3. Install

### Backend

Use the **same Anaconda environment as your notebooks**. The saved model then loads with exactly the scikit-learn and scikit-survival versions it was trained with.

```bash
cd gliomalens/backend
conda activate base                 # or whichever env runs your notebooks
pip install -r requirements.txt
# PyRadiomics on Python 3.12 (if the line above fails for pyradiomics):
pip install "git+https://github.com/AIM-Harvard/pyradiomics.git"

cp .env.example .env                # then edit GLIOMA_V2_DIR if your path differs
```

The first histology prediction downloads Phikon (`owkin/phikon`, about 350 MB) from Hugging Face. If you already have it cached from the notebooks, nothing is downloaded.

### Frontend

You need Node.js 18 or newer.

```bash
cd gliomalens/frontend
npm install
```

## 4. Run

Open two terminals.

```bash
# Terminal 1: API on http://localhost:8000 (docs at /docs)
cd gliomalens/backend
uvicorn app.main:app --host 0.0.0.0 --port 8000

# Terminal 2: website on http://localhost:5173
cd gliomalens/frontend
npm run dev
```

Open **http://localhost:5173**. The banner at the top shows whether the model loaded. You can also check `http://localhost:8000/api/health`.

### Production build (optional)

```bash
cd frontend && npm run build        # static site in frontend/dist
```

Serve `dist/` with any web server. Then either set `VITE_API_URL` to the API address before building, or proxy `/api` to the backend. Add the site's address to `CORS_ORIGINS` in the backend `.env`.

## 5. Database

SQLite works with no setup and is the default (`storage/gliomalens.db`). To use **PostgreSQL**:

```bash
sudo -u postgres psql -c "CREATE USER gliomalens WITH PASSWORD 'secret';"
sudo -u postgres psql -c "CREATE DATABASE gliomalens OWNER gliomalens;"
```

Then set this in `backend/.env`:

```
DATABASE_URL=postgresql+psycopg://gliomalens:secret@localhost:5432/gliomalens
```

The tables are created automatically on startup.

### Schema

**drafts**: one set of uploaded files, before and after a prediction.

| Column | Type | Meaning |
|---|---|---|
| id | varchar(32) PK | draft id |
| created_at | timestamptz | |
| files | JSON | kind → {name, size, validation info} (flair, t1, t1gd, t2, mask, svs) |
| histo_status | varchar(16) | none / running / done / failed |
| histo_progress | JSON | live progress of tissue detection and patch extraction |
| histo_info | JSON | slide size, resolution, tissue fraction, patch count |

**predictions**: one row per run. Predicted values are never overwritten.

| Column | Type | Meaning |
|---|---|---|
| id | varchar(32) PK | prediction id |
| draft_id | varchar(32), indexed | the uploaded files used |
| patient_id | varchar(64), indexed | user-entered study ID (no names or other identifiers) |
| age, sex | float, varchar(8) | model inputs |
| created_at | timestamptz, indexed | |
| model_version | varchar(64) | e.g. `fusion-cox-1.0+6b122bd0` (hash of the model file) |
| is_demo | boolean | true for cohort examples (in-sample, labelled in the UI) |
| status | varchar(16) | queued / running / completed / failed |
| stages | JSON | the 11 pipeline stages with status and timing |
| error | text | error message if failed |
| survival_category, risk_score, survival_months | varchar / float / float | headline results |
| results | JSON | full output: probabilities, curve, contributions, Grad-CAM summary, explanation text |
| inputs | JSON | which modalities were present or imputed |
| observed | JSON | real follow-up (cohort examples only) |

Uploaded files, previews, heatmaps and reports are stored under `STORAGE_DIR/<draft or prediction id>/`. They are never exposed by file path. The API serves only whitelisted file names.

## 6. API

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/predictions/upload` | upload one file (`kind` = flair, t1, t1gd, t2, mask, svs), validated immediately |
| DELETE | `/api/predictions/upload/{draft_id}/{kind}` | remove an uploaded file |
| POST | `/api/predictions/preprocess` | tissue detection and patch extraction for the slide |
| POST | `/api/predictions/run` | start the prediction (returns id, poll `/{id}` for progress) |
| GET | `/api/predictions/{id}` | status, stage progress and results |
| GET | `/api/predictions/{id}/gradcam` | `?kind=mri&modality=flair` or `?kind=histo&patch=12` |
| GET | `/api/predictions/{id}/report` | PDF report |
| GET | `/api/predictions/history` | `?q=&date_from=&date_to=` |
| GET | `/api/predictions/export.csv` | history as CSV |
| DELETE | `/api/predictions/{id}` | delete a run |
| POST | `/api/predictions/cohort-example` | run a training-cohort patient (labelled demo) |
| GET | `/api/analytics/model-performance` | cross-validation, baselines, permutation test, importance |
| GET | `/api/health` | model and device status |

Interactive documentation is at `http://localhost:8000/docs`.

## 7. Inputs

- **MRI:** any of FLAIR, T1, T1Gd and T2 as `.nii` or `.nii.gz`, in BraTS space (240×240×155, 1 mm, co-registered). No single sequence is mandatory. The model measures the tumour, so you also need **either** a tumour mask (BraTS labels 1/2/4) **or** all four sequences, in which case SegResNet segments the tumour automatically. Sequences you leave out are filled with typical cohort values, and the result page warns about it.
- **Histology:** one H&E whole-slide image in Aperio `.svs` format (as in TCGA), read with OpenSlide. Up to 100 tissue patches are extracted at 20× (0.5 µm/px), exactly as in the notebooks.
- **Clinical:** age and sex, plus a study ID. Do not enter names or hospital numbers.

## 8. Choosing the model file

The app serves `final_model/final_fusion_model.joblib` by default. If notebook **cell 5.9** shows that the stain-normalised model does better (lower Cramér's V and a within-site C-index at least as good), add this line to `backend/.env`:

```
MODEL_FILE=final_fusion_model_stainnorm.joblib
```

Then restart the backend. The app stain-normalises new slides automatically when that model is used.

## 9. Honest-reporting rules built into the app

- Every number on the Analytics page comes from your notebook result files. Nothing is simulated.
- Cohort examples are training patients. They are labelled "Cohort example (in-sample)" everywhere, including history, CSV and PDF.
- Grad-CAM maps are computed from the real networks for each case. When they can't be computed (for example, MRI Grad-CAM without all four sequences), the app says so and shows the radiomics region map instead.
- The cross-validated performance shown in the app (C-index about 0.59 on the real data) is modest. The model is a research prototype.

## 10. Troubleshooting

- **"Model not loaded" banner:** check `GLIOMA_V2_DIR` in `backend/.env` and that `final_model/final_fusion_model.joblib` exists. The exact reason is in `/api/health`.
- **numpy or scipy import errors:** keep `numpy<2` in the Anaconda environment (`pip install "numpy<2"`).
- **OpenSlide errors:** `pip install openslide-bin` provides the native library. On Linux you can also use `sudo apt install openslide-tools` / `sudo dnf install openslide`.
- **GPU:** set `DEVICE=cuda` (default `auto`). On CPU, a full prediction with a slide takes a few minutes.
- **Large slides fail to upload:** raise `MAX_SVS_MB` in `.env`.
