"""index.html fallback for client routes (app/main.py SPAStaticFiles).

Builds its own small app so it runs whether or not frontend/dist has been built.
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import SPAStaticFiles


@pytest.fixture()
def client(tmp_path):
    (tmp_path / "index.html").write_text("<!doctype html><title>app</title>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log(1)")

    app = FastAPI()

    @app.get("/api/jobs/{job_id}")
    def job(job_id: str):
        return {"id": job_id}

    app.mount("/", SPAStaticFiles(directory=tmp_path, html=True), name="ui")
    return TestClient(app)


@pytest.mark.parametrize("path", ["/", "/takes/2026-12-10_195408_c81c", "/takes/latest", "/backings"])
def test_client_routes_get_the_app(client, path):
    r = client.get(path)
    assert r.status_code == 200
    assert "<title>app</title>" in r.text


def test_real_files_and_api_still_work(client):
    assert client.get("/assets/app.js").text == "console.log(1)"
    assert client.get("/api/jobs/abc").json() == {"id": "abc"}


@pytest.mark.parametrize("path", [
    "/api",
    "/api/nope",
    "/api/jobs/..%2F..%2Fsecret",  # normalises to "secret" inside StaticFiles
    "/assets/missing.js",          # broken builds stay visible
    "/..%2F..%2Fetc%2Fpasswd",
    "/takes/..%2F..",
])
def test_api_files_and_dot_segments_stay_404(client, path):
    assert client.get(path).status_code == 404
