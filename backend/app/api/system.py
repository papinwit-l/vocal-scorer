"""Health and mode information for the UI."""
import platform
from functools import lru_cache

from fastapi import APIRouter

from .. import settings
from ..jobs.schemas import ModeInfo, ModesResponse

router = APIRouter(prefix="/api", tags=["system"])
VERSION = "0.2.0"

MODE_TEXT = {
    "fast": ("Fast", "Quickest. Slightly flattering: some voice stays in the music used for analysis."),
    "medium": ("Medium", "Recommended. Clean vocal separation; accurate for scoring."),
    "slow": ("Slow", "Also separates a cleaner instrumental. Same score as Medium on tests so far."),
}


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


@router.get("/health")
def health() -> dict:
    cfg = settings.config()["modes"]
    return {
        "status": "ok",
        "version": VERSION,
        "python": platform.python_version(),
        "model_ready": settings.model_ready(cfg["fast"]["vocals"]["model"]),
        **device_info(),
    }


@router.get("/system/modes", response_model=ModesResponse)
def modes() -> ModesResponse:
    cfg = settings.config()
    device = device_info()["device"]
    factors = cfg["api"]["time_factors"][device]
    out = []
    for mode_id in ("fast", "medium", "slow"):
        label, desc = MODE_TEXT[mode_id]
        available = device == "gpu" or mode_id == cfg["modes"]["cpu_mode"]
        out.append(ModeInfo(id=mode_id, label=label, description=desc, available=available,
                            seconds_per_audio_second=round(factors[mode_id] + factors["analysis"], 2) if available else None))
    default = cfg["modes"]["default"] if device == "gpu" else cfg["modes"]["cpu_mode"]
    return ModesResponse(device=device, default=default, modes=out,
                         backing_extra_seconds=cfg["api"]["backing_time_seconds"],
                         backing_replaces_slow=cfg["modes"]["backing_replaces_instrumental"])
