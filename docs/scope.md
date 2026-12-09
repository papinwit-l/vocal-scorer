# Vocal Scorer — Project Scope

A local app that scores a singing recording (voice mixed with music) and shows where to improve.
Runs entirely on your own PC: Python does the audio work, a React web UI (Vite) shows the results. Later it gets wrapped as a desktop app with Tauri.

Status: v5 — scope confirmed 2026-12-10 · Target: single user, local only · UI language: English

---

## 1. Goal

Drop in a recording (MP3, WAV or M4A) of you singing over a backing track, optionally add the backing track itself, and get, within about a minute:

- An overall score (0–100) with a per-category breakdown
- A pitch chart of your voice against the song's notes, synced to playback
- A list of specific moments to work on, each clickable to jump there and listen
- A history of past takes so you can see if you're improving

### Non-goals (for v1)

- Scoring against the original singer's melody (no reference track needed or used)
- In-app recording and live scoring while singing (phase 2)
- Thai and other UI languages (phase 2)
- Accounts, cloud hosting, sharing, mobile app
- Desktop installer (phase 2; v1 runs from `start.bat`)
- Lyrics display or karaoke-style word highlighting

---

## 2. Users and usage

- **User:** you, on your own desktop (Windows, i5-12400, RTX 3060)
- **Typical input:** 2–5 min MP3/WAV/M4A, vocal + backing track mixed, recorded at home; optionally the clean backing track as a second file
- **Voices:** any voice type, from low male (bass) to high female (soprano)
- **Typical loop:** record a take → score it → listen to the flagged spots → record again → compare

---

## 3. Architecture

### 3.1 v1: one local server

```
┌──────────────────────┐                 ┌────────────────────────────────────┐
│ Browser              │  HTTP           │ FastAPI (localhost:8000)           │
│ localhost:8000       │ ──────────────▶ │ - serves the built React UI (/)    │
│                      │                 │ - job API (/api/...)               │
│ React UI (Vite)      │ ◀── status ──── │ - background worker (1 job)        │
│ - upload             │ ◀── audio ───── │     separate → analyze → score     │
│ - progress           │                 │ - files in ./data/jobs/<id>/       │
│ - results + player   │                 └────────────────────────────────────┘
│ - history            │
└──────────────────────┘
```

- **One process, one port.** `npm run build` turns the React app into static files; FastAPI serves them alongside the API. No Node needed to run the app, no CORS.
- During development, Vite's dev server (port 5173) proxies `/api` to FastAPI for instant hot reload.
- No database: each job is a folder with `input.*`, `vocals.wav`, `instrumental.wav`, `status.json`, `result.json`.
- One job at a time (GPU memory); extra uploads wait in a queue.
- The UI talks to the backend only through one file, `src/lib/api.ts`, so wrapping it in Tauri later needs no rewrite.

### 3.2 Who does what

| Part | Language | Responsibilities | Size |
|---|---|---|---|
| **UI** | React + TypeScript | Everything you see and click: drop zone, progress, score meter, pitch chart, player, stem switch, timing toggle, history | Large |
| **Audio engine** | Python | Everything that processes sound: decode, separate, align backing, pitch tracking, notes, scores, `result.json` | Large |
| **Desktop shell** *(v1.5+)* | Rust (Tauri) | Opens the app window, starts the Python backend on launch and stops it on quit, native file dialogs | Tiny (~20–50 lines, mostly from Tauri docs) |

Rule of thumb: change **how it looks or behaves** → React. Change **how singing is measured or scored** → Python. Rust is touched only during setup.

### 3.3 Why not Next.js

Next.js's strengths (server rendering, SEO, API routes, Vercel hosting) aren't used by a single-user local app whose API is already Python. It would add a second server (Node on 3000 + Python on 8000) and CORS. Vite + React keeps the same React/TypeScript/Tailwind skills with one less moving part. Revisit Next.js only if the app ever goes online for other users.

---

## 4. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vite + React + TypeScript + Tailwind | Same React skills as Next.js, no extra server; builds to static files |
| Routing | React Router (or TanStack Router) | Home, take results, compare |
| Server state | TanStack Query | Polling job status, caching results |
| Client state | Zustand | Shared player state (time, playing, stem) |
| Audio player | wavesurfer.js (+ timeline, regions, spectrogram plugins) | Waveform, seeking, problem-moment markers |
| Pitch chart | Custom Canvas 2D | Piano-roll lanes + ~10k points + playhead at 60 fps |
| Animation | Motion (formerly Framer Motion) | VU needle swing on first load |
| Fonts | `@fontsource` packages (self-hosted) | Works offline |
| Backend | Python 3.13 (via the Python install manager) + FastAPI + Uvicorn | Audio libraries are Python-only |
| Separation | `audio-separator` + UVR-MDX-NET-Voc_FT (ONNX, ~67 MB) | Best quality/speed we tested; runs on CUDA |
| Analysis | librosa (pYIN, chroma, beat tracking), NumPy | Proven in the first test run |
| System | FFmpeg, NVIDIA driver + CUDA runtime for `onnxruntime-gpu` | |
| Desktop shell (v1.5+) | Tauri 2 + Python backend as a sidecar | Native window, light app; see §4.1 |

**Repo layout** (full tree and conventions: `vocal-scorer-structure.md`)**:**
```
vocal-scorer/
  backend/      FastAPI app, pipeline, config.yaml, models/ (downloaded on first run)
  frontend/     Vite + React app (build output served by the backend)
  src-tauri/    Tauri shell (added in v1.5)
  data/         jobs (git-ignored)
  start.bat     starts the backend and opens http://localhost:8000
  dev.bat       backend + Vite dev server with hot reload
  README.md
```

**Expected speed on your PC (3.5-min song):** separation ~15–30 s on GPU (4.5 min on CPU fallback), analysis ~20–40 s.

### 4.1 Desktop app path (Tauri)

Tauri wraps a web UI in a native window using the operating system's own browser engine (WebView2 on Windows, Chromium-based and built into Windows 10/11). The Rust core opens the window and can launch other programs as **sidecars**, which is how the Python backend runs inside the app.

```
┌──────────── Vocal Scorer.exe (Tauri) ────────────┐
│  Native window (WebView2)                        │
│    └─ same React UI                              │
│          │ HTTP on localhost                     │
│          ▼                                       │
│  Python backend sidecar (PyInstaller build)      │
│    started on launch, stopped on quit            │
└──────────────────────────────────────────────────┘
```

| Stage | What | Effort |
|---|---|---|
| **v1** | Web app at `localhost:8000`, run with `start.bat` | (this scope) |
| **v1.5** | Wrap in Tauri in dev mode: native window, drag files from Explorer with real paths (no upload copy), "scoring finished" notification. Python still runs from your local environment | ~1 day |
| **Phase 2** | Package Python as a PyInstaller sidecar, build a Windows installer (`.msi`/`.exe`), add mic recording | 2–4 days |

**Gains over a browser tab:** real file paths (no copying 50 MB WAVs), native dialogs and "Show in folder", notifications, desktop/Start-menu app, easier mic access for phase 2.

**Costs:** needs the Rust toolchain + Microsoft C++ Build Tools to build; packaging Python with ONNX Runtime GPU + CUDA is large (1–3 GB) and takes trial and error; logs span React, Rust and Python.

**Why Tauri over Electron:** both would work, since the hard part (packaging Python) is the same. Electron bundles its own Chromium + Node.js (~100–200 MB app, more RAM) and avoids Rust; Tauri is lighter, and on Windows WebView2 is already Chromium, so nothing is lost. Rust needed is minimal (§3.2).

---

## 5. Processing pipeline

There are two paths. Both use the same vocal separation and scoring; the backing track (optional) replaces guesswork about the music with clean data.

### 5.1 Overview

```
            Recording only                         Recording + backing track
            ──────────────                         ─────────────────────────
1. Decode   recording ─▶ WAV                       recording ─▶ WAV,  backing ─▶ WAV
2. Align    —                                      find offset, check drift / key shift / match
3. Separate recording ─▶ vocals + instrumental     recording ─▶ vocals (+ instrumental for playback)
4. Music    from separated instrumental            from clean backing (aligned)
5. Voice    pYIN pitch track on vocals             same
6. Clean    drop bleed by pitch range              drop bleed by pitch range + actual backing notes
7. Notes    segment + measure                      same
8. Score    all categories, timing confidence      same, timing confidence usually higher
            low–medium
9. Result   write result.json                      same + alignment report
```

### 5.2 Steps (both paths)

1. **Decode** — FFmpeg converts MP3 / WAV / M4A to WAV 44.1 kHz stereo. Reject files under 10 s or over 15 min with a clear message.
2. **Align** *(backing only — see 5.3)*.
3. **Separate** — UVR-MDX-NET-Voc_FT splits the recording into `vocals.wav` and `instrumental.wav` (GPU if available).
4. **Analyze the music** — from the aligned backing if valid, else from the separated instrumental:
   - tuning offset vs A440 (cents)
   - key (Krumhansl profile on mean chroma)
   - chroma per frame (for chord fit)
   - beats and tempo, plus a beat-confidence value (tempo stability, half/double-tempo ambiguity)
   - *(backing only)* bass and lead pitch per frame, for step 6
5. **Track the voice** — pYIN on `vocals.wav` (65–1100 Hz, ~12 ms hop, 0.02-semitone resolution).
6. **Clean** — keep frames with voiced probability > 0.6 and loudness above (loudest − 30 dB), then remove music bleed:
   - **Voice type Auto (default):** find the main vocal cluster in the pitch histogram; drop isolated clusters an octave or more below it
   - **Voice type Low / High:** fixed pitch floor (Low: A♯2 ≈ 117 Hz, High: E3 ≈ 165 Hz)
   - *(backing only)* also drop frames where the "vocal" pitch matches the backing's bass or lead note at that moment **and** the vocal is weak (likely leakage)
7. **Segment notes** — group stable frames into notes ≥ 120 ms; measure each note on its core (middle 20–85%) to ignore scoops and releases. Drop notes outside the main range (octave errors).
8. **Score** — see §6. Pitch is measured against the music's tuning, not A440.
9. **Write result** — scores, metrics, chart data, problem moments, coaching tips, and *(backing only)* the alignment report.

### 5.3 Backing-track alignment (step 2)

Goal: make the backing line up with the music inside the recording, and catch uploads that don't match.

| Check | How | Outcome |
|---|---|---|
| **Offset** | Cross-correlate onset-strength envelopes of recording and backing; refine to ~1 ms on the waveform | Backing shifted so time 0 matches the recording. Handles silence before the music, trimmed intros, and recordings that start late |
| **Match** | Correlation peak strength vs. average | Below threshold → warn "Backing track doesn't match this recording" and fall back to the recording-only path |
| **Key shift** | Compare chroma of backing vs separated instrumental at 0…±6 semitones | If shifted (e.g. key changed in a karaoke app): transpose the backing analysis by that amount and show "Backing track was 2 semitones lower than your recording; adjusted" |
| **Speed / drift** | Re-measure offset in 30-s windows along the song | Drift > 50 ms → warn "Backing track speed differs from your recording"; use the backing only for tuning/key, not for timing or bleed removal |
| **Length** | Compare durations after offset | Recording longer than backing → sections without backing use the separated instrumental |

**Alignment report** (shown on the results page under "Backing track"): offset, match quality (Good / Fair / Not matched), key shift, drift, and which features used the backing.

### 5.4 What the backing track improves

| | Recording only | With backing track |
|---|---|---|
| Tuning, key, chords | From separated music (some voice leakage) | From clean backing |
| Removing bass bleed | Guess by pitch range | Checked against the actual bass/lead notes |
| Timing confidence | Usually Low–Medium | Medium–High |
| Player | Mix / Voice / Music (separated) | Adds Backing (original) |
| Processing time | — | +5–10 s for alignment and analysis |

### 5.5 Not in v1: subtracting the backing to get the voice

Subtracting the aligned backing from the recording only works when the recording contains the backing **bit-for-bit** (e.g. a karaoke app that mixes digitally). It fails with speakers + mic recordings, EQ, reverb, volume automation or MP3 compression, leaving lots of music in the "voice". v1 keeps model separation as the only method. Possible later: an experimental subtraction mode that runs only when alignment match quality is near perfect, compared against the model's output.

### 5.6 Job stages (shown on the processing screen)

| Stage | Recording only | With backing |
|---|---|---|
| `converting` | ✓ | ✓ |
| `aligning` | — | ✓ |
| `separating` | ✓ | ✓ |
| `analyzing_music` | ✓ | ✓ |
| `tracking_pitch` | ✓ | ✓ |
| `scoring` | ✓ | ✓ |
| `done` / `failed` | ✓ | ✓ |

---

## 6. Scoring model (v1)

All pitch measured in cents relative to the **backing track's tuning** (not A440), since that's what a listener hears.

| Category | Weight | Measures | 100 = | 0 = |
|---|---|---|---|---|
| Pitch accuracy | 40% | Mean abs cents off nearest note (duration-weighted) | ≤ 10 c | ≥ 40 c |
| Pitch stability | 20% | Wobble within long notes, vibrato removed | ≤ 8 c SD | ≥ 35 c SD |
| Key & harmony | 15% | % time on in-key notes + % time on notes in the current chord | ≥ 98% / 85% | ≤ 75% / 40% |
| Dynamics | 12.5% | Expressive range (12–25 dB ideal) + steady balance vs music | | |
| Vibrato | 12.5% | Rate 5–7 Hz, width 25–80 c, evenness | | |
| Timing (optional) | 0% default, 10% when on | How early/late you start notes vs the beat | ≤ 15 ms avg | ≥ random-guess level |

**Extra insight reported (not scored):** your own tuning reference vs the track's (e.g. "track is +38 c sharp, you sing at A440"), range, best/worst 30-s section.

**Baseline from first test (your 2026-11-24 take):** 65/100 — pitch 34, harmony 72, stability 95, dynamics 78, vibrato 91.

**Timing toggle:** off by default. The results page has an "Include timing in score" switch with this description:
*"Measures whether you start notes early or late compared to the beat. Leave it off for slow or free-flowing songs where singers often stretch the beat on purpose."*
- The backend always computes all categories, so the toggle recalculates the total in the browser, no reprocessing
- When on, timing gets 10% and the other weights scale down proportionally
- A beat-confidence label (High / Medium / Low) is shown next to it, from beat-tracking stability and tempo ambiguity; higher with a backing track
- The choice is remembered per take and as a global default

Weights and thresholds live in one config file so they're easy to tune later.

---

## 7. API

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/jobs` | Upload multipart: `recording` (required), `backing` (optional), `voice_type` (`auto`/`low`/`high`) → `{ id }` |
| `GET` | `/api/jobs` | List past jobs (id, name, date, status, score) |
| `GET` | `/api/jobs/{id}` | Status + stage + elapsed; full result when done |
| `GET` | `/api/jobs/{id}/audio/{kind}` | `original` / `vocals` / `instrumental` / `backing` (supports range requests for seeking) |
| `PATCH` | `/api/jobs/{id}` | Rename a take |
| `DELETE` | `/api/jobs/{id}` | Delete take and its files |

**Job stages:** `queued → converting → (aligning) → separating → analyzing_music → tracking_pitch → scoring → done | failed` (see §5.6)

### `result.json` shape (abridged)

```json
{
  "total": 64.6,
  "total_with_timing": 61.0,
  "timing": { "score": 29, "confidence": "low", "mean_abs_ms": 47.1, "mean_signed_ms": -18.3 },
  "scores": { "pitch_accuracy": 34, "pitch_stability": 95, "key_harmony": 72, "dynamics": 78, "vibrato": 91 },
  "metrics": { "mean_abs_cents": 29.8, "mean_signed_cents": -12.6, "key": "B major",
               "track_tuning_cents": 38, "range": ["A#2", "F#4"], "vibrato_hz": 5.6, "...": "..." },
  "chart": {
    "pitch": [[0.00, null], [0.02, 58.31], "..."],      // time s, MIDI (track-relative)
    "notes": [{ "start": 20.98, "end": 21.40, "target": 55, "name": "G3", "cents": -39 }],
    "vocal_envelope": [[0.0, -42.1], "..."]
  },
  "backing": { "used": true, "offset_ms": 2140, "match": "good", "key_shift": 0, "drift_ms": 12,
               "used_for": ["tuning", "key", "chords", "beats", "bleed_removal"] },
  "sections": [{ "start": 0, "end": 30, "mean_abs_cents": 29.2 }],
  "moments": [{ "time": 169.96, "dur": 0.82, "note": "B3", "type": "flat", "cents": -45 }],
  "tips": { "strengths": ["..."], "improve": ["..."] }
}
```

---

## 8. UI scope

### Screens

1. **Home / history**
   - Drop zone for the recording (MP3/WAV/M4A), plus an optional second slot for the backing track
   - Voice type: Auto / Low / High
   - List of past takes: name, date, total score, mini sparkline of score over time
2. **Processing**
   - Stage checklist with live elapsed time; cancel button
3. **Results** (the main screen)
   - Total score, animated on first load
   - Category breakdown with one-line explanation each
   - "Include timing in score" toggle with description and confidence label
   - **Pitch chart (hero element):** piano-roll lanes for the song's notes, your pitch line colored by accuracy (in tune / slightly off / off), playhead following audio, click to seek, scroll/zoom, auto-follow during playback
   - Player: play/pause, scrub, switch between **full mix / your voice only / music only** without losing position
   - Problem moments list → click jumps the player to 1 s before the moment
   - Section strip: song timeline colored by accuracy per 30 s
   - Coaching tips: what went well / what to work on
4. **Compare (v1.1)** — two takes side by side, score deltas

### Design direction: "Control room" (confirmed)

The feel of a mixing studio after hours: lit gear on dark panels, where the readouts are the decoration.

- **Hero:** the pitch chart, drawn as a lit piano roll over a faint spectrogram of your voice
- **Score:** an analog VU-style needle meter that swings to your total on first load (the one animated moment)
- **Color carries meaning:** in tune = amber lamp glow, **flat = blue, sharp = rose**, so the chart reads at a glance which way you drift
- **Palette:** console slate `#1A2030` (background), panel `#252D3F`, lamp amber `#F2B33D`, flat blue `#5AA9E6`, sharp rose `#E8577A`, label white `#ECE8DF`
- **Type:** one family, Archivo (variable width): expanded for the score and headings like engraved gear labels, normal width for body and data
- **Restraint:** no cards-everywhere layout; panels only where they group real controls (player, stem switch)

Alternatives considered: *Spectrogram night* (magma colormap throughout; striking but hard to read text on), *Sheet music* (staff lines, ink on paper; familiar but less suited to showing cents off).

---

## 9. Milestones

Dates and day-by-day tasks: see `vocal-scorer-schedule.md` (v1 target Tue 5 Jan 2027, v1.5 Wed 6 Jan 2027).

| # | Deliverable | Est. |
|---|---|---|
| M1 | Backend: pipeline refactored from test script, job API, CLI fallback (`python score.py song.mp3`) | 1–2 days |
| M2 | Frontend: upload, processing, results with score + categories + moments | 2–3 days |
| M3 | Pitch chart with synced playback + stem switching | 2–3 days |
| M4 | History + score trend, rename/delete | 1 day |
| M5 | Polish: errors, empty states, reduced motion, `start.bat` / `dev.bat`, setup script, README | 1 day |
| v1.5 | Tauri wrap in dev mode: native window, Explorer drag-and-drop, notifications | ~1 day |
| v1.1 | Compare two takes; settings page (voice type, weights) | later |

---

## 10. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Separation leaks bass/guitar into vocal | Wrong low notes, unfair penalties | Pitch floor (A♯2 default, setting per voice type); only score confident frames |
| `onnxruntime-gpu` / CUDA version mismatch on Windows | Falls back to slow CPU | Setup script checks provider; UI shows "GPU" or "CPU" badge |
| Notes ~50 c off are ambiguous (which note was intended?) | Mislabelled problem notes | Label as "between B and C" when 40–50 c |
| Detuned karaoke tracks | Singer looks flat | Score against track tuning; report the offset clearly |
| Score doesn't "feel" right | Low trust | Thresholds in config; calibrate with more of your takes |
| Large WAV stems (~35 MB each) | Disk use | Store stems as 192 kbps MP3 for playback; delete option |
| PyInstaller bundle with CUDA is huge / fragile (phase 2) | Hard to package the desktop app | Keep v1/v1.5 on the local Python env; package only in phase 2; CPU-only build as a fallback |

---

## 11. Decisions (2026-12-10)

| Question | Decision |
|---|---|
| Input formats | MP3, WAV and M4A all supported (FFmpeg decodes all three) |
| Voice types | All voices; auto-detect by default with Low/High override |
| Recording in app | Phase 2. v1 is upload only, with the backing track as an optional second upload |
| Timing | Optional in the score: toggle, off by default, with description and confidence label |
| UI language | English for v1; Thai and others in phase 2 |
| Design | "Control room" direction (confirmed for now) |
| Frontend stack | Vite + React + TypeScript + Tailwind, served by FastAPI (not Next.js) |
| Desktop app | Tauri: dev-mode wrap in v1.5, packaged installer in phase 2 |
| Repo | One repo: `/backend`, `/frontend`, `/src-tauri` (v1.5), `start.bat` to run |

## 12. Phase 2 (later)

- In-app recording: play the backing track in headphones, record the mic, live pitch line while singing
- Packaged desktop app: Tauri installer with the Python backend as a sidecar
- Thai UI
- Compare takes side by side
