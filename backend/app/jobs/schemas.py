"""API contract (the frontend generates its TypeScript types from these via OpenAPI)."""
from typing import Any, Literal

from pydantic import BaseModel, Field

Mode = Literal["fast", "medium", "slow"]
VoiceType = Literal["auto", "low", "high"]
Status = Literal["queued", "running", "done", "failed", "cancelled"]
Stage = Literal["queued", "converting", "aligning", "separating", "analyzing_music", "tracking_pitch",
                "scoring", "done", "failed", "cancelled"]
AudioKind = Literal["original", "vocals", "instrumental", "backing"]


class JobRequest(BaseModel):
    mode: Mode | None = None             # None = default mode
    voice_type: VoiceType = "auto"
    recording_name: str
    has_backing: bool = False
    backing_name: str | None = None


class StageEvent(BaseModel):
    stage: Stage
    detail: str = ""
    at: float                            # seconds since the job started


class JobStatus(BaseModel):
    id: str
    name: str
    created: str                         # ISO time
    status: Status
    stage: Stage
    stage_detail: str = ""
    events: list[StageEvent] = Field(default_factory=list)
    started: float | None = None         # unix time
    finished: float | None = None
    error: str | None = None
    request: JobRequest
    # copied from the result when done, for the history list
    total: float | None = None
    mode_used: str | None = None
    duration_s: float | None = None


class JobSummary(BaseModel):
    id: str
    name: str
    created: str
    status: Status
    stage: Stage
    total: float | None = None
    mode_used: str | None = None
    duration_s: float | None = None


class JobDetail(JobStatus):
    elapsed_s: float | None = None
    queue_position: int | None = None
    audio: list[AudioKind] = Field(default_factory=list)  # files available for playback
    result: dict[str, Any] | None = None


class JobCreated(BaseModel):
    id: str


class RenameRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class ModeInfo(BaseModel):
    id: Mode
    label: str
    description: str
    available: bool
    seconds_per_audio_second: float | None  # processing time ≈ this × song length (+ backing); None if unavailable


class ModesResponse(BaseModel):
    device: Literal["gpu", "cpu"]
    default: Mode
    modes: list[ModeInfo]
    backing_extra_seconds: float
    backing_replaces_slow: bool          # with a backing track, Slow runs as Medium
