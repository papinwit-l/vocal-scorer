"""Paths and settings shared by the backend."""
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent

DATA_DIR = REPO_DIR / "data"
JOBS_DIR = DATA_DIR / "jobs"
MODELS_DIR = BACKEND_DIR / "models"
FRONTEND_DIST = REPO_DIR / "frontend" / "dist"

SEPARATION_MODEL = "UVR-MDX-NET-Voc_FT.onnx"

for d in (DATA_DIR, JOBS_DIR, MODELS_DIR):
    d.mkdir(parents=True, exist_ok=True)
