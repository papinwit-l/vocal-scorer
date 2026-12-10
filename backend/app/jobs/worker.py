"""Single background worker: runs one job at a time (GPU memory), in submission order."""
import logging
import queue
import shutil
import threading
import time
from pathlib import Path

from ..pipeline import run as pipeline
from ..pipeline.core import PipelineError
from . import store
from .schemas import StageEvent

log = logging.getLogger("vocal_scorer.worker")


class Cancelled(Exception):
    pass


class Worker:
    def __init__(self) -> None:
        self._queue: "queue.Queue[str | None]" = queue.Queue()
        self._pending: list[str] = []          # queued ids in order (for positions / cancel)
        self._cancel: set[str] = set()
        self._current: str | None = None
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None

    # ── lifecycle ──
    def start(self) -> None:
        self._recover()
        self._thread = threading.Thread(target=self._loop, name="job-worker", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._queue.put(None)

    def _recover(self) -> None:
        """After a restart: re-queue waiting jobs, mark interrupted ones as failed."""
        for s in reversed(store.all_jobs()):  # oldest first
            if s.status == "running":
                store.update(s.id, status="failed", stage="failed", finished=time.time(),
                             error="Interrupted because the app was closed while it was running. Upload it again.")
            elif s.status == "queued":
                self.submit(s.id)

    # ── public ──
    def submit(self, job_id: str) -> None:
        with self._lock:
            self._pending.append(job_id)
        self._queue.put(job_id)

    def position(self, job_id: str) -> int | None:
        with self._lock:
            return self._pending.index(job_id) + 1 if job_id in self._pending else None

    def is_running(self, job_id: str) -> bool:
        return self._current == job_id

    def cancel(self, job_id: str) -> bool:
        """Cancel a queued job now, or a running one at its next stage. Returns False if not active."""
        with self._lock:
            if job_id in self._pending:
                self._pending.remove(job_id)
                store.update(job_id, status="cancelled", stage="cancelled", finished=time.time())
                return True
            if self._current == job_id:
                self._cancel.add(job_id)
                return True
        return False

    # ── loop ──
    def _loop(self) -> None:
        while True:
            job_id = self._queue.get()
            if job_id is None:
                return
            with self._lock:
                if job_id not in self._pending:  # cancelled while queued
                    continue
                self._pending.remove(job_id)
                self._current = job_id
            try:
                self._run(job_id)
            finally:
                with self._lock:
                    self._current = None
                    self._cancel.discard(job_id)

    def _run(self, job_id: str) -> None:
        st = store.load(job_id)
        d = store.job_dir(job_id)
        started = time.time()
        events: list[StageEvent] = []
        store.update(job_id, status="running", stage="converting", started=started, events=[])

        def progress(stage: str, detail: str = "") -> None:
            if job_id in self._cancel:
                raise Cancelled()
            events.append(StageEvent(stage=stage, detail=detail, at=round(time.time() - started, 1)))
            store.update(job_id, stage=stage, stage_detail=detail, events=events)

        recording = store.audio_path(job_id, "original")
        backing = next(iter(d.glob("backing_upload.*")), None) if st.request.has_backing else None
        try:
            if recording is None:
                raise PipelineError("The uploaded recording is missing.")
            res = pipeline.run(Path(recording), d, mode=st.request.mode, voice_type=st.request.voice_type,
                               backing=backing, progress=progress)
            events.append(StageEvent(stage="done", at=round(time.time() - started, 1)))
            store.update(job_id, status="done", stage="done", stage_detail="", events=events, finished=time.time(),
                         total=res["total"], mode_used=res["mode"]["used"], duration_s=res["input"]["seconds"])
        except Cancelled:
            store.update(job_id, status="cancelled", stage="cancelled", finished=time.time(), events=events)
        except PipelineError as e:
            store.update(job_id, status="failed", stage="failed", error=str(e), finished=time.time(), events=events)
        except Exception as e:  # noqa: BLE001 - keep the worker alive, show something useful
            log.exception("Job %s crashed", job_id)
            store.update(job_id, status="failed", stage="failed", finished=time.time(), events=events,
                         error=f"Something went wrong while processing ({type(e).__name__}: {e}).")
        finally:
            # the pipeline's own working files (never the uploads: original.* / backing_upload.*)
            for name in ("input.wav", "vocals.wav", "instrumental.wav", "backing_input.wav", "backing_aligned.wav"):
                (d / name).unlink(missing_ok=True)
            for work in d.glob("work-*"):
                shutil.rmtree(work, ignore_errors=True)


worker = Worker()
