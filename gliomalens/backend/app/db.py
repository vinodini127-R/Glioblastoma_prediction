import uuid
from datetime import datetime, timezone
from sqlalchemy import create_engine, String, Integer, Float, DateTime, Boolean, JSON, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker
from .config import get_settings

settings = get_settings()
settings.storage  # make sure the storage folder exists before SQLite creates its file
_connect = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(settings.DATABASE_URL, connect_args=_connect, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def now():
    return datetime.now(timezone.utc)


def new_id():
    return uuid.uuid4().hex


class Base(DeclarativeBase):
    pass


class Draft(Base):
    """A set of uploaded files for one prediction (before and after it is run)."""
    __tablename__ = "drafts"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    files: Mapped[dict] = mapped_column(JSON, default=dict)          # kind -> file record
    histo_status: Mapped[str] = mapped_column(String(16), default="none")   # none|running|done|failed
    histo_progress: Mapped[dict] = mapped_column(JSON, default=dict)
    histo_info: Mapped[dict] = mapped_column(JSON, default=dict)


class Prediction(Base):
    __tablename__ = "predictions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    draft_id: Mapped[str] = mapped_column(String(32), index=True)
    patient_id: Mapped[str] = mapped_column(String(64), index=True)
    age: Mapped[float] = mapped_column(Float)
    sex: Mapped[str] = mapped_column(String(8))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    model_version: Mapped[str] = mapped_column(String(64))
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(16), default="queued")   # queued|running|completed|failed
    stages: Mapped[list] = mapped_column(JSON, default=list)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    # headline outputs (also inside `results`), kept as columns for the history table
    survival_category: Mapped[str | None] = mapped_column(String(8), nullable=True)
    risk_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    survival_months: Mapped[float | None] = mapped_column(Float, nullable=True)
    results: Mapped[dict] = mapped_column(JSON, default=dict)
    inputs: Mapped[dict] = mapped_column(JSON, default=dict)
    observed: Mapped[dict] = mapped_column(JSON, default=dict)        # actual survival, cohort examples only


def init_db():
    Base.metadata.create_all(engine)
