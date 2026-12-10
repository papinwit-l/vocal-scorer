# Scoring method and findings

How the pipeline measures singing, decisions made while building it, and the four-mode comparison.
Numbers that affect scores live in `backend/config.yaml`; this file explains them.

---

## Pipeline summary

1. **Decode** the recording to WAV 44.1 kHz stereo (FFmpeg). 10 s – 15 min.
2. **Separate** vocals and instrumental with the models for the chosen accuracy mode (scope §5.8).
3. **Analyze the music** (instrumental or backing):
   - **Tuning:** estimated only from moments where the vocal stem is silent (≥ 8 s of them), so leftover voice in the instrumental can't pull the reference toward the singer. Falls back to the whole track.
   - **Key:** Krumhansl profiles on the mean chroma. When several keys fit the music almost equally (within 0.03 correlation), the **notes actually sung** break the tie. The melody chooses only among keys the music already supports.
   - **Chroma** per frame for chord fit; **beats and tempo** with a confidence label.
4. **Track pitch** on the vocal stem (see below).
5. **Clean:** keep frames with voiced probability > 0.6 and within 30 dB of the loudest 5%; remove bleed (see below).
6. **Notes:** group stable frames (≤ 0.7 semitone jumps) into notes ≥ 120 ms; measure each on its core (middle 20–85%) to skip scoops and releases.
7. **Score** categories and totals (scope §6), moments to work on, 30-s sections, tips.

All pitch is measured in cents relative to the **track's tuning**, not A440.

---

## Findings during M1

### pYIN resolution must stay at its default (0.1 semitone)
A finer grid (0.02) makes pYIN's HMM lock onto a wrong low pitch (≈ MIDI 36–38) for the whole track once the audio contains a pause. Found with synthetic tones in `tests/test_notes.py`.

On the baseline take this artifact had been mistaken for **bass bleed at C2–C♯2**. Fixed by running pYIN at 0.1 and refining each frame with **YIN** (parabolic interpolation) wherever the two agree within half a semitone. Result on the baseline take:

| | Fine-grid pYIN | pYIN + YIN refinement |
|---|---|---|
| Notes found | 66 | 122 |
| Singing analyzed | 32 s | 55 s |
| Low "bleed" removed | 695 frames | none needed |
| Analysis time (CPU) | 47 s | 12 s |
| Total | 64.6 | 64.5 |

A tiny noise floor (~ −100 dBFS) is also added before tracking, as protection against all-zero samples in separated stems.

### Bleed filter must not cut real melodic leaps
The first version removed anything below an empty 3-semitone gap, which deleted the lower note of a real leap. Now a low cluster is removed only when it is **≥ 7 semitones below the median** of the singing **and ≤ 15% of the frames**. Tests cover both a real octave leap (kept) and a small low cluster (removed). Voice type Low / High still sets a fixed floor.

### Leaked voice in the instrumental inflated "harmony", "balance" and the key
Fast mode's MDX instrumental still contains the singer. Measured on the baseline take, the sung note's strength in the instrumental's chroma was **0.86 with MDX vs 0.24–0.25 with Roformer**. So the original "chord fit" check mostly asked whether the sung note was present in a track containing the singing.

| | Fast (MDX) | Medium (Kim) | Slow (ep_317) |
|---|---|---|---|
| Sung note's strength in instrumental chroma (median) | 0.86 | 0.25 | 0.24 |
| Notes passing chord fit (≥ 0.5 of strongest bin) | 82% | 33% | 38% |
| Best key from music alone | D♯m / F♯ / B (tied) | F♯ major | F♯ major |

Changes:
- **Chord fit removed from the score** (kept as `pct_chord_fit_info`). The category is now **In key**: share of notes in the song's key.
- **In key rounds notes after removing the singer's overall offset**, so a consistently flat singer isn't punished twice (pitch accuracy already covers that).
- **Key = music fit + 0.5 × melody fit** among keys within 0.10 of the best music fit. Melody uses offset-corrected notes. Baseline take: B major in every mode (melody fit 0.87 vs 0.46 for F♯ major).
- Dynamics "balance" is also leakage-sensitive (IQR 4.6 dB with MDX vs 7.5 dB with Roformer); its thresholds need recalibrating on clean stems (calibration day).

### Backing-track path (piano cover test, 2026-12-10)

Test pair: `piano-take.mp3` (vocal + piano, mixed in Audacity) and `piano-backing.wav` (the piano alone).

**Alignment.** Recording starts 6.483 s into the backing; match score 33.5 (calibrated: wrong song ≈ 5, 60-s excerpt ≈ 13, transposed take ≈ 15); drift 0.0 ms across 8 windows; key shift 0. Thresholds: good ≥ 15, fair ≥ 8.

**Reference vocal by subtraction.** Because the take was mixed digitally, subtracting the aligned backing suppresses the piano by ~23 dB (limited by MP3 encoding), giving a near-clean vocal to compare against.

| Run | Total | Pitch | Stability | In key | Dynamics | Vibrato | Notes |
|---|---|---|---|---|---|---|---|
| Reference (subtracted vocal) | 79.1 | 69.7 | 100 | 75.2 | 85.0 | 74.4 | 289 |
| Fast + backing, bleed removal OFF | **79.0** | 69.3 | 100 | 74.8 | 86.0 | 74.7 | 298 |
| Fast + backing, bleed removal ON (−6 dB) | 78.3 | 69.0 | 100 | 71.7 | 86.0 | 73.2 | 287 |

Music analysis from the backing: C major, tuning +4 c, 71 BPM, beat confidence **high**.

**Decisions**
- Separated stems + backing analysis match the reference within ~0.1 points: the backing path works.
- **Backing-note bleed removal is off by default** (`alignment.bleed_removal: false`). With piano in the vocal range it mostly removed real quiet singing that doubles the melody, moving scores away from the reference. Kept as an option for bass-heavy backings.
- Subtraction is a promising experimental mode for digitally mixed takes (scope §5.5).

### Known issue: timing doesn't measure rhythm yet
Even with a steady, high-confidence piano beat, note starts were 47.7 ms from the 16th-note grid on average versus 53 ms for random placement (mean signed +9.6 ms, so no systematic lateness). Likely cause: "note starts" from pitch segmentation include pitch changes inside legato words, which aren't rhythmic events. Fix later with syllable onsets detected on the vocal stem. Timing stays optional and off by default.

---

## Baseline take results

Take: 2026-11-24 01-59-19.mp3 (3:31, B major, track tuned +38 c, 62 BPM).

| Run | Separation | Total | Pitch | Stability | Key & harmony | Dynamics | Vibrato | Timing (opt.) |
|---|---|---|---|---|---|---|---|---|
| Original analysis (Dec 10) | MDX (Fast) | 64.6 | 34 | 95 | 72 | 78 | 91 | low conf. |
| M1 pipeline, reused MDX stems | MDX (Fast) | **64.5** | 39 | 90 | 68 | 78 | 87 | 11 (low conf.) |

### Four-mode comparison (RTX 3060, 2026-12-10, after the fixes above)

| Mode | Separation | Total | Pitch | Stability | In key | Dynamics | Vibrato | Track tuning | Key |
|---|---|---|---|---|---|---|---|---|---|
| Fast | 24 s | 61.4 | 39.0 | 90.0 | 47.4 | 77.8 | 87.4 | +38 c | B major |
| Medium | 41 s | 60.1 | 39.0 | 88.9 | 52.6 | 63.3 | 87.4 | +38 c | B major |
| Slow | 196 s | 60.1 | 39.0 | 88.9 | 52.6 | 63.3 | 87.4 | +38 c | B major |
| Very slow | 354 s | 60.1 | 39.0 | 88.9 | 52.6 | 63.3 | 87.4 | +38 c | B major |

**Findings**
- Slow and Very slow give **exactly** Medium's score at 5–9× the separation time. For scoring, the instrumental is only used for tuning, key and beat, and Kim's "other" stem already gets those right.
- Fast is slightly flattering (dynamics balance inflated by leakage) and its vocal stem differs a little (in key 85.9% vs 87.1%).
- The earlier "64.5–64.6" was inflated by the leakage-based harmony check; the honest score for the baseline take is **~60** (58.8 as the app scores it, see below).

**Decision (2026-12-10):** three scoring modes, **Fast / Medium / Slow**, with **Medium as the default**. Very slow is dropped (identical to Slow). Slow stays available in case other songs behave differently. Full-quality BS-Roformer ep_317 remains in the backing track maker.

### Baseline: 58.8, not 60.1 (2026-12-11)

The four-mode runs above reused the **MP3 playback stems** (`--stems-from` on a job folder). The app and a full CLI run analyze the **WAV stems** straight from separation. Same code, same separation, different input:

| Run | Vocal stem analyzed | Total | Pitch | Stability | In key | Dynamics | Vibrato | Track tuning | Frames kept |
|---|---|---|---|---|---|---|---|---|---|
| App / full CLI (Medium) | `vocals.wav` | **58.8** | 38.0 | 88.1 | 47.8 | 63.3 | 87.4 | +39 c | 4657 |
| `--stems-from` job folder | `vocals.mp3` | 60.1 | 39.0 | 88.9 | 52.6 | 63.3 | 87.4 | +38 c | 4654 |

- **Scoring is deterministic:** two full CLI runs gave identical results; the app matches the CLI.
- **Baseline for calibration and tests: 58.8** (pinned in `tests/test_baseline.py` from saved WAV stems).
- **In key is fragile:** MP3 encoding moved tuning by 1 c and In key by 4.8 points while dynamics and vibrato didn't change. Many notes sit near the in-key rounding edge; check that threshold first on calibration day.
- For experiments with `--stems-from`, keep WAV stems (`--keep-wav`) so results match the app.

---

## Open issue: detection misses most of the singing (2026-12-11, must fix)

Found with the M3 pitch chart on the baseline take. **Not acceptable: the whole vocal must be detected, not just parts of it.** Fix before calibration, on its own branch (`fix/detection`).

### 1. Confidence gate drops ~60% of the singing (main cause)
`clean.py` keeps a frame only if pYIN's voiced probability is > 0.6 (`analysis.pitch.min_voiced_prob`). On a separated vocal stem pYIN's confidence sits around 0.4–0.5 most of the time (reverb, leftover music), so:

| | Seconds |
|---|---|
| Loud (within 30 dB of the loudest) and voiced | 145.3 |
| Kept (probability > 0.6) | **54.1 (37%)** |

Similar across the whole range (B2–D4 and above: ~40% kept); low notes under B2 only 12% (e.g. the G2–A2 phrase at 0:09–0:11 disappears completely).

**Planned fix: two-level (hysteresis) gate.** A frame > 0.6 starts a stretch; neighbouring frames join while probability > a lower level and the pitch moves smoothly (< 1 semitone per frame). Junk is isolated or jumps, so it doesn't attach. First measurement on the baseline take:

| Rule | Kept | 0:08.5–0:12.5 |
|---|---|---|
| > 0.6 only (now) | 54 s | 55 frames |
| seed > 0.6, grow while > 0.3 | 75 s | 111 frames |
| seed > 0.6, grow while > 0.15 | 87 s (+60%) | 154 frames |

Added frames move smoothly (median 11 c per frame vs 4 c), consistent with singing.

### 2. Note splitting loses wide vibrato and merges legato steps
`notes.py` joins a frame while it is within 0.7 semitone of the median of the last ~90 ms.
- Wide vibrato (±56–88 c at 5–6 Hz, measured on the baseline take) crosses that limit every cycle; the pieces are < 120 ms and are dropped. Five held notes (0:28.9, 0:32.4, 0:43.7, 0:53.5, 1:00.6; 3.7 s) were missing. At ±88 c pYIN also keeps only the vibrato peaks, so a raw median centre is off by ~40 c.
- A smooth legato step (C4 → C♯4) is followed by the running median and merged into one note.

**Planned fix (prototyped and tested):** decide boundaries on a centred ~0.2 s average (one vibrato cycle) compared against the note's centre over its last 1 s; bridge dropouts ≤ 80 ms; centre = median of the averaged line over the core; `core` keeps the raw pitch (short gaps filled linearly) for stability/vibrato. New tests: vibrato ±56/±70/±88 c → one note; legato semitone step (with and without vibrato) → two notes. All 14 note tests pass. On the baseline take: 115 → 136 notes, unscored pitch 50% → 28%, vibrato measured on 18 notes (±31 c) instead of 7 (±23 c).

### 3. In key scale is too steep for the recovered notes
With fix 2 only, In key moves 86% → 75.5% of singing time (many recovered notes are F3/G3, outside the detected B major; the track is tuned +39 c, almost between semitones), and the 98% → 100 / 75% → 0 scale turns that into 47.8 → 2.2 (total 58.8 → 50.1). Check the scale, and the key/tuning for this take, together with fixes 1–2.

### Done when
- Baseline take: most of the loud, voiced singing is kept and drawn as notes; no audible sung phrase is missing from the chart.
- Piano-cover take: scores still agree with the subtraction reference (79.1, see "Backing-track path").
- `test_notes.py` (incl. the new cases) and `test_baseline.py` pass; baseline numbers and this file updated.
