# Vocal Scorer — Project Scope

A local app that scores a singing recording (voice mixed with music) and shows where to improve.
Runs entirely on your own PC: Python does the audio work, a React web UI (Vite) shows the results. Later it gets wrapped as a desktop app with Tauri.

Status: v8 — three accuracy modes, Medium default (2026-12-10) · Target: single user, local only · UI language: English

---

## 1. Goal

Drop in a recording (MP3, WAV or M4A) of you singing over a backing track, optionally add the backing track itself, and get, within about a minute:

- An overall score (0–100) with a per-category breakdown
- A pitch chart of your voice against the song's notes, synced to playback
- A list of specific moments to work on, each clickable to jump there and listen
- A history of past takes so you can see if you're improving
- A choice of **accuracy mode** (Fast / Medium / Slow) trading speed for accuracy
- A **backing track maker**: turn an original song into a high-quality instrumental to record over in your own recording program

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
| Separation | `audio-separator` with two Roformer models: MelBand Roformer (Kim) for vocals, BS-Roformer ep_317 for the instrumental | Chosen by listening test on your PC, see §5.7 |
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

**Measured speed on your PC (3.5-min song, RTX 3060):** separation ~25 s (Fast), ~45 s (Medium, default) or ~3.5 min (Slow); Slow runs as Medium with a backing track (see §5.8). Backing maker ~5 min per song; analysis ~20–40 s. First-time model downloads: ~1.5 GB.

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
3. **Separate** — two passes, one specialist model per stem (§5.7):
   - **Vocals:** MelBand Roformer (Kim) → `vocals.wav`
   - **Instrumental:** BS-Roformer ep_317 (autocast) → `instrumental.wav`. **Skipped when a valid backing track is given**; the backing is used instead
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
| Processing time (Slow mode) | ~3 min separation (two models) | ~36 s separation (vocal model only) + 5–10 s alignment |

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

### 5.7 Separation models (benchmarked 2026-12-10)

Tested on the baseline take (3 min 31 s, MP3) on your RTX 3060 (driver 591.74, PyTorch 2.14.1+cu130, ONNX Runtime GPU 1.32, audio-separator 0.49.1). Quality is by ear, relative to the best result.

| Model | Settings | Separation | Instrumental | Vocals |
|---|---|---|---|---|
| UVR-MDX-NET-Voc_FT (ONNX) | default | 22 s | Lots of voice left | OK |
| BS-Roformer ep_317 | default (fp32) | 305 s | **Best** | Very good |
| **BS-Roformer ep_317** | **autocast** | **137 s** | **~10–15% below best** | Very good |
| BS-Roformer ep_317 | overlap 2 | 148 s | Clearly worse | Slightly worse |
| BS-Roformer ep_317 | overlap 2 + autocast | 77 s | 35–50% worse | 10–20% worse |
| **MelBand Roformer (Kim) vocals** | default | **36 s** | "Other" stem weaker | **Best (3–5% above ep_317)** |

**Findings**
- Lowering overlap is what hurts quality; autocast (half precision) halves the time with little loss.
- Peak GPU memory is ~1.6 GB, so other apps on the GPU aren't a constraint.
- Vocal specialist and instrumental specialist each win their own stem, so v1 uses both.

**Decision:** vocal specialist and instrumental specialist, combined into four accuracy modes (§5.8). Full-quality BS-Roformer ep_317 is reserved for the backing track maker (§5.9).

To try later: autocast on the vocal model; a karaoke model to split lead from backing vocals; a de-reverb pass before pitch tracking.

### 5.8 Accuracy modes

Chosen per take on the upload screen. Slow only improves the **music analysis** (tuning, key, beat); the vocal stem is the same for Medium and Slow.

| Mode | Vocals | Music analysis from | Time (3.5-min song, RTX 3060) | With a backing track |
|---|---|---|---|---|
| **Fast**, lower accuracy | UVR-MDX-NET-Voc_FT | MDX instrumental (leaky) | ~25 s | ~25 s |
| **Medium**, good accuracy *(default)* | MelBand Roformer (Kim) | Kim's "other" stem | ~45 s | ~45 s |
| **Slow**, high accuracy | MelBand Roformer (Kim) | BS-Roformer ep_317 + autocast | ~3.5 min | same as Medium |

- **Why Medium is the default:** on the baseline take, Medium, Slow and the dropped Very slow mode gave **identical** scores (60.1); Slow costs ~4× the time. Fast is slightly flattering because its instrumental still contains voice (docs/scoring.md).
- **Very slow** (Kim + ep_317 full quality) was **dropped** as a scoring mode on 2026-12-10. Full-quality ep_317 is used by the backing track maker (§5.9).
- **UI:** the picker shows each mode with a time estimate from the song's length (e.g. "Slow · ~3.5 min"). With a backing track attached, Slow shows "same as Medium with a backing track" and the job runs the Medium path.
- **No CUDA GPU:** only Fast is offered.
- **Always:** the track's tuning is estimated from moments where the vocal stem is silent; the key is chosen from music fit + melody fit.
- The mode used is stored in `result.json` and shown on the results page, so scores from different modes aren't compared blindly.

**`config.yaml`**

```yaml
modes:
  default: medium
  fast:
    vocals:       { model: UVR-MDX-NET-Voc_FT.onnx }
    instrumental: from_vocals_model        # the model's second stem
  medium:
    vocals:       { model: vocals_mel_band_roformer.ckpt }
    instrumental: from_vocals_model
  slow:
    vocals:       { model: vocals_mel_band_roformer.ckpt }
    instrumental: { model: model_bs_roformer_ep_317_sdr_12.9755.ckpt, autocast: true }
backing_replaces_instrumental: true        # with a backing track, Slow runs the Medium path

backing_maker:
  model: model_bs_roformer_ep_317_sdr_12.9755.ckpt
  autocast: false                          # full quality
  overlap: null                            # model default
  keep_original_vocal: true
  formats: [wav, mp3]
```

### 5.9 Backing track maker

Turns an original song into an instrumental you can sing over in your own recording program (or upload later as the backing track when scoring).

1. **Upload** the original song (MP3 / WAV / M4A).
2. **Separate** with BS-Roformer ep_317 at full quality (~305 s for a 3.5-min song; best instrumental in §5.7).
3. **Save** to the backing library:
   - **Instrumental** as WAV (original sample rate, 24-bit) and MP3 (320 kbps)
   - **Original vocal** stem, kept for a future "score against the original melody" feature
   - Song name, length, detected key and tempo
4. **Use it:**
   - Download WAV/MP3 for your recording program
   - Pick it from the library as the backing track when scoring a take (no re-upload; triggers the fast, accurate backing path)

**Later options:** keep backing vocals (karaoke model removes only the lead singer); change key ±semitones; try dedicated instrumental models or an average of two models for even cleaner results.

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
| `POST` | `/api/jobs` | Upload multipart: `recording` (required), `backing` file (optional; `backing_id` from the library comes with M4b), `mode` (`fast`/`medium`/`slow`, default from config), `voice_type` (`auto`/`low`/`high`), `name` (optional) → `201 { id }`. 415 for unsupported files, 413 over 300 MB |
| `GET` | `/api/jobs` | List past jobs (id, name, date, status, score) |
| `GET` | `/api/jobs/{id}` | Status, stage + detail, stage events with times, elapsed, queue position, available audio; full `result` when done |
| `GET` | `/api/jobs/{id}/audio/{kind}` | `original` / `vocals` / `instrumental` / `backing` (aligned to the recording); range requests for seeking; `?download=true` for a file download |
| `PATCH` | `/api/jobs/{id}` | Rename a take |
| `POST` | `/api/jobs/{id}/cancel` | Cancel a queued take now, or a running one at its next stage |
| `DELETE` | `/api/jobs/{id}` | Delete take and its files (409 while running: cancel first) |
| `POST` | `/api/backings` | Upload an original song → backing-maker job `{ id }` |
| `GET` | `/api/backings` | Backing library: name, length, key, tempo, status |
| `GET` | `/api/backings/{id}` | Status + stage; details when done |
| `GET` | `/api/backings/{id}/audio/{kind}` | `instrumental` / `vocal` / `original`, `?format=wav\|mp3`, `?download=1` |
| `PATCH` / `DELETE` | `/api/backings/{id}` | Rename / delete |
| `GET` | `/api/system/modes` | Modes for this PC (GPU or CPU), default mode, labels, and seconds of processing per second of audio for estimates (`null` when a mode isn't available) |

**Job stages:** `queued → converting → (aligning) → separating → analyzing_music → tracking_pitch → scoring → done | failed | cancelled` (see §5.6)

**Jobs:** one background worker runs one take at a time (GPU memory). Each take is a folder `data/jobs/<id>/` with `status.json` (written atomically) and, when done, `result.json` plus playback MP3s. On restart, queued takes are resumed and interrupted ones are marked failed.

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
   - Accuracy mode: Fast / Medium (default) / Slow, with time estimates
   - Backing track: upload a file **or** pick one from the backing library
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
4. **Backing track maker**
   - Drop zone for the original song; processing view (same stage checklist)
   - Library list: name, length, key, tempo; play, download WAV/MP3, rename, delete
   - "Use for scoring" shortcut that opens the upload screen with this backing selected
5. **Compare (v1.1)** — two takes side by side, score deltas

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

Dates and day-by-day tasks: see `vocal-scorer-schedule.md` (v1 target Thu 7 Jan 2027, v1.5 Fri 8 Jan 2027).

| # | Deliverable | Est. |
|---|---|---|
| M1 | Backend: pipeline with accuracy modes, job API, CLI (`python score.py song.mp3 --mode medium`), mode validation on the baseline take (done: Very slow dropped) | 2 days |
| M2 | Frontend: upload, processing, results with score + categories + moments | 2–3 days |
| M3 | Pitch chart with synced playback + stem switching | 2–3 days |
| M4 | History + score trend, rename/delete | 1 day |
| M4b | Backing track maker: job type, library, downloads, pick-as-backing in upload | 2 days |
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
| Roformer models are large (639 MB + 913 MB) | Slow first run | Download once on setup with a progress message; models kept in `backend/models/` |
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
| Accuracy modes | Fast (MDX) / **Medium (Kim, default)** / Slow (Kim + ep_317 autocast); Very slow dropped after the four-mode test (identical scores); backing track makes Slow = Medium |
| Backing track maker | In v1: BS-Roformer ep_317 full quality, WAV + MP3, original vocal kept for future reference scoring |
| Separation | Two specialist models: MelBand Roformer (Kim) for vocals, BS-Roformer ep_317 + autocast for instrumental; instrumental pass skipped with a backing track (§5.7) |
| Repo | One repo: `/backend`, `/frontend`, `/src-tauri` (v1.5), `start.bat` to run |

## 12. Phase 2 (later)

- In-app recording: play the backing track in headphones, record the mic, live pitch line while singing
- Packaged desktop app: Tauri installer with the Python backend as a sidecar
- Thai UI
- Compare takes side by side
- Score against the original melody, using the original vocal saved by the backing maker
- Backing maker options: keep backing vocals, change key
