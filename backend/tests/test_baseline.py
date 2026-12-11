"""Regression: the baseline take must keep scoring 60.6 (docs/scoring.md, "Baseline").

Reuses saved WAV stems, so it needs no GPU and takes ~15 s. Skipped when the
fixture files aren't there (they're large and git-ignored). To create them:

    cd backend
    .venv/Scripts/python score.py "../data/samples/2026-11-24 01-59-19.mp3" --mode medium --keep-wav
    # copy from the printed "Saved:" folder into tests/fixtures/baseline/:
    #   vocals.wav, instrumental.wav, and the take itself as take.mp3

If a change moves these numbers on purpose, update them here and in docs/scoring.md.
"""
from pathlib import Path

import pytest

from app.pipeline import run as pipeline

FIXTURE = Path(__file__).parent / "fixtures" / "baseline"
NEEDED = ("take.mp3", "vocals.wav", "instrumental.wav")

pytestmark = pytest.mark.skipif(
    not all((FIXTURE / f).exists() for f in NEEDED),
    reason="baseline fixtures missing (see this file's docstring)",
)


@pytest.fixture(scope="module")
def result(tmp_path_factory):
    out = tmp_path_factory.mktemp("baseline")
    return pipeline.run(FIXTURE / "take.mp3", out, stems_from=FIXTURE, progress=lambda *_: None)


def test_total(result):
    assert result["total"] == pytest.approx(60.6, abs=0.3)


def test_categories(result):
    expected = {"pitch_accuracy": 49.0, "pitch_stability": 75.9, "in_key": 36.0, "dynamics": 78.3, "vibrato": 85.3}
    for key, value in expected.items():
        assert result["scores"][key] == pytest.approx(value, abs=0.5), key


def test_music_analysis(result):
    # Near-tie: B major and D♯ minor differ by one note (E / E♯) and the take sings both about
    # equally. D♯ minor wins by 0.009 since the deep-tone fix; settle on calibration day.
    assert result["music"]["key"] in ("B major", "D# minor")
    assert result["music"]["tuning_cents"] == pytest.approx(39, abs=1)


# The whole vocal must be detected, not just parts of it (detection fix, 2026-12-11).

def test_most_of_the_singing_is_analysed(result):
    assert result["metrics"]["sung_seconds"] >= 115  # 54 s before the fix, 87 s before the deep-tone fix


def test_low_phrase_at_0_09_is_detected(result):
    assert any(8.5 <= n["start"] <= 12.5 for n in result["chart"]["notes"])


@pytest.mark.parametrize("t", [124.5, 10.5])
def test_deep_notes_are_detected(result, t):
    # Held G2 at 2:04 and the low phrase at 0:10 (pYIN confidence 0.01–0.3 there).
    assert any(n["start"] <= t <= n["end"] and n["target"] <= 45 for n in result["chart"]["notes"])


@pytest.mark.parametrize("t", [29.3, 32.9, 44.0, 53.8, 60.9])
def test_wide_vibrato_notes_are_detected(result, t):
    assert any(n["start"] <= t <= n["end"] for n in result["chart"]["notes"])


def test_little_pitch_is_left_outside_notes(result):
    notes = result["chart"]["notes"]
    voiced = [t for t, m in result["chart"]["pitch"] if m is not None]
    outside = sum(1 for t in voiced if not any(n["start"] <= t <= n["end"] for n in notes))
    assert outside / len(voiced) <= 0.15  # 50% before the fix; release falls / scoops (tails) are outside notes by design


def test_release_falls_are_not_scored(result):
    # Phrase-end falls at 0:52.0, 1:15.0, 2:37.3 are tails: pitch line only, not notes.
    assert result["metrics"]["tails"] >= 15
    for t in (52.1, 75.1, 157.4):
        assert not any(n["start"] <= t <= n["end"] and n["end"] - n["start"] < 0.3 for n in result["chart"]["notes"])


def test_one_moment_per_note(result):
    # A note that is both off pitch and unsteady is one row with its wobble attached.
    times = [m["time"] for m in result["moments"]]
    assert len(times) == len(set(times))
    assert any(m.get("wobble") for m in result["moments"])
