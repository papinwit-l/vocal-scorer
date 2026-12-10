"""Vocal Scorer API.

Dev:  uvicorn app.main:app --reload --port 8000   (run from backend/)
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import settings
from .api import audio, jobs, system
from .jobs.worker import worker

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    worker.start()
    yield
    worker.stop()


class SPAStaticFiles(StaticFiles):
    """Static files that fall back to index.html, so client routes like /takes/<id> survive a refresh."""

    async def get_response(self, path: str, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            # Decide on the request path as sent, not StaticFiles' normalised one:
            # /api/jobs/..%2F..%2Fx normalises to "x" and must still be a 404.
            requested = scope.get("path", "")
            is_api = requested == "/api" or requested.startswith("/api/")
            parts = requested.split("/")
            is_file = "." in parts[-1]  # missing assets stay 404
            if exc.status_code != 404 or is_api or is_file or ".." in parts:
                raise
            return await super().get_response("index.html", scope)


app = FastAPI(title="Vocal Scorer", version=system.VERSION, lifespan=lifespan)
app.include_router(system.router)
app.include_router(jobs.router)
app.include_router(audio.router)

# Serve the built React app at / (after `npm run build` in frontend/).
# In development, Vite serves the UI on :5173 and proxies /api here instead.
if settings.FRONTEND_DIST.exists():
    app.mount("/", SPAStaticFiles(directory=settings.FRONTEND_DIST, html=True), name="ui")
