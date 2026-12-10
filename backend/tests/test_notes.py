"""Synthetic tones with known pitch offsets → the pipeline must measure them correctly."""
import numpy as np
import pytest

from app import settings
from app.pipeline import clean, notes, pitch
from app.pipeline.core import Music

CFG = settings.config()
SR = CFG["analysis"]["sample_rate"]


def tone(midi: float, seconds: float, vibrato_cents: float = 0.0, vibrato_hz: float = 5.5) -> np.ndarray:
    """A voice-like tone (fundamental + harmonics) at a fractional MIDI pitch."""
    t = np.arange(int(seconds * SR)) / SR
    cents = vibrato_cents * np.sin(2 * np.pi * vibrato_hz * t)
    f = 440 * 2 ** ((midi - 69 + cents / 100) / 12)
    phase = 2 * np.pi * np.cumsum(f) / SR
    y = sum(0.5 / h * np.sin(h * phase) for h in range(1, 6))
    env = np.minimum(1, np.minimum(t / 0.05, (seconds - t) / 0.05))
    return (0.3 * y * env).astype(np.float32)


def fake_music(n_frames: int, tuning_cents: float = 0.0) -> Music:
    return Music(tuning_cents=tuning_cents, tuning_source="test", key=0, mode="major",
                 scale_pcs={0, 2, 4, 5, 7, 9, 11}, chroma=np.ones((12, n_frames)), tempo=120.0,
                 beats=np.arange(0, 10, 0.5), beat_confidence="high", source="test")


def measure(y: np.ndarray, tuning_cents: float = 0.0):
    track = pitch.track(y, CFG)
    clean.clean(track, fake_music(len(track.f0), tuning_cents), "auto", CFG)
    return notes.segment(track, CFG)


@pytest.mark.parametrize("offset", [-30, -10, 0, 15, 25])
def test_note_offset_is_measured(offset):
    gap = np.zeros(int(0.3 * SR), dtype=np.float32)
    y = np.concatenate([tone(69 + offset / 100, 1.0), gap, tone(64 + offset / 100, 1.0), gap])
    ns = measure(y)
    assert [n.target for n in ns] == [69, 64]
    for n in ns:
        assert n.cents == pytest.approx(offset, abs=4)


def test_track_tuning_is_removed():
    # Singer exactly in tune with a band tuned +38 cents → 0 cents off.
    y = tone(60 + 0.38, 1.5)
    (n,) = measure(y, tuning_cents=38)
    assert n.target == 60
    assert n.cents == pytest.approx(0, abs=4)


def test_vibrato_note_centre_is_stable():
    y = tone(67, 2.0, vibrato_cents=40)
    (n,) = measure(y)
    assert n.target == 67
    assert n.cents == pytest.approx(0, abs=6)


def test_melodic_leap_is_not_removed_as_bleed():
    # A real octave-and-a-bit leap must survive the bleed filter.
    gap = np.zeros(int(0.2 * SR), dtype=np.float32)
    y = np.concatenate([tone(69, 1.5), gap, tone(57, 1.5), gap, tone(69, 1.5)])
    assert [n.target for n in measure(y)] == [69, 57, 69]


def test_small_low_cluster_is_removed_as_bleed():
    # Mostly A4 singing plus a short, quiet low "bass" cluster 2 octaves down → bass removed.
    gap = np.zeros(int(0.2 * SR), dtype=np.float32)
    voice = [tone(69 + (k % 3), 1.0) for k in range(6)]
    bass = tone(45, 0.5)
    y = np.concatenate([*voice[:3], gap, bass, gap, *voice[3:]])
    assert 45 not in [n.target for n in measure(y)]


def contour(segments: list[tuple[float, float]], vibrato_cents: float = 0.0, vibrato_hz: float = 5.5) -> np.ndarray:
    """One continuous voice (no gaps) through several held pitches: [(midi, seconds), …]."""
    midi = np.concatenate([np.full(int(s * SR), m, dtype=float) for m, s in segments])
    t = np.arange(len(midi)) / SR
    cents = vibrato_cents * np.sin(2 * np.pi * vibrato_hz * t)
    f = 440 * 2 ** ((midi - 69 + cents / 100) / 12)
    phase = 2 * np.pi * np.cumsum(f) / SR
    y = sum(0.5 / h * np.sin(h * phase) for h in range(1, 6))
    env = np.minimum(1, np.minimum(t / 0.05, (t[-1] - t) / 0.05))
    return (0.3 * y * env).astype(np.float32)


@pytest.mark.parametrize(("width", "rate"), [(56, 5.7), (70, 5.5), (88, 6.2)])
def test_wide_vibrato_stays_one_note(width, rate):
    # Widths and rates measured on the baseline take's dropped notes (docs/scoring.md).
    y = tone(55, 1.5, vibrato_cents=width, vibrato_hz=rate)
    ns = measure(y)
    assert [n.target for n in ns] == [55]
    assert ns[0].end - ns[0].start > 1.2
    assert ns[0].cents == pytest.approx(0, abs=8)


def test_legato_semitone_step_is_two_notes():
    y = contour([(60, 0.7), (61, 0.7)])
    ns = measure(y)
    assert [n.target for n in ns] == [60, 61]
    assert ns[1].start == pytest.approx(0.7, abs=0.08)


def test_legato_step_with_vibrato_is_two_notes():
    y = contour([(60, 0.8), (62, 0.8)], vibrato_cents=50)
    assert [n.target for n in measure(y)] == [60, 62]


def test_deep_note_below_the_main_range_is_kept():
    # Mostly C4–E4, then one short low G3 (well under the 3rd percentile): still a note.
    gap = np.zeros(int(0.2 * SR), dtype=np.float32)
    parts = []
    for m in [60, 62, 64, 62, 60, 62, 64, 62, 60]:
        parts += [tone(m, 1.0), gap]
    parts += [tone(55, 0.3), gap]
    ns = measure(np.concatenate(parts))
    assert ns[-1].target == 55


def test_deep_e2_tone_is_a_note():
    (n,) = measure(tone(40, 1.5))
    assert n.target == 40


def glide(m0: float, m1: float, seconds: float) -> np.ndarray:
    """A voice-like tone sliding linearly from m0 to m1 (continuous phase)."""
    t = np.arange(int(seconds * SR)) / SR
    f = 440 * 2 ** ((m0 + (m1 - m0) * t / seconds - 69) / 12)
    phase = 2 * np.pi * np.cumsum(f) / SR
    y = sum(0.5 / h * np.sin(h * phase) for h in range(1, 6))
    env = np.minimum(1, (seconds - t) / 0.03)
    return (0.3 * y * env).astype(np.float32)


def split(y: np.ndarray):
    track = pitch.track(y, CFG)
    clean.clean(track, fake_music(len(track.f0)), "auto", CFG)
    hop = float(track.times[1] - track.times[0])
    return notes.split_tails(notes.segment(track, CFG), hop, CFG)


def test_release_fall_is_a_tail_not_a_note():
    gap = np.zeros(int(0.4 * SR), dtype=np.float32)
    y = np.concatenate([tone(67, 1.2), glide(67, 63, 0.25), gap])
    kept, tails = split(y)
    assert [n.target for n in kept] == [67]
    assert all(n.target < 67 for n in tails)


def test_short_held_grace_note_stays_a_note():
    gap = np.zeros(int(0.4 * SR), dtype=np.float32)
    y = np.concatenate([tone(67, 1.2), tone(65, 0.25), gap])
    kept, tails = split(y)
    assert [n.target for n in kept] == [67, 65]
    assert tails == []
