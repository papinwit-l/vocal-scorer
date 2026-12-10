"""Check that vocal separation can use the NVIDIA GPU, and time it.

Usage (from the repo root, with the backend venv active):
    python scripts/check-gpu.py                            # environment check only
    python scripts/check-gpu.py path/to/take.mp3           # also time a real separation
    python scripts/check-gpu.py take.mp3 --out some/folder # choose where stems are saved
    python scripts/check-gpu.py take.mp3 --model <file>    # try another separation model
    python scripts/check-gpu.py take.mp3 --model <roformer>.ckpt --overlap 2 --autocast   # faster Roformer
    audio-separator --list_models                          # see available model files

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
parser.add_argument("--out", help="Folder for the separated stems (default: data/check-gpu/<date-time>_<model>/)")
parser.add_argument("--model", default=MODEL, help=f"Separation model filename (default: {MODEL})")
parser.add_argument("--overlap", type=int, default=None,
                    help="Roformer/MDXC chunk overlap (default: the model's own setting). Lower = faster; 2-4 is usually enough")
parser.add_argument("--autocast", action="store_true",
                    help="Use half precision on the GPU (faster on RTX cards)")
args = parser.parse_args()


def _audio_seconds(path):
    try:
        import soundfile as sf

        return sf.info(str(path)).duration
    except Exception:  # noqa: BLE001
        try:
            import librosa

            return librosa.get_duration(path=str(path))
        except Exception:  # noqa: BLE001
            return 0.0


torch_ok = False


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
        torch_ok = True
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

        tag = f"{Path(args.model).stem[:40]}{'_ov' + str(args.overlap) if args.overlap else ''}{'_ac' if args.autocast else ''}"
        out_dir = Path(args.out) if args.out else DEFAULT_OUT_ROOT / f"{datetime.now():%Y-%m-%d_%H%M%S}_{tag}"
        out_dir = out_dir.resolve()
        out_dir.mkdir(parents=True, exist_ok=True)
        sep = Separator(
            model_file_dir=str(MODELS_DIR),
            output_dir=str(out_dir),
            output_format="WAV",
            use_autocast=args.autocast,
            mdxc_params={"segment_size": 256, "override_model_segment_size": False,
                         "batch_size": None, "overlap": args.overlap, "pitch_shift": 0},
        )
        t0 = time.perf_counter()
        print(f"     Model: {args.model} | overlap {args.overlap or 'model default'} | autocast {'on' if args.autocast else 'off'}")
        sep.load_model(args.model)
        t1 = time.perf_counter()
        files = sep.separate(str(src))
        t2 = time.perf_counter()
        sep_s = t2 - t1
        is_small_onnx = args.model.endswith(".onnx")
        line(OK if (sep_s < 60 or not is_small_onnx) else WARN,
             f"Model load {t1 - t0:.1f} s, separation {sep_s:.1f} s "
             f"({sep_s / max(1e-6, _audio_seconds(src)):.2f}x song length)")
        print(f"     Output: {out_dir}")
        for f in files:
            print(f"       {f}")
        if is_small_onnx and sep_s >= 60:
            print("     Over 60 s for an ONNX (MDX) model usually means it ran on the CPU. Check the FAIL lines above.")
        if not is_small_onnx and torch_ok:
            try:
                peak = torch.cuda.max_memory_allocated() / 2**30
                total = torch.cuda.get_device_properties(0).total_memory / 2**30
                print(f"     Peak GPU memory used by PyTorch: {peak:.1f} of {total:.1f} GB")
                if peak > total * 0.8:
                    print("     Close to the limit: other apps' GPU use can push it into slow shared memory.")
            except Exception:  # noqa: BLE001
                pass

print("\n== Result ==")
if problems:
    print(f"{len(problems)} problem(s):")
    for p in problems:
        print(f"  - {p}")
    sys.exit(1)
print("All checks passed.")
