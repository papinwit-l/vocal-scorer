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
5. **Clean:** keep frames within 30 dB of the loudest 5% that pass a **two-level voicing gate** (voiced probability > 0.6, or a pitch held steady for 0.15 s near full level, starts a stretch; neighbours join while > 0.15 and the pitch moves < 1 semitone per frame); remove bleed (see below).
6. **Notes:** decide boundaries on the pitch averaged over ~0.2 s (one vibrato cycle), against the note's centre over its last 1 s; bridge dropouts ≤ 80 ms; notes ≥ 120 ms; centre = median of the averaged line over the core (middle 20–85%), stability and vibrato measured on the raw core. Short sliding pieces at phrase ends/starts (release falls, scoops) become **tails**: shown on the chart, not scored.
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
- Baseline for calibration and tests was 58.8 (pinned in `tests/test_baseline.py` from saved WAV stems); **since the detection fixes and the In key scale change it is 60.6** (see below).
- **In key is fragile:** MP3 encoding moved tuning by 1 c and In key by 4.8 points while dynamics and vibrato didn't change. Many notes sit near the in-key rounding edge; check that threshold first on calibration day.
- For experiments with `--stems-from`, keep WAV stems (`--keep-wav`) so results match the app.

---

## Detection fix (2026-12-11, branch `fix/detection`)

Found with the M3 pitch chart: **the whole vocal must be detected, not just parts of it**, and on the baseline take most of it wasn't.

### 1. Confidence gate dropped ~60% of the singing (main cause)
`clean.py` kept a frame only if pYIN's voiced probability was > 0.6. On a separated vocal stem pYIN's confidence sits around 0.4–0.5 most of the time (reverb, leftover music): of 145 s of loud, voiced singing only **54 s (37%)** passed, across the whole range (low notes under B2 only 12%; the G2–A2 phrase at 0:09 disappeared).

**Fix: two-level (hysteresis) gate** (`analysis.pitch.min_voiced_prob` 0.6 seeds, `grow_voiced_prob` 0.15, `grow_max_step_semitones` 1.0). A confident frame starts a stretch; neighbours join while above 0.15 and the pitch moves smoothly; stretches without a confident frame are dropped. Added frames move smoothly (median 11 c per frame vs 4 c), consistent with singing. Tests: `tests/test_clean.py`.

### 2. Note splitting lost wide vibrato and merged legato steps
`notes.py` joined a frame while it was within 0.7 semitone of the median of the last ~90 ms.
- Wide vibrato (±56–88 c at 5–6 Hz on the baseline take) crossed that every cycle; the pieces were < 120 ms and dropped (five held notes, 3.7 s). At ±88 c pYIN keeps only the vibrato peaks, so a raw-median centre was ~40 c off.
- A smooth legato step (C4 → C♯4) was followed by the running median and merged into one note.

**Fix:** boundaries on a centred 0.2 s average against the note's centre over its last 1 s; dropouts ≤ 80 ms bridged; centre from the averaged line; `core` keeps the raw pitch (gaps filled linearly). Tests in `tests/test_notes.py`: vibrato ±56/±70/±88 c → one note, legato semitone step with and without vibrato → two notes.

### 3. Stability measured part of each vibrato swing
For vibrato notes, stability was the spread of 150 ms block means; the vibrato cycle is ~180 ms, so wide vibrato looked unstable. **Fix (`scoring.py`):** average over whole cycles at each note's own vibrato rate.

### Results

**Baseline take** (saved WAV stems, Medium):

| | Before | Gate only | Gate + notes | + stability fix (**new baseline**) |
|---|---|---|---|---|
| Singing analyzed | 54 s | 87 s | 87 s | 87 s |
| Notes | 115 | 209 | 216 | 216 |
| Pitch outside notes | 50% | 32% | 13% | 13% |
| Vibrato measured | 7 notes, ±23 c | 14, ±25 c | 32, ±50 c | 32, ±50 c |
| Total | 58.8 | 52.9 | 51.0 | **53.9** |
| Pitch / Stability / In key / Dynamics / Vibrato | 38.0 / 88.1 / 47.8 / 63.3 / 87.4 | 42.3 / 75.9 / 14.8 / 68.2 / 80.4 | 48.0 / 61.9 / 0.0 / 68.2 / 87.5 | **48.0 / 76.3 / 0.0 / 68.2 / 87.5** |

The 0:09 low phrase and all five wide-vibrato notes are now detected. The remaining gap at 0:10.8–0:11.5 is 47–61 dB below the loudest singing in the vocal stem (a breath).

**Piano-cover take vs its subtraction reference** (reference rebuilt from `original.mp3` − aligned `backing_upload.wav`, piano suppressed 16 dB; separated = the job's stems; both with the backing):

| | Reference (clean vocal) | Separated stems | Gap |
|---|---|---|---|
| Before | 79.6 (98 s sung) | 78.5 (106 s) | 1.1 (In key 6.9) |
| After | 70.1 (140 s) | 69.5 (144 s) | **0.6** (every category within 1.3) |

- The separated stems agree with the clean reference **better** than before, and have **no pitch at all** in 0:00–0:28 (no singing), before or after: the gate adds singing, not piano.
- Scores drop even on the clean vocal: the extra ~42 s of singing is less accurate (mean 22 c off vs 19 c, 85% in key vs 93%). **The old scores were flattering because they measured mostly the confident, easier parts.**

### 4. Deep tones (follow-up, same day)
Reported from the chart: low, deep tones weren't detected. On the baseline take, of 6.2 s of loud singing below A2 **none** ended up in a note:
- **pYIN is unsure on deep voice.** A held G2 at 2:04 shows a clean harmonic series on ~100 Hz, but pYIN gives it 0.01–0.3, so no frame reaches the 0.6 seed and most fall under 0.15.
- **The range filter cut the bottom of the voice.** Notes below the 3rd percentile − 1 semitone were dropped as "octave errors", which always deletes the singer's lowest notes.

**Fix:**
- `clean.py`: a **held, steady pitch** also seeds a stretch, whatever pYIN's confidence. That means ≥ 0.15 s within 1 semitone (5-frame median), and only within 18 dB of the loudest singing (`steady_seconds`, `steady_range_semitones`, `steady_window_db`). The level limit keeps instrument leftovers out: a piano note is steady too.
- `notes.py`: range margin 1 → 7 semitones (`range_margin_semitones`). Octave errors are 12 off.
- `music.py`: the melody's key vote counts held notes only (≥ 0.3 s, `melody_min_note_seconds`). Slides chop into a note on every semitone and blur the histogram.

Seconds of loud singing that end up in notes, baseline take:

| | E2–G♯2 | A2–A♯2 | B2–C♯3 | D3–F♯3 | G3 and up |
|---|---|---|---|---|---|
| Loud singing | 6.2 | 7.1 | 13.2 | 32.3 | 86.5 |
| Before | **0.0** | 3.4 | 7.5 | 21.8 | 49.7 |
| After | **4.7** | 4.9 | 9.5 | 26.0 | 71.7 |

Checks:
- Of the frames the held-pitch rule adds, 91% extend phrases already detected, at median −6 dB (bleed would be quiet and scattered).
- On the piano take, the separated stem adds nothing in the 0:00–0:28 intro (no singing).
- The subtraction reference still has piano leftovers there; the level limit cut them from 261 to 69 chart points.
- What's left undetected is mostly < 0.1 s, or held at a quieter level.

**New baseline** (WAV stems, Medium):
- **55.2**: Pitch 49.0, Stability 75.9, In key 0.0, Dynamics 78.3, Vibrato 85.3.
- 121 s sung, 274 notes, 8% of pitch outside notes.

**Piano take:**
- Reference 69.2 (160 s sung), separated 67.0 (159 s).
- The gap is the intro leftovers in the reference, not the detector: after 0:28 the two agree on 98% of points to ½ semitone.

**Key is a near-tie on the baseline take.**
- Music fit: F♯ major 0.759 / D♯ minor 0.755 / B major 0.702.
- B major and D♯ minor differ by one note (E vs E♯), and the take sings both about equally (7.5 s / 7.2 s).
- With more of the singing detected, D♯ minor now wins by 0.009. In key reads 0.0 either way.
- The test accepts both; settle it on calibration day.

### 5. Release falls are phrasing, not notes; softer In key scale (same day)
With more of each note detected, the end of a phrase showed up as an extra short note: the **release fall** (or lift) as the singer lets go, and the **scoop** into the first note. They're ~0.2 s, off target, and were scored as pitch errors. Phrase-end slides counted as notes on the baseline take: original gate 3 → gate fix 9 → + deep tones 11.

**Fix (`notes.split_tails`):** a piece becomes a **tail** when all of these hold:
- it is shorter than 0.3 s;
- it is attached (gap ≤ 0.1 s) to a held note of ≥ 0.3 s, at the end of a phrase (release) or its start (scoop);
- its pitch slides (≥ 3 semitones/s, or moves ≥ 0.5 semitone within the piece).

Tails are left out of scoring and key detection. On the chart they appear as pitch line only, with no note bar. A short note that holds its own pitch (a grace note) stays a note. Tests: `tests/test_notes.py`, fall → tail, held grace note → note.

On the baseline take 27 pieces become tails. Score impact is small (≈ 2 s of 121): In key 67.5% → 67.3%, Pitch unchanged.

**In key scale softened** (`key_out_of_key_pct` worst 25 → 50): 0 now means half the singing is off the key, not a quarter. 67% in key read **0** although the take is audibly only partly off. The new value is provisional, to calibrate with 4–6 takes.

**New baseline:**
- **60.6**: Pitch 49.0, Stability 75.9, In key 36.0, Dynamics 78.3, Vibrato 85.3.
- 247 notes + 27 tails.

**Piano take:** reference 74.0, separated 72.3.

### Still open: In key scale (calibration day)
On the baseline take 68–69% of singing time is in key. The key is a near-tie between B major and D♯ minor (see "Deep tones" above); the out-of-key notes are clear notes, not ambiguous or very short ones (same share with those removed). The scale first mapped 98% → 100 and 75% → 0, so In key read 0.0. It now maps 50% → 0 (provisional), which gives 36. Re-check with 4–6 takes on calibration day.
