"""Regression: the baseline take must keep scoring 58.8 (docs/scoring.md, "Baseline").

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
    assert result["total"] == pytest.approx(58.8, abs=0.3)


def test_categories(result):
    expected = {"pitch_accuracy": 38.0, "pitch_stability": 88.1, "in_key": 47.8, "dynamics": 63.3, "vibrato": 87.4}
    for key, value in expected.items():
        assert result["scores"][key] == pytest.approx(value, abs=0.5), key


def test_music_analysis(result):
    assert result["music"]["key"] == "B major"
    assert result["music"]["tuning_cents"] == pytest.approx(39, abs=1)
