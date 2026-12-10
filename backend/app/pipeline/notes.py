"""Step 7: split the cleaned pitch line into notes and measure each one."""
import numpy as np

from .core import Note, PitchTrack


def phrases(midi: np.ndarray, max_gap: int) -> list[tuple[int, int]]:
    """Stretches of singing [start, end] in which silent gaps are at most `max_gap` frames."""
    voiced = np.flatnonzero(~np.isnan(midi))
    if len(voiced) == 0:
        return []
    breaks = np.flatnonzero(np.diff(voiced) > max_gap + 1)
    starts = np.concatenate([[voiced[0]], voiced[breaks + 1]])
    ends = np.concatenate([voiced[breaks], [voiced[-1]]])
    return list(zip(starts.tolist(), ends.tolist()))


def smooth(midi: np.ndarray, frames: int, max_gap: int = 0) -> np.ndarray:
    """Centred moving average over voiced frames, within each phrase; silent frames stay NaN.

    A window of about one vibrato cycle averages the wobble out while a real
    step to another note stays where it happened (centred, so no lag).
    """
    out = np.full(len(midi), np.nan)
    half = max(0, frames // 2)
    for a, b in phrases(midi, max_gap):
        seg = midi[a:b + 1].astype(float)
        ok = ~np.isnan(seg)
        vsum = np.concatenate([[0.0], np.cumsum(np.where(ok, seg, 0.0))])
        vcnt = np.concatenate([[0], np.cumsum(ok)])
        idx = np.arange(len(seg))
        lo = np.maximum(0, idx - half)
        hi = np.minimum(len(seg), idx + half + 1)
        cnt = vcnt[hi] - vcnt[lo]
        avg = (vsum[hi] - vsum[lo]) / np.maximum(cnt, 1)
        out[a:b + 1] = np.where(ok, avg, np.nan)
    return out


def _fill_gaps(seg: np.ndarray) -> np.ndarray:
    """Straight-line fill of short silent gaps inside a note (keeps frames evenly spaced)."""
    ok = ~np.isnan(seg)
    if ok.all():
        return seg
    x = np.arange(len(seg))
    return np.interp(x, x[ok], seg[ok])


def segment(track: PitchTrack, cfg: dict) -> list[Note]:
    """Group frames into notes.

    Boundaries are decided on the smoothed line: a frame joins the current note
    while it stays within `join_semitones` of the note's settled centre (median
    of its last `center_seconds`). Short dropouts (up to `bridge_seconds`) inside
    a note are bridged, because the pitch tracker loses confidence at the
    extremes of a wide vibrato. A note's centre is the median of the smoothed
    line over its core; `core` keeps the raw pitch (short gaps filled in a
    straight line) so stability and vibrato are measured on it (scoring.py).
    """
    n_cfg = cfg["analysis"]["notes"]
    midi, t = track.midi, track.times
    hop_s = float(t[1] - t[0]) if len(t) > 1 else 0.0116
    max_gap = max(0, round(n_cfg["bridge_seconds"] / hop_s))
    sm = smooth(midi, max(1, round(n_cfg["smooth_seconds"] / hop_s)), max_gap)
    center_frames = max(1, round(n_cfg["center_seconds"] / hop_s))
    join = n_cfg["join_semitones"]
    c0, c1 = n_cfg["core"]

    notes: list[Note] = []
    i, n = 0, len(midi)
    while i < n:
        if np.isnan(sm[i]):
            i += 1
            continue
        j = i
        while True:
            k = j + 1  # next voiced frame, across a bridgeable gap
            while k < n and np.isnan(sm[k]) and k - j - 1 < max_gap:
                k += 1
            if k >= n or np.isnan(sm[k]):
                break
            centre = np.nanmedian(sm[max(i, k - center_frames):j + 1])
            if abs(sm[k] - centre) >= join:
                break
            j = k
        dur = (j - i + 1) * hop_s
        if dur >= n_cfg["min_duration"]:
            raw = midi[i:j + 1]
            arr = _fill_gaps(raw)
            a, b = int(len(arr) * c0), max(int(len(arr) * c0) + 1, int(len(arr) * c1))
            core = arr[a:b]
            # Centre on the cycle-averaged line: with a wide vibrato the tracker may keep only
            # the peaks, and a raw median would pick one of them (docs/scoring.md).
            center = float(np.nanmedian(sm[i:j + 1][a:b]))
            target = int(round(center))
            notes.append(Note(start=float(t[i]), end=float(t[i]) + dur, center=center, target=target,
                              cents=(center - target) * 100, i=i, j=j, core=core))
        i = j + 1

    # Drop octave errors / leftovers far outside the main range. Only real outliers: a fixed
    # margin below the low edge would always delete the singer's deepest notes.
    if notes:
        lo_p, hi_p = n_cfg["range_percentiles"]
        valid = midi[~np.isnan(midi)]
        lo, hi = np.percentile(valid, lo_p), np.percentile(valid, hi_p)
        margin = n_cfg["range_margin_semitones"]
        notes = [x for x in notes if lo - margin <= x.center <= hi + margin]
    return notes


def _slides(x: Note, hop: float, cfg: dict) -> bool:
    """The pitch keeps moving through the piece instead of holding (a fall, lift or scoop)."""
    core = x.core[~np.isnan(x.core)] if len(x.core) else x.core
    if len(core) < 3:
        return True
    slope = np.polyfit(np.arange(len(core)) * hop, core, 1)[0]
    return abs(slope) >= cfg["tail_min_slope"] or np.ptp(core) >= cfg["tail_min_span"]


def split_tails(notes: list[Note], hop: float, cfg: dict) -> tuple[list[Note], list[Note]]:
    """Separate release falls / lifts at phrase ends and scoops at phrase starts from notes.

    A tail is a short piece (< `tail_max_seconds`) attached (gap ≤ `tail_max_gap`) to a held
    note (≥ `tail_min_held`) on the phrase side, whose pitch slides rather than holds. It is
    phrasing, not a target note: kept out of scoring and drawn on the chart as pitch line only.
    A short note that holds its own pitch (a quick grace note) stays a note.
    """
    t_cfg = cfg["analysis"]["notes"]
    tail = np.zeros(len(notes), dtype=bool)

    def short_slide(k: int) -> bool:
        return notes[k].dur < t_cfg["tail_max_seconds"] and _slides(notes[k], hop, t_cfg)

    for k in range(1, len(notes)):
        # release: after a held note, nothing attached after it
        prev, x = notes[k - 1], notes[k]
        last = k == len(notes) - 1 or notes[k + 1].start - x.end > t_cfg["tail_max_gap"]
        if last and x.start - prev.end <= t_cfg["tail_max_gap"] and prev.dur >= t_cfg["tail_min_held"] \
                and short_slide(k):
            tail[k] = True
    for k in range(len(notes) - 1):
        # scoop: before a held note, nothing attached before it
        x, nxt = notes[k], notes[k + 1]
        first = k == 0 or x.start - notes[k - 1].end > t_cfg["tail_max_gap"]
        if first and nxt.start - x.end <= t_cfg["tail_max_gap"] and nxt.dur >= t_cfg["tail_min_held"] \
                and short_slide(k):
            tail[k] = True
    return [x for x, t in zip(notes, tail) if not t], [x for x, t in zip(notes, tail) if t]
