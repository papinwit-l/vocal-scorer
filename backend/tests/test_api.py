"""Job API with a fake pipeline (fast): upload, progress, result, audio ranges, rename, cancel, delete."""
import io
import json
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import settings
from app.jobs import store
from app.jobs import worker as worker_mod
from app.main import app

GATE = threading.Event()  # lets a test hold the fake pipeline mid-run


def fake_run(recording, out_dir, mode=None, voice_type="auto", backing=None, progress=None, **_):
    progress("converting")
    if backing is not None:
        progress("aligning")
    progress("separating", "Vocals (fake)")
    GATE.wait(timeout=5)
    progress("scoring")
    (out_dir / "vocals.mp3").write_bytes(b"ID3" + bytes(range(256)) * 40)
    res = {"total": 61.5, "mode": {"used": mode or "medium"}, "input": {"seconds": 12.3},
           "backing": {"used": backing is not None}}
    (out_dir / "result.json").write_text(json.dumps(res))
    return res


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "JOBS_DIR", tmp_path / "jobs")
    (tmp_path / "jobs").mkdir()
    monkeypatch.setattr(worker_mod.pipeline, "run", fake_run)
    worker_mod.worker.__init__()  # fresh queue per test
    GATE.set()
    with TestClient(app) as c:
        yield c
    GATE.set()


def upload(c, name="take.mp3", backing=False, **form):
    files = {"recording": (name, io.BytesIO(b"fake audio"), "audio/mpeg")}
    if backing:
        files["backing"] = ("backing.wav", io.BytesIO(b"fake backing"), "audio/wav")
    r = c.post("/api/jobs", files=files, data=form)
    return r


def wait_for(c, job_id, statuses=("done", "failed", "cancelled"), timeout=5):
    end = time.time() + timeout
    while time.time() < end:
        j = c.get(f"/api/jobs/{job_id}").json()
        if j["status"] in statuses:
            return j
        time.sleep(0.05)
    raise AssertionError(f"job stuck: {j}")


def test_upload_runs_and_returns_result(client):
    r = upload(client, mode="fast", voice_type="low")
    assert r.status_code == 201
    job = wait_for(client, r.json()["id"])
    assert job["status"] == "done"
    assert job["total"] == 61.5 and job["mode_used"] == "fast"
    assert job["result"]["total"] == 61.5
    assert [e["stage"] for e in job["events"]] == ["converting", "separating", "scoring", "done"]
    assert job["request"]["voice_type"] == "low"
    assert set(job["audio"]) == {"original", "vocals"}
    assert client.get("/api/jobs").json()[0]["id"] == job["id"]


def test_backing_upload_adds_aligning_stage(client):
    job = wait_for(client, upload(client, backing=True).json()["id"])
    assert "aligning" in [e["stage"] for e in job["events"]]
    assert job["request"]["has_backing"] and job["request"]["backing_name"] == "backing.wav"


def test_rejects_unsupported_file(client):
    r = upload(client, name="notes.txt")
    assert r.status_code == 415
    assert "isn't supported" in r.json()["detail"]
    assert list(settings.JOBS_DIR.iterdir()) == []


def test_audio_supports_range_requests(client):
    job = wait_for(client, upload(client).json()["id"])
    url = f"/api/jobs/{job['id']}/audio/vocals"
    full = client.get(url)
    assert full.status_code == 200 and full.headers["content-type"] == "audio/mpeg"
    part = client.get(url, headers={"Range": "bytes=100-199"})
    assert part.status_code == 206
    assert part.content == full.content[100:200]
    assert client.get(f"/api/jobs/{job['id']}/audio/backing").status_code == 404


def test_rename_and_delete(client):
    job = wait_for(client, upload(client).json()["id"])
    assert client.patch(f"/api/jobs/{job['id']}", json={"name": "Take 2, verse fixed"}).json()["name"] == "Take 2, verse fixed"
    assert client.delete(f"/api/jobs/{job['id']}").status_code == 204
    assert client.get(f"/api/jobs/{job['id']}").status_code == 404
    assert not (settings.JOBS_DIR / job["id"]).exists()


def test_cancel_running_and_queued(client):
    GATE.clear()  # hold the first job in "separating"
    first = upload(client).json()["id"]
    second = upload(client).json()["id"]
    wait_for(client, first, statuses=("running",))
    assert client.get(f"/api/jobs/{second}").json()["queue_position"] == 1
    assert client.delete(f"/api/jobs/{first}").status_code == 409  # still running
    assert client.post(f"/api/jobs/{second}/cancel").json()["status"] == "cancelled"
    assert client.post(f"/api/jobs/{first}/cancel").status_code == 200
    GATE.set()
    assert wait_for(client, first)["status"] == "cancelled"


def test_unknown_and_unsafe_ids(client):
    assert client.get("/api/jobs/nope").status_code == 404
    assert client.get("/api/jobs/..%2F..%2Fsecret").status_code == 404


def test_restart_recovery(tmp_path, monkeypatch):
    jobs = tmp_path / "jobs"
    jobs.mkdir()
    monkeypatch.setattr(settings, "JOBS_DIR", jobs)
    monkeypatch.setattr(worker_mod.pipeline, "run", fake_run)
    GATE.set()
    from app.jobs.schemas import JobRequest, JobStatus

    req = JobRequest(recording_name="a.mp3")
    for jid, status in (("2026-01-01_000000_aaaa", "running"), ("2026-01-01_000001_bbbb", "queued")):
        store.save(JobStatus(id=jid, name=jid, created="2026-01-01T00:00:00", status=status, stage=status
                             if status == "queued" else "separating", request=req))
        (jobs / jid / "original.mp3").write_bytes(b"x")
    worker_mod.worker.__init__()
    with TestClient(app) as c:
        assert c.get("/api/jobs/2026-01-01_000000_aaaa").json()["status"] == "failed"
        assert wait_for(c, "2026-01-01_000001_bbbb")["status"] == "done"


def test_modes_endpoint(client):
    m = client.get("/api/system/modes").json()
    assert [x["id"] for x in m["modes"]] == ["fast", "medium", "slow"]
    assert m["device"] in ("gpu", "cpu")
    assert m["default"] in ("fast", "medium")
    for x in m["modes"]:
        assert (x["seconds_per_audio_second"] is None) == (not x["available"])
