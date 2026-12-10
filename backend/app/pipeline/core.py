"""Small shared types for the pipeline."""
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

# progress(stage, detail) — stage names match the job stages in docs/scope.md §5.6
Progress = Callable[[str, str], None]


def no_progress(stage: str, detail: str = "") -> None:  # noqa: ARG001
    pass


class PipelineError(Exception):
    """A problem the user can act on (shown as-is in the UI)."""


@dataclass
class Stems:
    vocals: Path
    instrumental: Path | None          # separated music (None only if no model produced one)
    models: dict[str, str] = field(default_factory=dict)  # stem -> model used
    seconds: float = 0.0               # separation time


@dataclass
class PitchTrack:
    times: np.ndarray        # frame times (s)
    f0: np.ndarray           # Hz, NaN where unvoiced
    voiced: np.ndarray       # bool
    prob: np.ndarray         # voiced probability
    rms_db: np.ndarray       # vocal loudness per frame
    midi: np.ndarray         # track-tuned MIDI, NaN where not kept (filled by clean.py)
    keep: np.ndarray         # bool mask of frames used for scoring (filled by clean.py)


@dataclass
class Music:
    tuning_cents: float
    tuning_source: str       # "vocal-silent" or "whole-track"
    key: int                 # 0 = C
    mode: str                # "major" / "minor"
    scale_pcs: set[int]
    chroma: np.ndarray       # 12 x frames, aligned to the pitch frames
    tempo: float
    beats: np.ndarray        # seconds
    beat_confidence: str     # "high" / "medium" / "low"
    source: str              # "backing" / "instrumental"
    key_candidates: list = field(default_factory=list)  # [(score, key, mode)] best first
    key_method: str = "music"  # "music" or "music+melody" (tie broken by sung notes)


@dataclass
class Note:
    start: float
    end: float
    center: float            # track-tuned MIDI (median of core)
    target: int              # nearest semitone
    cents: float             # center - target, in cents
    i: int                   # first frame index
    j: int                   # last frame index
    core: np.ndarray         # core MIDI values

    @property
    def dur(self) -> float:
        return self.end - self.start
