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
