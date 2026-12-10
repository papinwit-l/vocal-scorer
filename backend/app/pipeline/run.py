"""Orchestrates the scoring pipeline: decode → separate → analyze → score → export.

Used by both score.py (CLI) and the API worker. Writes result.json and playback MP3s to out_dir.
"""
import json
import platform
import shutil
import time
from datetime import datetime
from pathlib import Path

import librosa
import numpy as np

from .. import settings
from . import clean, decode, music, notes, pitch, scoring, separate, tips
from .core import PipelineError, Progress, Stems, no_progress
from .export import chart

VERSION = "0.2.0"


def run(
    recording: Path,
    out_dir: Path,
    mode: str | None = None,
    voice_type: str = "auto",
    backing: Path | None = None,
    stems_from: Path | None = None,
    keep_wav: bool = False,
    progress: Progress = no_progress,
) -> dict:
    cfg = settings.config()
    if voice_type not in clean.VOICE_TYPES:
        raise PipelineError(f"Unknown voice type '{voice_type}'. Use auto, low or high.")
    if backing is not None:
        raise PipelineError("Backing tracks aren't supported yet (coming in M1 day 3).")

    out_dir.mkdir(parents=True, exist_ok=True)
    timings: dict[str, float] = {}
    t0 = time.perf_counter()

    def stage(name: str, detail: str = "") -> None:
        progress(name, detail)

    # 1. Decode
    stage("converting")
    wav = out_dir / "input.wav"
    seconds = decode.decode(recording, wav, cfg)
    timings["converting"] = time.perf_counter() - t0

    # 3. Separate (or reuse existing stems)
    used_mode, reason = separate.resolve_mode(mode, backing is not None, cfg)
    t1 = time.perf_counter()
    if stems_from:
        def find(name: str) -> Path | None:
            return next((p for ext in (".wav", ".mp3") if (p := stems_from / f"{name}{ext}").exists()), None)

        v, i = find("vocals"), find("instrumental")
        if v is None:
            raise PipelineError(f"No vocals.wav or vocals.mp3 in {stems_from}.")
        stems = Stems(vocals=v, instrumental=i, models={"vocals": "reused", "instrumental": "reused"})
        used_mode, reason = "reused", f"Stems reused from {stems_from}"
    else:
        stems = separate.separate(wav, out_dir, used_mode, cfg, progress)
    timings["separating"] = time.perf_counter() - t1
    if stems.instrumental is None:
        raise PipelineError("No instrumental stem was produced to analyze the music.")

    # 4. Music analysis
    stage("analyzing_music")
    t2 = time.perf_counter()
    sr = cfg["analysis"]["sample_rate"]
    voc_audio, _ = librosa.load(stems.vocals, sr=sr, mono=True)
    mus_audio, _ = librosa.load(stems.instrumental, sr=sr, mono=True)
    n = min(len(voc_audio), len(mus_audio))
    voc_audio, mus_audio = voc_audio[:n], mus_audio[:n]

    # 5. Pitch (frames count needed for chroma alignment)
    stage("tracking_pitch")
    track = pitch.track(voc_audio, cfg)
    m = music.analyze(mus_audio, voc_audio, len(track.f0), cfg, source="instrumental")
    timings["analysis"] = time.perf_counter() - t2

    # 6–8. Clean, notes, score
    stage("scoring")
    t3 = time.perf_counter()
    report = clean.clean(track, m, voice_type, cfg)
    ns = notes.segment(track, cfg)
    music.refine_key(m, ns, cfg)
    res = scoring.score(track, ns, m, mus_audio, cfg)
    res["tips"] = tips.tips(res, m)
    res["chart"] = chart(track, ns, cfg)
    timings["scoring"] = time.perf_counter() - t3

    # Playback files
    kbps = cfg["export"]["playback_mp3_kbps"]
    shutil.copyfile(recording, out_dir / f"original{recording.suffix.lower()}")  # contents only (no read-only flag)
    if not stems_from:
        decode.to_mp3(stems.vocals, out_dir / "vocals.mp3", kbps)
        decode.to_mp3(stems.instrumental, out_dir / "instrumental.mp3", kbps)
        if not keep_wav:
            stems.vocals.unlink(missing_ok=True)
            stems.instrumental.unlink(missing_ok=True)
    if not keep_wav:
        wav.unlink(missing_ok=True)

    result = {
        "version": VERSION,
        "created": datetime.now().isoformat(timespec="seconds"),
        "input": {"file": recording.name, "seconds": round(seconds, 2)},
        "mode": {"requested": mode or cfg["modes"]["default"], "used": used_mode, "note": reason},
        "separation": {"models": stems.models, "seconds": round(stems.seconds, 1)},
        "music": {
            "source": m.source, "key": music.key_name(m), "key_method": m.key_method, "tuning_cents": m.tuning_cents,
            "tuning_source": m.tuning_source, "tempo_bpm": round(m.tempo, 1), "beat_confidence": m.beat_confidence,
        },
        "cleaning": report,
        **res,
        "timings_s": {k: round(v, 1) for k, v in timings.items()} | {"total": round(time.perf_counter() - t0, 1)},
        "system": {"python": platform.python_version()},
    }
    (out_dir / "result.json").write_text(json.dumps(result, indent=1, ensure_ascii=False, default=_json), encoding="utf-8")
    return result


def _json(o):
    if isinstance(o, (np.floating, np.integer)):
        return o.item()
    if isinstance(o, set):
        return sorted(o)
    raise TypeError(type(o))
