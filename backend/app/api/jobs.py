"""Scoring jobs: upload, status, list, rename, cancel, delete (scope §7)."""
import shutil
import time
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from .. import settings
from ..jobs import store
from ..jobs.schemas import JobCreated, JobDetail, JobRequest, JobStatus, JobSummary, Mode, RenameRequest, VoiceType
from ..jobs.worker import worker
from ..pipeline.decode import SUPPORTED

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


def _check_ext(f: UploadFile, what: str) -> str:
    ext = Path(f.filename or "").suffix.lower()
    if ext not in SUPPORTED:
        raise HTTPException(415, f"{what}: {ext or 'this file type'} isn't supported. Use MP3, WAV or M4A.")
    return ext


def _save_upload(f: UploadFile, dest: Path) -> None:
    limit = settings.config()["api"]["max_upload_mb"] * 1024 * 1024
    size = 0
    with dest.open("wb") as out:
        while chunk := f.file.read(1024 * 1024):
            size += len(chunk)
            if size > limit:
                raise HTTPException(413, f"File is larger than {limit // (1024 * 1024)} MB.")
            out.write(chunk)


def _get(job_id: str) -> JobStatus:
    try:
        return store.load(job_id)
    except KeyError:
        raise HTTPException(404, "No take with this id.") from None


@router.post("", response_model=JobCreated, status_code=201)
def create_job(
    recording: Annotated[UploadFile, File(description="Your singing (MP3, WAV or M4A)")],
    backing: Annotated[UploadFile | None, File(description="Optional backing track you sang over")] = None,
    mode: Annotated[Mode | None, Form()] = None,
    voice_type: Annotated[VoiceType, Form()] = "auto",
    name: Annotated[str | None, Form(max_length=120)] = None,
) -> JobCreated:
    rec_ext = _check_ext(recording, "Recording")
    back_ext = _check_ext(backing, "Backing track") if backing and backing.filename else None

    job_id = store.new_id()
    d = store.job_dir(job_id)
    d.mkdir(parents=True)
    try:
        _save_upload(recording, d / f"original{rec_ext}")
        if back_ext:
            _save_upload(backing, d / f"backing_upload{back_ext}")
    except HTTPException:
        shutil.rmtree(d, ignore_errors=True)
        raise

    req = JobRequest(mode=mode, voice_type=voice_type, recording_name=recording.filename or "recording",
                     has_backing=bool(back_ext), backing_name=backing.filename if back_ext else None)
    store.save(JobStatus(id=job_id, name=name or Path(req.recording_name).stem, created=time.strftime("%Y-%m-%dT%H:%M:%S"),
                         status="queued", stage="queued", request=req))
    worker.submit(job_id)
    return JobCreated(id=job_id)


@router.get("", response_model=list[JobSummary])
def list_jobs() -> list[JobSummary]:
    return store.all_jobs()


@router.get("/{job_id}", response_model=JobDetail)
def get_job(job_id: str) -> JobDetail:
    st = _get(job_id)
    now = st.finished or time.time()
    return JobDetail(
        **st.model_dump(),
        elapsed_s=round(now - st.started, 1) if st.started else None,
        queue_position=worker.position(job_id),
        audio=store.available_audio(job_id),
        result=store.result(job_id) if st.status == "done" else None,
    )


@router.patch("/{job_id}", response_model=JobSummary)
def rename_job(job_id: str, body: RenameRequest) -> JobSummary:
    _get(job_id)
    st = store.update(job_id, name=body.name.strip())
    return JobSummary.model_validate(st.model_dump())


@router.post("/{job_id}/cancel", response_model=JobSummary)
def cancel_job(job_id: str) -> JobSummary:
    st = _get(job_id)
    if st.status not in ("queued", "running"):
        raise HTTPException(409, f"This take is already {st.status}.")
    worker.cancel(job_id)
    return JobSummary.model_validate(store.load(job_id).model_dump())


@router.delete("/{job_id}", status_code=204)
def delete_job(job_id: str) -> None:
    st = _get(job_id)
    if st.status == "running" or worker.is_running(job_id):
        raise HTTPException(409, "This take is still processing. Cancel it first.")
    if st.status == "queued":
        worker.cancel(job_id)
    store.delete(job_id)
