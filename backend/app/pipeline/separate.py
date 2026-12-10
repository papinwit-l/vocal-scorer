"""Step 3: split the recording into vocals and instrumental for an accuracy mode (scope §5.8)."""
import shutil
import tempfile
import time
from pathlib import Path

from .. import settings
from .core import PipelineError, Progress, Stems, no_progress

MODES = ("fast", "medium", "slow")


def gpu_available() -> bool:
    try:
        import torch

        return bool(torch.cuda.is_available())
    except ImportError:
        return False


def resolve_mode(requested: str | None, has_backing: bool, cfg: dict) -> tuple[str, str]:
    """Return (mode actually run, reason if it differs from the request)."""
    modes = cfg["modes"]
    mode = requested or modes["default"]
    if mode not in MODES:
        raise PipelineError(f"Unknown mode '{mode}'. Use one of: {', '.join(MODES)}.")
    if not gpu_available() and mode != modes["cpu_mode"]:
        return modes["cpu_mode"], "No CUDA GPU found, so only Fast mode is available."
    if has_backing and modes["backing_replaces_instrumental"] and mode == "slow":
        return "medium", "With a backing track, Slow gives the same result as Medium."
    return mode, ""


def _run_model(spec: dict, wav: Path, work: Path) -> dict[str, Path]:
    """Run one separation model; return {'vocals': path, 'other': path} (lower-case stem names)."""
    from audio_separator.separator import Separator  # heavy import, only when needed

    out = Path(tempfile.mkdtemp(dir=work, prefix="sep-"))
    sep = Separator(
        model_file_dir=str(settings.MODELS_DIR),
        output_dir=str(out),
        output_format="WAV",
        use_autocast=bool(spec.get("autocast", False)),
        mdxc_params={"segment_size": 256, "override_model_segment_size": False,
                     "batch_size": None, "overlap": spec.get("overlap"), "pitch_shift": 0},
        log_level=30,  # warnings only
    )
    sep.load_model(spec["model"])
    files = [out / Path(f).name for f in sep.separate(str(wav))]
    stems: dict[str, Path] = {}
    for f in files:
        name = f.name.lower()
        if "(vocals)" in name:
            stems["vocals"] = f
        elif "(instrumental)" in name or "(other)" in name:
            stems["other"] = f
    if "vocals" not in stems:
        raise PipelineError(f"Model {spec['model']} didn't produce a vocal stem.")
    return stems


def separate(wav: Path, out_dir: Path, mode: str, cfg: dict, progress: Progress = no_progress) -> Stems:
    """Write out_dir/vocals.wav and out_dir/instrumental.wav using the models for `mode`."""
    spec = cfg["modes"][mode]
    out_dir.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(dir=out_dir, prefix="work-"))
    t0 = time.perf_counter()
    models: dict[str, str] = {}
    try:
        progress("separating", f"Vocals ({spec['vocals']['model']})")
        v = _run_model(spec["vocals"], wav, work)
        vocals = shutil.move(v["vocals"], out_dir / "vocals.wav")
        models["vocals"] = spec["vocals"]["model"]

        instrumental: Path | None = None
        if spec["instrumental"] == "from_vocals_model":
            if "other" in v:
                instrumental = Path(shutil.move(v["other"], out_dir / "instrumental.wav"))
                models["instrumental"] = spec["vocals"]["model"]
        else:
            progress("separating", f"Instrumental ({spec['instrumental']['model']})")
            i = _run_model(spec["instrumental"], wav, work)
            if "other" not in i:
                raise PipelineError(f"Model {spec['instrumental']['model']} didn't produce an instrumental stem.")
            instrumental = Path(shutil.move(i["other"], out_dir / "instrumental.wav"))
            models["instrumental"] = spec["instrumental"]["model"]
    finally:
        shutil.rmtree(work, ignore_errors=True)
        try:  # free GPU memory between jobs
            import torch

            torch.cuda.empty_cache()
        except Exception:  # noqa: BLE001
            pass

    return Stems(vocals=Path(vocals), instrumental=instrumental, models=models,
                 seconds=time.perf_counter() - t0)
