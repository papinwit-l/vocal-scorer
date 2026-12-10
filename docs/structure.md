# Vocal Scorer — Repo Structure

Planned folder layout for the `vocal-scorer` repo. Matches scope v7 (Vite + React UI served by FastAPI, Tauri in v1.5).

---

## Top level

```
vocal-scorer/
├─ backend/        Python: API, job queue, audio pipeline, scoring
├─ frontend/       Vite + React + TypeScript UI
├─ src-tauri/      Tauri desktop shell (added in v1.5)
├─ data/           Your takes and results (git-ignored)
├─ docs/           Scope, schedule, scoring notes
├─ scripts/        Setup and helper scripts
├─ start.bat       Run the app: build UI if needed, start backend, open browser
├─ dev.bat         Development: backend with reload + Vite dev server
├─ .gitignore
└─ README.md       Setup guide
```

---

## backend/

```
backend/
├─ requirements.txt          FastAPI, uvicorn, librosa, numpy, audio-separator[gpu], pyyaml
├─ requirements-cpu.txt      Same with audio-separator[cpu] (fallback)
├─ requirements-dev.txt      pytest, httpx
├─ config.yaml               Scoring weights, thresholds, pitch settings (tunable without code changes)
├─ score.py                  CLI: python score.py song.mp3 [--backing bt.mp3] [--voice auto|low|high]
├─ app/
│  ├─ main.py                Creates FastAPI app, includes routers, serves frontend/dist at /
│  ├─ settings.py            Paths (data dir, models dir), port, loads config.yaml
│  ├─ api/
│  │  ├─ jobs.py             POST/GET/PATCH/DELETE /api/jobs, POST /api/jobs/{id}/cancel
│  │  ├─ backings.py         Backing track maker + library: /api/backings
│  │  ├─ audio.py            GET /api/jobs/{id}/audio/{kind} with range requests
│  │  └─ system.py           GET /api/health, /api/system/modes (available modes, time factors)
│  ├─ jobs/
│  │  ├─ schemas.py          Pydantic models: Job, Stage, Result (the API contract)
│  │  ├─ store.py            Reads/writes data/jobs/<id>/ (status.json, result.json)
│  │  └─ worker.py           Single background worker for both job types (score, backing), queue, cancel
│  └─ pipeline/
│     ├─ run.py              Orchestrates the steps below, reports stages
│     ├─ core.py             Shared types (Stems, PitchTrack, Music, Note), PipelineError
│     ├─ decode.py           FFmpeg: MP3/WAV/M4A → WAV 44.1 kHz, length checks
│     ├─ separate.py         Runs the models for an accuracy mode (config.yaml); one model loaded at a time
│     ├─ backing.py          Backing maker: full-quality separation, WAV/MP3 export, key/tempo
│     ├─ align.py            Backing offset, match score, drift, key shift, report
│     ├─ music.py            Tuning, key, chroma, beats + confidence, bass/lead pitch
│     ├─ pitch.py            pYIN tracking + YIN refinement on the vocal
│     ├─ clean.py            Confidence/loudness gate, voice type, bleed removal
│     ├─ notes.py            Note segmentation and per-note measurements
│     ├─ scoring.py          Category scores, totals with/without timing
│     ├─ tips.py             Strengths / improvements text from metrics
│     └─ export.py           Chart data downsampling, stems → MP3 for playback
├─ models/                   Separation model, downloaded on first run (git-ignored)
└─ tests/
   ├─ test_notes.py          Synthetic tones: cents offsets, tuning, vibrato, leaps vs bleed
   ├─ test_scoring.py        Score mapping, weights, timing toggle math
   ├─ test_align.py          Known offsets, wrong backing rejected, key shift on generated audio
   ├─ test_api.py            Job API with a fake pipeline: stages, ranges, cancel, delete, restart recovery
   ├─ test_baseline.py       Regression: baseline take scores ~65 (±3)
   └─ fixtures/              Short test clips (large files git-ignored)
```

**Rules**
- `pipeline/` knows nothing about HTTP or jobs; each step is a plain function. `score.py` and `worker.py` both call `pipeline/run.py`.
- All numbers that affect scores live in `config.yaml`, never hard-coded.
- `jobs/schemas.py` is the single source of truth for the API shape.

---

## frontend/

```
frontend/
├─ package.json
├─ vite.config.ts            Proxy /api → localhost:8000 in dev
├─ tsconfig.json
├─ index.html
├─ public/                   Favicon, app icon
└─ src/
   ├─ main.tsx               React root, QueryClient, router
   ├─ App.tsx                Routes + app shell
   ├─ routes/
   │  ├─ HomePage.tsx        Upload + history
   │  ├─ TakePage.tsx        Shows processing or results depending on job status
   │  ├─ BackingsPage.tsx    Backing track maker + library
   │  └─ ComparePage.tsx     (v1.1)
   ├─ features/
   │  ├─ upload/             DropZone, BackingSlot, VoiceTypePicker
   │  ├─ processing/         StageList, ElapsedTimer (shared by scoring and backing jobs)
   │  ├─ modes/              ModePicker with time estimates
   │  ├─ score/              VuMeter, CategoryList, TimingToggle, total.ts (client-side total)
   │  ├─ pitch-chart/        PitchChart, draw.ts (canvas), scales.ts, usePlayhead.ts
   │  ├─ player/             Player (wavesurfer.js), StemSwitch, playerStore.ts (Zustand)
   │  ├─ moments/            MomentList, SectionStrip
   │  ├─ insights/           Tips, BackingReport
   │  ├─ history/            TakeList, ScoreSparkline
   │  └─ backing-maker/      SongDropZone, BackingLibrary, BackingPicker (used by upload)
   ├─ lib/
   │  ├─ api.ts              The only file that calls the backend
   │  ├─ api-types.ts        Generated from the backend's OpenAPI schema
   │  ├─ queries.ts          TanStack Query hooks (useJob, useJobs, useUpload)
   │  └─ format.ts           Time (2:50), cents (−45 c), note names
   ├─ ui/                    Small primitives: Button, Panel, Toggle, Badge, Tooltip
   └─ styles/
      ├─ tokens.css          "Control room" palette, type scale, spacing
      └─ index.css           Tailwind layers, base styles, Archivo font
```

**Rules**
- Organized by feature: each folder in `features/` holds its components, hooks and helpers together.
- Only `lib/api.ts` knows URLs. That keeps the Tauri switch to a one-file change.
- Types come from the backend: `npm run gen:api` runs `openapi-typescript` against `/openapi.json` → `lib/api-types.ts`. No hand-copied types.
- Colors come only from `tokens.css` variables. Flat = blue, sharp = rose, in tune = amber everywhere.

---

## src-tauri/ (v1.5)

```
src-tauri/
├─ Cargo.toml
├─ tauri.conf.json           Window, app name, dev URL, bundle settings
├─ capabilities/default.json Allowed APIs (dialog, notification, shell sidecar)
├─ icons/
└─ src/
   └─ main.rs                Start Python backend on launch, stop on quit (~20–50 lines)
```

In phase 2, `binaries/` is added here for the packaged Python sidecar.

---

## data/ (git-ignored)

```
data/
├─ settings.json             Global defaults (timing toggle, voice type)
└─ jobs/
   └─ 2026-12-10_0215_a1b2/  Job id = date + short hash (sortable)
      ├─ input.mp3           Your recording as uploaded
      ├─ backing.mp3         Optional backing track
      ├─ vocals.mp3          Separated voice (playback)
      ├─ instrumental.mp3    Separated music (playback)
      ├─ status.json         Stage, progress, errors, timestamps
      └─ result.json         Scores, metrics, chart data, moments, tips, mode used
└─ backings/
   └─ 2026-12-29_1030_c3d4/  Backing id = date + short hash
      ├─ original.mp3        The song as uploaded
      ├─ instrumental.wav    24-bit, original sample rate (for your recording program)
      ├─ instrumental.mp3    320 kbps (for playback / quick download)
      ├─ vocal.wav           Original singer's vocal (for future reference scoring)
      ├─ status.json
      └─ meta.json           Name, length, key, tempo, model used
```

Working WAV files are made in a temp folder during processing and deleted afterwards.

---

## docs/ and scripts/

```
docs/
├─ scope.md                  = vocal-scorer-scope.md
├─ schedule.md               = vocal-scorer-schedule.md
├─ structure.md              = this file
└─ scoring.md                Formulas and thresholds explained (written in M1)

scripts/
├─ setup.ps1                 Create venv, install deps, check FFmpeg and GPU, npm install
└─ check-gpu.py              Prints whether ONNX Runtime can use CUDA
```

---

## Which milestone touches which folders

| Milestone | Folders |
|---|---|
| M0 Setup | top level, `scripts/`, `backend/app/main.py`, `frontend/` scaffold |
| M1 Backend | `backend/app/pipeline/` (incl. modes), `jobs/`, `api/`, `config.yaml`, `score.py`, `tests/` |
| M2 UI shell + results | `frontend/src/styles/`, `ui/`, `lib/`, `routes/`, `features/upload`, `modes`, `processing`, `score`, `moments`, `insights` |
| M3 Chart + player | `features/pitch-chart/`, `features/player/` |
| M4 History | `features/history/`, `data/settings.json` handling |
| M4b Backing maker | `pipeline/backing.py`, `api/backings.py`, `routes/BackingsPage.tsx`, `features/backing-maker/`, `data/backings/` |
| M5 Polish | `start.bat`, `dev.bat`, `README.md`, error states across features |
| v1.5 Tauri | `src-tauri/`, `lib/api.ts` |

---

## .gitignore essentials

```
data/
backend/models/
backend/.venv/
backend/tests/fixtures/*.mp3
frontend/node_modules/
frontend/dist/
src-tauri/target/
__pycache__/
```
