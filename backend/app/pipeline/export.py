"""Chart data for the UI (downsampled pitch line, notes, loudness envelope)."""
import numpy as np

from .core import Note, PitchTrack
from .scoring import note_name


def chart(track: PitchTrack, notes: list[Note], cfg: dict) -> dict:
    step_s = cfg["export"]["chart_step_seconds"]
    t = track.times
    hop_s = float(t[1] - t[0]) if len(t) > 1 else 0.0116
    k = max(1, int(round(step_s / hop_s)))
    pitch, env = [], []
    for q in range(0, len(t), k):
        seg = track.midi[q:q + k]
        seg = seg[~np.isnan(seg)]
        pitch.append([round(float(t[q]), 2), round(float(np.median(seg)), 2) if len(seg) else None])
        env.append([round(float(t[q]), 2), round(float(np.max(track.rms_db[q:q + k])), 1)])
    return {
        "pitch": pitch,  # [time s, MIDI relative to the track's tuning]
        "notes": [{"start": round(x.start, 2), "end": round(x.end, 2), "target": x.target,
                   "name": note_name(x.target), "cents": round(x.cents)} for x in notes],
        "vocal_envelope": env,  # [time s, dB]
    }
