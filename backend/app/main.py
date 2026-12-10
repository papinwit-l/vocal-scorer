"""Vocal Scorer API.

Dev:  uvicorn app.main:app --reload --port 8000   (run from backend/)
"""
from functools import lru_cache
import platform

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from . import settings

app = FastAPI(title="Vocal Scorer", version="0.1.0")


@lru_cache(maxsize=1)
def device_info() -> dict:
    """Detect once whether separation can run on the GPU."""
    info = {"device": "cpu", "gpu_name": None, "torch_cuda": False, "onnx_cuda": False}
    try:
        import torch  # import before onnxruntime so its CUDA DLLs are loaded

        if torch.cuda.is_available():
            info["torch_cuda"] = True
            info["gpu_name"] = torch.cuda.get_device_name(0)
    except ImportError:
        pass
    try:
        import onnxruntime as ort

        info["onnx_cuda"] = "CUDAExecutionProvider" in ort.get_available_providers()
    except ImportError:
        pass
    if info["torch_cuda"] and info["onnx_cuda"]:
        info["device"] = "gpu"
    return info


@app.get("/api/health")
def health() -> dict:
    cfg = settings.config()["modes"]
    model_ready = settings.model_ready(cfg["fast"]["vocals"]["model"])
    return {
        "status": "ok",
        "version": app.version,
        "python": platform.python_version(),
        "model_ready": model_ready,
        **device_info(),
    }


# Serve the built React app at / (after `npm run build` in frontend/).
# In development, Vite serves the UI on :5173 and proxies /api here instead.
if settings.FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=settings.FRONTEND_DIST, html=True), name="ui")
