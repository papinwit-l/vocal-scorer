"""Step 6: keep confident vocal frames and remove music bleed (scope §5.2 step 6)."""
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
    keep = track.voiced & (track.prob > p["min_voiced_prob"]) & loud & ~np.isnan(track.f0)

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
