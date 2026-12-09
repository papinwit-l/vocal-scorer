# Vocal Scorer — Project Schedule

Plan for v1 (web app) and v1.5 (Tauri dev wrap), based on `vocal-scorer-scope.md` v4.

**Start:** Fri 11 Dec 2026 · **v1 done:** Tue 5 Jan 2027 · **v1.5 done:** Wed 6 Jan 2027
**Assumes:** full working days (~6 focused hours), Mon–Fri, Thai New Year holidays off (31 Dec – 1 Jan). At part-time pace (~3 h/day), every date roughly doubles: v1 around late January.

---

## Timeline at a glance

```
Dec 2026                                                         Jan 2027
Fr11 │Mo14 Tu15 We16 Th17 Fr18 │Mo21 Tu22 We23 Th24 Fr25 │Mo28 Tu29 We30 Th31 Fr01 │Mo04 Tu05 We06
 M0  │ M1──────────────── M2a │ M2b─────  M3─────────────│ M4   M5   Cal  ░░ holiday ░░ │Buf  v1✓  v1.5
     │                    ▲   │                          │                        │      ▲    ▲
     │          backend ready ┘                          │                        │   release  Tauri
```

| Week | Focus | Milestone at end of week |
|---|---|---|
| Fri 11 Dec | Setup | GPU separation works on your PC |
| 14–18 Dec | Backend + start of UI | CLI and job API score the baseline take (~65); home and processing screens |
| 21–25 Dec | Results screen + pitch chart | Full results page with synced chart and player |
| 28–30 Dec | History, polish, calibration | Feature-complete v1 |
| 4–6 Jan | Buffer, release, Tauri | v1 tagged; v1.5 desktop window |

---

## Day-by-day plan

### M0 · Setup — Fri 11 Dec (1 day)

- Create repo `vocal-scorer/` with `backend/`, `frontend/`, `data/`, `.gitignore`
- Python 3.12 venv; install FastAPI, librosa, `audio-separator[gpu]`; FFmpeg on PATH
- Verify `onnxruntime-gpu` sees CUDA on the RTX 3060; time separation on the baseline take
- Scaffold Vite + React + TS + Tailwind; Vite proxy `/api` → `localhost:8000`; `dev.bat`

**Done when:** separation of the 3.5-min baseline take finishes in under ~30 s on GPU, and `dev.bat` opens a blank React page talking to a `/api/health` endpoint.

### M1 · Backend — Mon 14 → Thu 17 Dec (4 days)

| Day | Work | Done when |
|---|---|---|
| Mon 14 | Pipeline core: decode (MP3/WAV/M4A), separate, music analysis (tuning, key, chroma, beats + confidence), pYIN tracking | Running the pipeline on the baseline take writes stems + raw analysis |
| Tue 15 | Cleaning (auto voice type, Low/High floor), note segmentation, scoring incl. optional timing, `config.yaml` weights/thresholds, tips, `result.json`; CLI `score.py` | CLI gives ~65 on the baseline take (±3), timing confidence "low" |
| Wed 16 | Backing-track path: alignment offset, match check, key shift, drift, bleed removal via backing notes, alignment report | Correct offset on a test pair; mismatched file falls back with a warning |
| Thu 17 | Job API (§7), single-worker queue, stages, audio endpoints with range requests, stems → MP3 for playback, serve built UI from `/` | Upload via curl → poll → `result.json`; audio seeks in browser |

### M2 · Frontend: shell, upload, results — Fri 18 → Tue 22 Dec (3 days)

| Day | Work | Done when |
|---|---|---|
| Fri 18 | "Control room" tokens (palette, Archivo, spacing), app shell, `api.ts`, TanStack Query; Home: drop zone, optional backing slot, voice type; Processing: stage checklist, elapsed time, cancel | Dropping a file shows live stages and lands on a results route |
| Mon 21 | Results part 1: VU needle score meter (the one animation), category breakdown with explanations, timing toggle + description + confidence label (client-side total) | Toggling timing switches 64.6 ↔ 61.0 on the baseline take |
| Tue 22 | Results part 2: problem moments list, coaching tips, backing-track report, section strip | All result data visible; moments ready to wire to the player |

### M3 · Pitch chart + player — Wed 23 → Fri 25 Dec (3 days)

| Day | Work | Done when |
|---|---|---|
| Wed 23 | wavesurfer.js player; stem switch (mix / voice / music / backing) keeping position; Zustand player store | Switching stems mid-song continues from the same moment |
| Thu 24 | Canvas piano roll: note lanes, your pitch line colored amber / blue (flat) / rose (sharp), target note bars | Chart renders the whole baseline take correctly |
| Fri 25 | Playhead sync at 60 fps, auto-follow, click to seek, zoom/scroll; moments + section strip jump the player (1 s before) | Clicking the 2:50 B3 moment plays from 2:49 with the chart centred on it |

### M4 · History — Mon 28 Dec (1 day)

- Past takes list with date, total, score sparkline; rename and delete
- Remember timing toggle per take + global default

**Done when:** three takes show a trend line; delete removes the files from `data/`.

### M5 · Polish — Tue 29 Dec (1 day)

- Error and empty states (wrong format, too short/long, GPU missing → CPU badge, backing mismatch)
- Keyboard: space = play/pause, ←/→ = seek; visible focus; `prefers-reduced-motion`
- `start.bat` (build once, run backend, open browser), `README.md` setup guide

### Calibration — Wed 30 Dec (1 day)

- Score 4–6 of your takes (and one higher voice if available)
- Tune thresholds in `config.yaml` so scores match your ears; fix any mis-detected notes

### Holiday — Thu 31 Dec, Fri 1 Jan

### Buffer + release — Mon 4 → Tue 5 Jan (2 days)

- Mon 4: buffer for anything that slipped
- Tue 5: fresh-clone test with `start.bat`, tag **v1.0**

### v1.5 · Tauri dev wrap — Wed 6 Jan (1 day)

- Install Rust + C++ Build Tools; add `src-tauri/`
- Native window loading the UI; Rust starts/stops the Python backend; drag files from Explorer with real paths; "scoring finished" notification

**Done when:** launching the Tauri app opens Vocal Scorer in its own window and scores a dragged-in file.

---

## Critical path and dependencies

```
M0 ─▶ M1 (pipeline) ─▶ M1 (API) ─▶ M2 ─▶ M3 ─▶ M4 ─▶ M5 ─▶ Calibration ─▶ v1 ─▶ v1.5
                                    ▲
             design tokens (Fri 18) ┘
```

- M2 can start against a saved `result.json` before the API is final, if M1 slips.
- M3 is the riskiest frontend piece (canvas performance + sync); the buffer days exist for it.

## What I need from you

| By | Item |
|---|---|
| Fri 11 Dec | CUDA-capable NVIDIA driver up to date; FFmpeg installable |
| Wed 16 Dec | One recording **with its matching backing track** (for alignment testing); ideally one with a key change too |
| Wed 30 Dec | 4–6 more takes for calibration; a higher (female) voice take if you can get one |

## After v1.5 (not scheduled yet)

| Item | Estimate |
|---|---|
| v1.1 — Compare two takes, settings page (voice type, weights) | 2 days |
| Phase 2 — In-app recording with live pitch | 4–6 days |
| Phase 2 — Packaged Tauri installer with Python sidecar | 2–4 days |
| Phase 2 — Thai UI | 1–2 days |
