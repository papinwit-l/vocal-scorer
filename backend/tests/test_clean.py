"""Two-level voicing gate (clean._confident_frames, docs/scoring.md "Detection").

A confident frame, or a held steady pitch, starts a stretch; neighbours join while they
are fairly confident and the pitch moves smoothly. Junk (isolated or jumping) must stay out.
"""
import numpy as np

from app import settings
from app.pipeline import clean
from app.pipeline.core import PitchTrack

P = settings.config()["analysis"]["pitch"]


def track(midi: list[float], prob: list[float]) -> PitchTrack:
    midi_a = np.array(midi, dtype=float)
    n = len(midi_a)
    f0 = 440 * 2 ** ((midi_a - 69) / 12)
    return PitchTrack(times=np.arange(n) * 0.0116, f0=f0, voiced=np.ones(n, bool), prob=np.array(prob),
                      rms_db=np.zeros(n), midi=np.full(n, np.nan), keep=np.zeros(n, bool))


def gate(t: PitchTrack) -> list[bool]:
    return clean._confident_frames(t, np.ones(len(t.f0), bool), P).tolist()


def test_unsure_frames_next_to_a_confident_one_are_kept():
    # one confident frame in the middle of a smooth, unsure stretch → whole stretch kept
    t = track([60.0, 60.1, 60.2, 60.1, 60.0, 59.9], [0.3, 0.3, 0.8, 0.3, 0.3, 0.3])
    assert gate(t) == [True] * 6


def test_unsure_stretch_without_a_confident_frame_is_dropped():
    t = track([60.0, 60.1, 60.2, 60.1], [0.3, 0.4, 0.5, 0.3])
    assert gate(t) == [False] * 4


def test_a_pitch_jump_stops_growing():
    # confident at 60, then an unsure jump to 67: the jump starts its own (unconfident) stretch
    t = track([60.0, 60.1, 67.0, 67.1], [0.8, 0.3, 0.3, 0.3])
    assert gate(t) == [True, True, False, False]


def test_frames_below_the_lower_level_are_never_kept():
    t = track([60.0, 60.0, 60.0, 60.0], [0.8, 0.05, 0.3, 0.8])
    assert gate(t) == [True, False, True, True]


def test_held_deep_tone_with_low_confidence_is_kept():
    # Deep tones (G2 here) often get pYIN prob 0.01–0.3; a steady held pitch still counts.
    rng = np.random.default_rng(0)
    n = 60  # ~0.7 s
    t = track(list(43.0 + rng.normal(0, 0.1, n)), list(rng.uniform(0.01, 0.2, n)))
    assert all(gate(t))


def test_unsure_wandering_pitch_is_dropped():
    # Breath / noise: low confidence and the pitch scatters instead of holding.
    rng = np.random.default_rng(1)
    n = 60
    t = track(list(50 + rng.uniform(-6, 6, n)), list(rng.uniform(0.01, 0.2, n)))
    assert not any(gate(t))
