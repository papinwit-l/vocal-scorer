"""Audio files of a take, with HTTP range support so the player can seek."""
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from ..jobs import store
from ..jobs.schemas import AudioKind

router = APIRouter(prefix="/api/jobs", tags=["audio"])
MEDIA = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4"}


@router.get("/{job_id}/audio/{kind}")
def get_audio(job_id: str, kind: AudioKind, download: bool = False) -> FileResponse:
    try:
        path = store.audio_path(job_id, kind)
    except KeyError:
        raise HTTPException(404, "No take with this id.") from None
    if path is None:
        raise HTTPException(404, f"This take has no {kind} audio.")
    name = f"{store.load(job_id).name} - {kind}{path.suffix}"
    return FileResponse(path, media_type=MEDIA.get(path.suffix, "application/octet-stream"),
                        filename=name if download else None,
                        content_disposition_type="attachment" if download else "inline")
