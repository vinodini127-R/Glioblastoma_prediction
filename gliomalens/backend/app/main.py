from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .config import get_settings
from .db import init_db
from .api import predictions, analytics
from .ml.model import get_registry

settings = get_settings()
app = FastAPI(title="GliomaLens API", version="1.0.0",
              description="AI-based glioblastoma survival prediction from MRI and histopathology (research use only).")
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=False,
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(predictions.router)
app.include_router(analytics.router)


@app.on_event("startup")
def startup():
    init_db()
    reg = get_registry()
    print(f"[GliomaLens] model loaded: {reg.fusion is not None} {reg.fusion.version if reg.fusion else reg.load_error}")
