"""Check that vocal separation can use the NVIDIA GPU, and time it.

Usage (from the repo root, with the backend venv active):
    python scripts/check-gpu.py                            # environment check only
    python scripts/check-gpu.py path/to/take.mp3           # also time a real separation
    python scripts/check-gpu.py take.mp3 --out some/folder # choose where stems are saved

By default the stems go to data/check-gpu/<date-time>/ (git-ignored).
"""
import argparse
import platform
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

OK, WARN, FAIL = "[ OK ]", "[WARN]", "[FAIL]"
MODEL = "UVR-MDX-NET-Voc_FT.onnx"
REPO_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = REPO_DIR / "backend" / "models"
DEFAULT_OUT_ROOT = REPO_DIR / "data" / "check-gpu"
problems = []

parser = argparse.ArgumentParser(description="Check GPU separation and time it.")
parser.add_argument("file", nargs="?", help="Audio file to separate (MP3/WAV/M4A)")
parser.add_argument("--out", help="Folder for the separated stems (default: data/check-gpu/<date-time>/)")
args = parser.parse_args()


def line(tag, msg):
    print(f"{tag} {msg}")
    if tag == FAIL:
        problems.append(msg)


print("== Python ==")
v = sys.version_info
line(OK if (3, 11) <= (v.major, v.minor) <= (3, 13) else WARN,
     f"Python {platform.python_version()} ({platform.architecture()[0]}) at {sys.executable}")
low = sys.executable.lower()
if "msys" in low or "ucrt64" in low or "mingw" in low:
    line(FAIL, "This is MSYS2's Python. Use the Windows Python (python.org) venv instead.")

print("\n== FFmpeg ==")
ff = shutil.which("ffmpeg")
if ff:
    out = subprocess.run([ff, "-version"], capture_output=True, text=True).stdout.splitlines()[0]
    line(OK, out)
else:
    line(FAIL, "ffmpeg not found on PATH")

print("\n== PyTorch ==")
try:
    import torch

    line(OK, f"torch {torch.__version__}, built for CUDA {torch.version.cuda}")
    if torch.cuda.is_available():
        line(OK, f"CUDA available: {torch.cuda.get_device_name(0)}")
        line(OK, f"cuDNN {torch.backends.cudnn.version()}")
    else:
        line(FAIL, "torch.cuda.is_available() is False. Reinstall torch from the PyTorch CUDA index (docs/setup.md).")
except ImportError:
    line(FAIL, "torch not installed")

print("\n== ONNX Runtime ==")
ort = None
try:
    import onnxruntime as ort

    provs = ort.get_available_providers()
    line(OK, f"onnxruntime {ort.__version__}, providers: {', '.join(provs)}")
    if "CUDAExecutionProvider" not in provs:
        line(FAIL, "CUDAExecutionProvider missing. The CPU 'onnxruntime' package may be shadowing the GPU one. "
                   "Run: pip uninstall -y onnxruntime onnxruntime-gpu && pip install onnxruntime-gpu")
    else:
        # ONNX Runtime GPU loads CUDA/cuDNN DLLs from PyTorch, so their CUDA major versions must match.
        ort_cuda = None
        try:
            from onnxruntime.capi import build_and_package_info as _bi

            ort_cuda = getattr(_bi, "cuda_version", None)
        except ImportError:
            pass
        try:
            torch_cuda = torch.version.cuda
        except NameError:
            torch_cuda = None
        if ort_cuda and torch_cuda:
            if ort_cuda.split(".")[0] != torch_cuda.split(".")[0]:
                line(FAIL, f"CUDA mismatch: onnxruntime-gpu built for CUDA {ort_cuda}, torch for CUDA {torch_cuda}. "
                           f"Reinstall torch for CUDA {ort_cuda.split('.')[0]}.x (docs/setup.md step 3).")
            else:
                line(OK, f"CUDA versions match: onnxruntime {ort_cuda}, torch {torch_cuda}")
    if "CUDAExecutionProvider" in provs and hasattr(ort, "preload_dlls"):
        try:
            ort.preload_dlls()
        except Exception as e:  # noqa: BLE001
            line(WARN, f"preload_dlls: {e}")
except ImportError:
    line(FAIL, "onnxruntime not installed")

print("\n== CUDA session test ==")
model_path = MODELS_DIR / MODEL
if not model_path.exists():
    print("     Model not downloaded yet; it downloads on the first separation run.")
elif ort is not None:
    try:
        sess = ort.InferenceSession(str(model_path), providers=["CUDAExecutionProvider", "CPUExecutionProvider"])
        used = sess.get_providers()[0]
        line(OK if used == "CUDAExecutionProvider" else FAIL, f"Model session runs on: {used}")
    except Exception as e:  # noqa: BLE001
        line(FAIL, f"Could not create a CUDA session: {e}")

if args.file:
    src = Path(args.file)
    print(f"\n== Separation timing: {src.name} ==")
    if not src.exists():
        line(FAIL, f"File not found: {src}")
    else:
        from audio_separator.separator import Separator

        out_dir = Path(args.out) if args.out else DEFAULT_OUT_ROOT / datetime.now().strftime("%Y-%m-%d_%H%M%S")
        out_dir = out_dir.resolve()
        out_dir.mkdir(parents=True, exist_ok=True)
        sep = Separator(model_file_dir=str(MODELS_DIR), output_dir=str(out_dir), output_format="WAV")
        t0 = time.perf_counter()
        sep.load_model(MODEL)
        t1 = time.perf_counter()
        files = sep.separate(str(src))
        t2 = time.perf_counter()
        sep_s = t2 - t1
        line(OK if sep_s < 60 else WARN, f"Model load {t1 - t0:.1f} s, separation {sep_s:.1f} s")
        print(f"     Output: {out_dir}")
        for f in files:
            print(f"       {f}")
        if sep_s >= 60:
            print("     Over 60 s usually means it ran on the CPU. Check the FAIL lines above.")

print("\n== Result ==")
if problems:
    print(f"{len(problems)} problem(s):")
    for p in problems:
        print(f"  - {p}")
    sys.exit(1)
print("All checks passed.")
