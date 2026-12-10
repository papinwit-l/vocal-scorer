"""Step 7: split the cleaned pitch line into notes and measure each one."""
import numpy as np

from .core import Note, PitchTrack


def segment(track: PitchTrack, cfg: dict) -> list[Note]:
    n_cfg = cfg["analysis"]["notes"]
    midi, t = track.midi, track.times
    hop_s = float(t[1] - t[0]) if len(t) > 1 else 0.0116
    c0, c1 = n_cfg["core"]
    notes: list[Note] = []
    i, n = 0, len(midi)
    while i < n:
        if np.isnan(midi[i]):
            i += 1
            continue
        j = i
        seg = [midi[i]]
        while j + 1 < n and not np.isnan(midi[j + 1]) and abs(midi[j + 1] - np.median(seg[-8:])) < n_cfg["join_semitones"]:
            j += 1
            seg.append(midi[j])
        dur = (j - i + 1) * hop_s
        if dur >= n_cfg["min_duration"]:
            arr = np.array(seg)
            a, b = int(len(arr) * c0), max(int(len(arr) * c0) + 1, int(len(arr) * c1))
            core = arr[a:b]
            center = float(np.median(core))
            target = int(round(center))
            notes.append(Note(start=float(t[i]), end=float(t[i]) + dur, center=center, target=target,
                              cents=(center - target) * 100, i=i, j=j, core=core))
        i = j + 1

    # Drop octave errors / leftovers outside the main range
    if notes:
        lo_p, hi_p = n_cfg["range_percentiles"]
        valid = midi[~np.isnan(midi)]
        lo, hi = np.percentile(valid, lo_p), np.percentile(valid, hi_p)
        notes = [x for x in notes if lo - 1 <= x.center <= hi + 1]
    return notes
