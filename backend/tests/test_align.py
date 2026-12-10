"""Backing-track alignment on synthetic music with known offsets."""
import numpy as np
import pytest

from app import settings
from app.pipeline import align

CFG = settings.config()
SR = CFG["analysis"]["sample_rate"]


def song(seconds: float, seed: int, semitones: int = 0) -> np.ndarray:
    """Piano-like notes at irregular times: plucked tones with decay."""
    rng = np.random.default_rng(seed)
    y = np.zeros(int(seconds * SR), dtype=np.float32)
    t = 0.2
    while t < seconds - 1:
        midi = rng.integers(55, 80) + semitones
        f = 440 * 2 ** ((midi - 69) / 12)
        n = int(rng.uniform(0.3, 0.9) * SR)
        tt = np.arange(n) / SR
        note = sum(0.4 / h * np.sin(2 * np.pi * f * h * tt) for h in range(1, 5)) * np.exp(-tt * 4)
        i = int(t * SR)
        y[i:i + n] += note[: len(y) - i].astype(np.float32)
        t += rng.uniform(0.15, 0.6)
    return y + np.random.default_rng(seed + 99).normal(0, 1e-3, len(y)).astype(np.float32)


@pytest.mark.parametrize("trim_s", [0.0, 3.25, 6.48])
def test_offset_when_recording_starts_inside_backing(trim_s):
    back = song(60, seed=1)
    rec = back[int(trim_s * SR):].copy() * 0.8  # recording starts trim_s into the backing
    res = align.align(rec, back, CFG)
    assert res.match == "good"
    assert res.offset_s == pytest.approx(trim_s, abs=0.002)
    assert res.drift_ms < 5
    assert "beats" in res.use_for


def test_offset_when_recording_has_silence_first():
    back = song(60, seed=2)
    rec = np.concatenate([np.zeros(int(2.0 * SR), np.float32), back])  # 2 s of silence before the music
    res = align.align(rec, back, CFG)
    assert res.offset_s == pytest.approx(-2.0, abs=0.002)
    assert np.allclose(res.aligned[int(2.0 * SR) + 100: int(2.0 * SR) + 200], back[100:200])


def test_wrong_backing_is_rejected():
    res = align.align(song(60, seed=3), song(60, seed=4), CFG)
    assert res.match == "none"
    assert not res.use_for
    assert res.warnings


def test_transposed_music_is_detected():
    back = song(60, seed=5)
    rec_music = song(60, seed=5, semitones=2)  # same timing, 2 semitones higher
    res = align.align(rec_music, back, CFG)
    assert res.match in ("good", "fair")
    align.check_key_shift(res, rec_music, CFG)
    assert res.key_shift == 2
