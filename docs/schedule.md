# Vocal Scorer — Project Schedule

Plan for v1 (web app) and v1.5 (Tauri dev wrap), based on `vocal-scorer-scope.md` v8.

**Start:** Thu 10 Dec 2026 · **v1 done:** Thu 7 Jan 2027 · **v1.5 done:** Fri 8 Jan 2027
**Assumes:** full working days (~6 focused hours), Mon–Fri, Thai New Year holidays off (31 Dec – 1 Jan). At part-time pace (~3 h/day), every date roughly doubles: v1 around early February.

**Changes in this version:** M0 GPU work done early (10 Dec); accuracy modes added to M1; new milestone M4b (backing track maker, 2 days). v1 moved from 5 Jan to 7 Jan.

---

## Timeline at a glance

```
Dec 2026                                                              Jan 2027
Th10 Fr11 │Mo14 Tu15 We16 Th17 Fr18 │Mo21 Tu22 We23 Th24 Fr25 │Mo28 Tu29 We30 Th31 Fr01 │Mo04 Tu05 We06 Th07 Fr08
 M0──────  │ M1──────────────── M2a │ M2b─────  M3─────────────│ M4   M4b─────  ░ holiday ░ │ M5   Cal  Buf  v1✓  v1.5
 GPU ✓     │                    ▲   │                          │                           │                ▲    ▲
           │          backend ready ┘                          │                           │          release  Tauri
```

| Week | Focus | Milestone at end of week |
|---|---|---|
| 10–11 Dec | Setup | ✓ GPU separation benchmarked, models chosen; health API + frontend scaffold |
| 14–18 Dec | UI (M1 finished early on 10 Dec) | ✓ M1 complete. Start M2 early: home and processing screens |
| 21–25 Dec | Results screen + pitch chart | Full results page with synced chart and player |
| 28–30 Dec | History + backing track maker | Backing library usable from the upload screen |
| 4–8 Jan | Polish, calibration, release, Tauri | v1 tagged Thu 7; v1.5 desktop window Fri 8 |

---

## Day-by-day plan

### M0 · Setup — Thu 10 → Fri 11 Dec

**Done Thu 10 Dec**
- ✓ Repo, `.gitignore`, `.gitattributes`, branches `main` / `dev` / `feat/m0-setup`
- ✓ Python 3.13.17 venv, PyTorch 2.14.1+cu130, ONNX Runtime GPU 1.32, audio-separator 0.49.1
- ✓ `scripts/check-gpu.py`: all checks pass on the RTX 3060
- ✓ Separation benchmark and model choice (scope §5.7)

**Fri 11 Dec**
- `dev.bat` → `/api/health` shows `"device": "gpu"`
- Scaffold Vite + React + TS + Tailwind; Vite proxy `/api` → `localhost:8000`; first page shows GPU status
- Merge `feat/m0-setup` → `dev`

**Done when:** `dev.bat` opens the React page showing "GPU ready".

### M1 · Backend — Mon 14 → Thu 17 Dec (4 days)

| Day | Work | Done when |
|---|---|---|
| ✓ Thu 10 | Pipeline core: decode, **separation by mode** (`config.yaml`), music analysis (tuning from vocal-silent moments, key from music + melody, beats + confidence), pitch tracking (pYIN + YIN refinement) | ✓ Done early |
| ✓ Thu 10 | Cleaning, notes, scoring incl. optional timing, tips, `result.json`; CLI `score.py`; tests; **four-mode test** | ✓ Done early. Baseline take scores 60.1 in Medium/Slow; Very slow dropped; Medium is the default (`docs/scoring.md`) |
| ✓ Thu 10 | Backing-track path: alignment offset, match check, key shift, drift, alignment report; Slow falls back to the Medium path with a backing | ✓ Done early: piano cover aligned at +6.483 s, match 33.5, no drift; within 0.6 of the subtraction reference. Backing-note bleed removal off by default |
| ✓ Thu 10 | Job API (§7): upload, status with stage events, list, rename, cancel, delete; single-worker queue with restart recovery; audio with range requests; `/api/system/modes`; serve built UI from `/` | ✓ Done early: piano take + backing via curl → 78.8, all 4 audio tracks, 206 range responses; 24 tests |

### M2 · Frontend: shell, upload, results — Fri 18 → Tue 22 Dec (3 days)

| Day | Work | Done when |
|---|---|---|
| Fri 18 | "Control room" tokens, app shell, `api.ts`, TanStack Query; Home: drop zone, optional backing slot, voice type, **accuracy mode picker with time estimates**; Processing: stage checklist, elapsed time, cancel | Dropping a file shows live stages and lands on a results route |
| Mon 21 | Results part 1: VU needle score meter, category breakdown, timing toggle + description + confidence label, mode badge | Toggling timing switches 64.6 ↔ 61.0 on the baseline take |
| Tue 22 | Results part 2: problem moments list, coaching tips, backing-track report, section strip | All result data visible; moments ready to wire to the player |

### M3 · Pitch chart + player — Wed 23 → Fri 25 Dec (3 days)

| Day | Work | Done when |
|---|---|---|
| Wed 23 | wavesurfer.js player; stem switch (mix / voice / music / backing) keeping position; Zustand player store | Switching stems mid-song continues from the same moment |
| Thu 24 | Canvas piano roll: note lanes, pitch line amber / blue (flat) / rose (sharp), target note bars | Chart renders the whole baseline take correctly |
| Fri 25 | Playhead sync at 60 fps, auto-follow, click to seek, zoom/scroll; moments + section strip jump the player (1 s before) | Clicking the 2:50 B3 moment plays from 2:49 with the chart centred on it |

### M4 · History — Mon 28 Dec (1 day)

- Past takes list with date, total, mode, score sparkline; rename and delete
- Remember timing toggle and mode per take and as global defaults

**Done when:** three takes show a trend line; delete removes the files from `data/`.

### M4b · Backing track maker — Tue 29 → Wed 30 Dec (2 days)

| Day | Work | Done when |
|---|---|---|
| Tue 29 | Backend: backing-maker job type (BS-Roformer ep_317 full quality), WAV 24-bit + MP3 320 kbps export, original vocal saved, key/tempo detection, `/api/backings` endpoints, `data/backings/` storage | A song becomes instrumental + vocal files with metadata via the API |
| Wed 30 | Frontend: backing maker page (drop zone, progress), library list (play, download WAV/MP3, rename, delete), "Use for scoring" → upload screen with backing selected; upload screen's library picker | Make a backing from the original, pick it when scoring a take, and the job runs the backing path (~36 s) |

### Holiday — Thu 31 Dec, Fri 1 Jan

### M5 · Polish — Mon 4 Jan (1 day)

- Error and empty states (wrong format, too short/long, GPU missing → Fast-only + CPU badge, backing mismatch)
- Keyboard: space = play/pause, ←/→ = seek; visible focus; `prefers-reduced-motion`
- `start.bat` (build once, run backend, open browser), `README.md` setup guide, first-run model download with progress

### Calibration — Tue 5 Jan (1 day)

- Score 4–6 of your takes (and one higher voice if available), at least one with a backing made by the maker
- Tune thresholds in `config.yaml` so scores match your ears, incl. the dynamics balance thresholds (leakage-sensitive, see `docs/scoring.md`)

### Buffer — Wed 6 Jan

### Release v1 — Thu 7 Jan

- Fresh-clone test with `start.bat`, merge `dev` → `main`, tag **v1.0**

### v1.5 · Tauri dev wrap — Fri 8 Jan (1 day)

- Install Rust + C++ Build Tools; add `src-tauri/`
- Native window loading the UI; Rust starts/stops the Python backend; drag files from Explorer with real paths; "scoring finished" notification

**Done when:** launching the Tauri app opens Vocal Scorer in its own window and scores a dragged-in file.

---

## Critical path and dependencies

```
M0 ─▶ M1 (pipeline + modes) ─▶ M1 (API) ─▶ M2 ─▶ M3 ─▶ M4 ─▶ M4b ─▶ M5 ─▶ Calibration ─▶ v1 ─▶ v1.5
                                            ▲                   ▲
                     design tokens (Fri 18) ┘   backing path (M1 Wed) ┘
```

- M2 can start against a saved `result.json` before the API is final, if M1 slips.
- M4b reuses the job queue, separation code and processing view; it depends on M1's backing path.
- M3 is the riskiest frontend piece (canvas performance + sync); the buffer day exists for it.

## What I need from you

| By | Item |
|---|---|
| Wed 16 Dec | One recording **with its matching backing track** (for alignment testing); ideally one with a key change too |
| Tue 29 Dec | One original song to test the backing maker (the one your baseline take is sung over, if you have it) |
| Tue 5 Jan | 4–6 more takes for calibration; a higher (female) voice take if you can get one |

## After v1.5 (not scheduled yet)

| Item | Estimate |
|---|---|
| v1.1 — Compare two takes, settings page (voice type, weights, default mode) | 2 days |
| Backing maker options — keep backing vocals, change key | 1–2 days |
| Score against the original melody (uses the saved original vocal) | 3–5 days |
| Phase 2 — In-app recording with live pitch | 4–6 days |
| Phase 2 — Packaged Tauri installer with Python sidecar | 2–4 days |
| Phase 2 — Thai UI | 1–2 days |
