# Setup (Windows)

Run these in **PowerShell** or **cmd** from the repo root (`E:\DevProjects\vocal-scorer`).
MSYS2/Git Bash works for git, but use the Windows Python shown below, not MSYS2's.

## 1. Install Python 3.13

Use the **Python install manager** (python.org's recommended way on Windows; the classic `.exe` installer is being phased out). Do **not** download the `.tar.xz` source archive.

1. Install "Python install manager" from the Microsoft Store or python.org/downloads.
2. In Windows "Installed apps", uninstall the old **Python Launcher** (both use the `py` command).
3. Install and check:

```
py install 3.13
py -3.13 --version
```

Why 3.13: supported until Oct 2029, and the full audio stack (PyTorch, ONNX Runtime, librosa/numba, audio-separator) is known to work on it. Newer versions may lack builds for some of these.

## 2. Create the backend environment

```
cd backend
py -3.13 -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
```

Activate in other shells:
- PowerShell: `.venv\Scripts\Activate.ps1`
- Git Bash / MSYS2: `source .venv/Scripts/activate`

## 3. Install PyTorch with CUDA (before the rest)

The separation library only uses the GPU when PyTorch can see CUDA, and ONNX Runtime GPU loads its CUDA libraries from PyTorch. So **PyTorch's CUDA major version must match ONNX Runtime's.** Current `onnxruntime-gpu` (1.32) is built for **CUDA 13**, so install PyTorch's CUDA 13 build:

```
pip install torch --index-url https://download.pytorch.org/whl/cu130
```

Your driver (591.74, CUDA 13.1) supports it. Check:

```
python -c "import torch; print(torch.__version__, torch.version.cuda, torch.cuda.is_available())"
```

Expect `...+cu130 13.0 True`. If you installed a `cu126` build by mistake, add `--force-reinstall` to the command above.

## 4. Install the backend requirements

```
pip install -r requirements.txt
```

No NVIDIA GPU? Use `pip install -r requirements-cpu.txt` instead (separation ~10× slower).

## 5. Check the GPU

From the repo root, with the venv active:

```
cd ..
python scripts\check-gpu.py
python scripts\check-gpu.py "path\to\your-take.mp3"
```

The first run with a file downloads the separation model (~67 MB) into `backend\models\`.
**Goal:** all lines `[ OK ]` and separation under ~30 s for a 3.5-min song.

Common fixes:

| Message | Fix |
|---|---|
| `torch.cuda.is_available() is False` | `pip uninstall -y torch` then step 3 again |
| `CUDA mismatch` / `Failed to load cublas64_13.dll` | PyTorch and ONNX Runtime use different CUDA versions; reinstall torch with the matching index (step 3) |
| `CUDAExecutionProvider missing` | `pip uninstall -y onnxruntime onnxruntime-gpu` then `pip install onnxruntime-gpu` |
| `Could not create a CUDA session` (missing DLL) | Paste the full output to Claude; usually a CUDA/cuDNN version mismatch between PyTorch and ONNX Runtime |

## 6. Run the API

```
dev.bat
```

Opens <http://localhost:8000/api/health>, which should show `"device": "gpu"` and your RTX 3060.
Once the frontend exists, `dev.bat` also starts it and opens <http://localhost:5173>.

## 7. Create the frontend (M0 step 5)

```
npm create vite@latest frontend -- --template react-ts
```

`frontend\` already contains `.gitkeep`; when Vite asks about the non-empty folder, choose **Ignore files and continue**. Then:

```
cd frontend
npm install
```

Tailwind and the `/api` proxy come next.
