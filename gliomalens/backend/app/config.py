from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    GLIOMA_V2_DIR: str = ""
    STORAGE_DIR: str = "./storage"
    DATABASE_URL: str = "sqlite:///./storage/gliomalens.db"
    CORS_ORIGINS: str = "http://localhost:5173"
    MAX_MRI_MB: int = 600
    MAX_SVS_MB: int = 6000
    FM_REPO: str = ""
    MODEL_FILE: str = ""        # e.g. final_fusion_model_stainnorm.joblib; default final_fusion_model.joblib
    DEVICE: str = "auto"
    APP_NAME: str = "GliomaLens"

    @property
    def v2_dir(self) -> Path | None:
        p = Path(self.GLIOMA_V2_DIR).expanduser() if self.GLIOMA_V2_DIR else None
        return p if p and p.exists() else None

    @property
    def storage(self) -> Path:
        p = Path(self.STORAGE_DIR).expanduser().resolve()
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
