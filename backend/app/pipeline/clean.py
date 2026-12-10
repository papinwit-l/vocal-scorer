"""Step 6: keep confident vocal frames and remove music bleed (scope §5.2 step 6)."""
import warnings

import numpy as np
import librosa

from .core import Music, PitchTrack

VOICE_TYPES = ("auto", "low", "high")


def _auto_floor(midi: np.ndarray, cfg: dict) -> float | None:
    """Find bleed below the voice: a small cluster separated from the main notes by an empty gap.

    Only cuts when the cluster is well below the singing and small, so real melodic leaps survive.
    """
    v = cfg["analysis"]["voice_type"]
    if len(midi) < 50:
        return None
    semis = np.round(midi).astype(int)
    lo, hi = semis.min(), semis.max()
    counts = np.bincount(semis - lo, minlength=hi - lo + 1)
    share = counts / counts.sum()
    median = float(np.median(midi))
    run = 0
    for s in range(int(round(median)) - lo, -1, -1):
        run = run + 1 if share[s] < v["auto_gap_share"] else 0
        if run >= v["auto_gap_semitones"]:
            # Continue down through the gap to the top of the low cluster (if any).
            top = next((q for q in range(s - 1, -1, -1) if share[q] >= v["auto_gap_share"]), None)
            if top is None:
                return None
            floor = float(lo + top + 0.5)  # just above the low cluster
            below = float(np.mean(midi < floor))
            if median - floor >= v["auto_min_distance_semitones"] and below <= v["auto_max_cluster_share"]:
                return floor
            return None
    return None


def _confident_frames(track: PitchTrack, loud: np.ndarray, p: dict) -> np.ndarray:
    """Two-level voicing gate (hysteresis).

    pYIN's voiced probability on a separated vocal stem sits around 0.4–0.5 most of the
    time (reverb, leftover music), so a single 0.6 cut drops most of the singing
    (docs/scoring.md). Here a frame above `min_voiced_prob` starts a stretch, and
    neighbouring loud, voiced frames join it while their probability is above
    `grow_voiced_prob` and the pitch moves less than `grow_max_step_semitones` per frame.
    A held, steady pitch can also start a stretch (`_steady_frames`), so deep tones with
    low pYIN confidence are kept. Stretches with neither are dropped: junk is isolated or jumps.
    """
    usable = track.voiced & loud & ~np.isnan(track.f0)
    seed = usable & (track.prob > p["min_voiced_prob"])
    if not usable.any():
        return seed
    midi = np.full(len(track.f0), np.nan)
    midi[usable] = librosa.hz_to_midi(track.f0[usable])
    # Held, steady pitch counts as singing whatever pYIN's confidence: deep and breathy
    # tones often sit at 0.01–0.3, but noise and breath don't hold a pitch.
    # Only near full level: leftover instruments in the stem (a piano note is steady too)
    # sit well below the singing, real deep notes don't.
    strong = usable & (track.rms_db > np.percentile(track.rms_db, 95) - p["steady_window_db"])
    steady = _steady_frames(midi, strong, track.times, p)
    seed = seed | steady
    grow = (usable & (track.prob > p["grow_voiced_prob"])) | steady
    # A new stretch starts wherever a frame can't join its predecessor.
    step = np.abs(np.diff(midi, prepend=np.nan))
    joins = grow & np.concatenate([[False], grow[:-1]]) & (step < p["grow_max_step_semitones"])
    stretch = np.cumsum(grow & ~joins)
    has_seed = np.zeros(stretch.max() + 1, dtype=bool)
    has_seed[stretch[seed]] = True
    return grow & has_seed[stretch]


def _steady_frames(midi: np.ndarray, usable: np.ndarray, times: np.ndarray, p: dict) -> np.ndarray:
    """Frames inside a held pitch: `steady_seconds` of unbroken usable frames whose
    (lightly median-filtered) pitch stays within `steady_range_semitones`."""
    hop = float(times[1] - times[0]) if len(times) > 1 else 0.0116
    win = max(3, round(p["steady_seconds"] / hop))
    out = np.zeros(len(midi), dtype=bool)
    if len(midi) < win:
        return out
    # 5-frame median to ignore single-frame jitter, only inside usable runs.
    pad = np.pad(np.where(usable, midi, np.nan), 2, constant_values=np.nan)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        med = np.nanmedian(np.lib.stride_tricks.sliding_window_view(pad, 5), axis=1)
    med[~usable] = np.nan
    win_view = np.lib.stride_tricks.sliding_window_view(med, win)
    full = np.lib.stride_tricks.sliding_window_view(usable, win).all(axis=1)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        spread = np.nanmax(win_view, axis=1) - np.nanmin(win_view, axis=1)
    starts = np.flatnonzero(full & (spread < p["steady_range_semitones"]))
    for k in starts:
        out[k:k + win] = True
    return out


def clean(track: PitchTrack, music: Music, voice_type: str, cfg: dict,
          backing_db: np.ndarray | None = None) -> dict:
    """Fill track.keep and track.midi (tuned to the music). Returns a small report.

    backing_db: per-frame note energies of the aligned backing (rows MIDI 24..107, 0 dB = strongest note
    in that frame). When given, weak vocal frames whose pitch is a note the backing is playing loudly at
    that moment are treated as leaked music.
    """
    p = cfg["analysis"]["pitch"]
    v = cfg["analysis"]["voice_type"]
    loud = track.rms_db > (np.percentile(track.rms_db, 95) - p["loudness_window_db"])
    keep = _confident_frames(track, loud, p)

    raw_midi = np.full_like(track.f0, np.nan)
    raw_midi[keep] = librosa.hz_to_midi(track.f0[keep])

    if voice_type == "low":
        floor = v["low_floor_midi"]
    elif voice_type == "high":
        floor = v["high_floor_midi"]
    else:
        floor = _auto_floor(raw_midi[keep], cfg)

    dropped = 0
    if floor is not None:
        below = keep & (raw_midi < floor)
        dropped = int(below.sum())
        keep &= ~below

    backing_dropped = 0
    if backing_db is not None and keep.any():
        al = cfg["alignment"]
        weak = track.rms_db < np.percentile(track.rms_db[keep], al["bleed_vocal_percentile"])
        idx = np.round(np.nan_to_num(raw_midi, nan=0)).astype(int) - 24
        valid = keep & weak & (idx >= 0) & (idx < backing_db.shape[0])
        frames = np.nonzero(valid)[0]
        playing = backing_db[idx[frames], frames] >= al["bleed_note_db"]
        leaked = np.zeros_like(keep)
        leaked[frames[playing]] = True
        backing_dropped = int(leaked.sum())
        keep &= ~leaked

    track.keep = keep
    track.midi = np.where(keep, raw_midi - music.tuning_cents / 100, np.nan)
    return {"voice_type": voice_type, "pitch_floor_midi": None if floor is None else round(floor, 1),
            "bleed_frames_removed": dropped, "backing_bleed_frames_removed": backing_dropped,
            "frames_kept": int(keep.sum())}
