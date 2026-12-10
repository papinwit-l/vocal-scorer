"""Step 2: line up an uploaded backing track with the recording (scope §5.3).

Offset: cross-correlate onset envelopes, then refine on the waveform.
Match:  correlation peak vs. its spread (calibrated: right backing ≈ 33, wrong song ≈ 5).
Drift:  re-measure the offset in windows along the song.
Key:    compare chroma of the backing with the separated instrumental at ±6 semitones (after separation).
"""
from dataclasses import dataclass, field

import librosa
import numpy as np
import scipy.signal as sg

from .core import PipelineError


@dataclass
class Alignment:
    offset_s: float                  # backing time = recording time + offset_s
    match: str                       # "good" / "fair" / "none"
    match_score: float
    drift_ms: float
    coverage: float                  # share of the recording that has backing audio
    key_shift: int = 0               # semitones the recording's music is above the backing
    key_shift_score: float = 0.0
    use_for: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    aligned: np.ndarray | None = None  # backing on the recording's timeline (analysis rate, mono)

    def report(self) -> dict:
        return {
            "used": bool(self.use_for), "offset_ms": round(self.offset_s * 1000, 1), "match": self.match,
            "match_score": round(self.match_score, 1), "drift_ms": round(self.drift_ms, 1),
            "coverage_pct": round(self.coverage * 100, 1), "key_shift": self.key_shift,
            "used_for": self.use_for, "warnings": self.warnings,
        }


def _onset(y: np.ndarray, sr: int, hop: int) -> np.ndarray:
    o = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    return (o - o.mean()) / (o.std() + 1e-9)


def _refine(rec: np.ndarray, back: np.ndarray, lag: int, start: int, length: int, search: int) -> int | None:
    """Sample-accurate lag near `lag` using a waveform window of the recording."""
    s0 = start + lag - search
    if s0 < 0 or s0 + length + 2 * search > len(back) or start + length > len(rec):
        return None
    c = sg.correlate(back[s0:s0 + length + 2 * search], rec[start:start + length], mode="valid", method="fft")
    return s0 + int(np.argmax(c)) - start


def align(rec: np.ndarray, back: np.ndarray, cfg: dict) -> Alignment:
    """rec, back: mono audio at the analysis sample rate."""
    a = cfg["analysis"]
    al = cfg["alignment"]
    sr, hop = a["sample_rate"], a["hop_length"]
    if len(back) < sr * 5:
        raise PipelineError("The backing track is shorter than 5 seconds.")

    o_rec, o_back = _onset(rec, sr, hop), _onset(back, sr, hop)
    xc = sg.correlate(o_back, o_rec, mode="full", method="fft")
    lags = np.arange(-len(o_rec) + 1, len(o_back))
    k = int(np.argmax(xc))
    score = float(xc[k] / (xc.std() + 1e-9))
    lag = int(lags[k]) * hop  # backing index = recording index + lag

    match = "good" if score >= al["good_score"] else "fair" if score >= al["fair_score"] else "none"
    res = Alignment(offset_s=lag / sr, match=match, match_score=score, drift_ms=0.0, coverage=0.0)
    if match == "none":
        res.warnings.append("The backing track doesn't match this recording, so it wasn't used.")
        return res

    # Sample-accurate offset from the middle of the recording, then drift along the song
    win, search = int(al["window_seconds"] * sr), hop * 3
    mid = max(0, len(rec) // 2 - win // 2)
    fine = _refine(rec, back, lag, mid, win, search)
    if fine is not None:
        lag = fine
    offsets = []
    for start in range(int(5 * sr), len(rec) - win, int(al["drift_step_seconds"] * sr)):
        f = _refine(rec, back, lag, start, win, int(al["drift_search_ms"] / 1000 * sr))
        if f is not None:
            offsets.append(f)
    drift = (max(offsets) - min(offsets)) / sr * 1000 if len(offsets) >= 2 else 0.0

    aligned = np.zeros_like(rec)
    lo, hi = max(0, -lag), min(len(rec), len(back) - lag)
    if hi > lo:
        aligned[lo:hi] = back[lo + lag:hi + lag]
    res.offset_s, res.drift_ms, res.aligned = lag / sr, float(drift), aligned
    res.coverage = max(0, hi - lo) / len(rec)

    if drift > al["max_drift_ms"]:
        res.use_for = ["tuning", "key"]
        res.warnings.append(f"The backing track drifts {drift:.0f} ms against your recording (different speed?), "
                            "so it's only used for tuning and key.")
    else:
        res.use_for = ["tuning", "key", "chords", "beats"]
        if al["bleed_removal"]:
            res.use_for.append("bleed_removal")
    if res.coverage < 0.9:
        res.warnings.append(f"The backing track covers {res.coverage * 100:.0f}% of your recording.")
    return res


def check_key_shift(res: Alignment, instrumental: np.ndarray, cfg: dict) -> None:
    """Detect a transposed backing (e.g. key changed in a karaoke app) against the separated music."""
    if res.aligned is None or not res.use_for:
        return
    sr = cfg["analysis"]["sample_rate"]
    cb = librosa.feature.chroma_cqt(y=res.aligned, sr=sr, hop_length=2048).mean(axis=1)
    ci = librosa.feature.chroma_cqt(y=instrumental[: len(res.aligned)], sr=sr, hop_length=2048).mean(axis=1)
    corr = {s: float(np.corrcoef(ci, np.roll(cb, s))[0, 1]) for s in range(-6, 7)}
    best = max(corr, key=corr.get)
    res.key_shift_score = corr[best]
    if best != 0 and corr[best] - corr[0] > cfg["alignment"]["key_shift_margin"]:
        res.key_shift = best
        direction = "higher" if best > 0 else "lower"
        res.warnings.append(f"Your recording's music is {abs(best)} semitone{'s' if abs(best) > 1 else ''} {direction} "
                            "than the backing track; adjusted.")


def backing_notes(res: Alignment, n_frames: int, cfg: dict) -> np.ndarray | None:
    """MIDI-bin energy of the aligned backing per pitch frame (dB, 0 = loudest in frame), for bleed removal."""
    if res.aligned is None or "bleed_removal" not in res.use_for:
        return None
    a = cfg["analysis"]
    C = np.abs(librosa.cqt(res.aligned, sr=a["sample_rate"], hop_length=a["hop_length"],
                           fmin=librosa.midi_to_hz(24), n_bins=84, bins_per_octave=12))
    db = librosa.amplitude_to_db(C, ref=np.max)
    db = db - db.max(axis=0, keepdims=True)  # per frame: 0 dB = strongest note
    if db.shape[1] < n_frames:
        db = np.pad(db, ((0, 0), (0, n_frames - db.shape[1])), constant_values=-120)
    return db[:, :n_frames]  # rows: MIDI 24..107
