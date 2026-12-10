"""Vocal Scorer API.

Dev:  uvicorn app.main:app --reload --port 8000   (run from backend/)
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from . import settings
from .api import audio, jobs, system
from .jobs.worker import worker

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    worker.start()
    yield
    worker.stop()


app = FastAPI(title="Vocal Scorer", version=system.VERSION, lifespan=lifespan)
app.include_router(system.router)
app.include_router(jobs.router)
app.include_router(audio.router)

# Serve the built React app at / (after `npm run build` in frontend/).
# In development, Vite serves the UI on :5173 and proxies /api here instead.
if settings.FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=settings.FRONTEND_DIST, html=True), name="ui")
