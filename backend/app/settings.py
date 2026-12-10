"""Paths and configuration shared by the backend."""
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent

DATA_DIR = REPO_DIR / "data"
JOBS_DIR = DATA_DIR / "jobs"
BACKINGS_DIR = DATA_DIR / "backings"
MODELS_DIR = BACKEND_DIR / "models"
FRONTEND_DIST = REPO_DIR / "frontend" / "dist"
CONFIG_PATH = BACKEND_DIR / "config.yaml"

for d in (DATA_DIR, JOBS_DIR, BACKINGS_DIR, MODELS_DIR):
    d.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=1)
def config() -> dict[str, Any]:
    """Load config.yaml once per process."""
    with CONFIG_PATH.open(encoding="utf-8") as f:
        return yaml.safe_load(f)


def model_ready(name: str) -> bool:
    return (MODELS_DIR / name).exists()
