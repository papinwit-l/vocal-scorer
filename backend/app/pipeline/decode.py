"""Step 1: decode MP3 / WAV / M4A to a standard WAV with FFmpeg."""
import shutil
import subprocess
from pathlib import Path

from .core import PipelineError

SUPPORTED = {".mp3", ".wav", ".m4a"}


def _ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if not exe:
        raise PipelineError("FFmpeg isn't installed or isn't on PATH.")
    return exe


def wav_seconds(path: Path) -> float:
    import soundfile as sf

    return float(sf.info(str(path)).duration)


def decode(src: Path, dst: Path, cfg: dict) -> float:
    """Convert src to 44.1 kHz stereo 16-bit WAV at dst. Returns duration in seconds.

    Only needs ffmpeg (not ffprobe): the length is read from the decoded WAV.
    """
    if src.suffix.lower() not in SUPPORTED:
        raise PipelineError(f"{src.suffix or 'This file type'} isn't supported. Use MP3, WAV or M4A.")
    if not src.exists():
        raise PipelineError(f"File not found: {src}")

    lim = cfg["input"]
    dst.parent.mkdir(parents=True, exist_ok=True)
    res = subprocess.run(
        [_ffmpeg(), "-y", "-v", "error", "-i", str(src), "-t", str(lim["max_seconds"] + 1),
         "-ac", "2", "-ar", "44100", "-sample_fmt", "s16", str(dst)],
        capture_output=True, text=True,
    )
    if res.returncode != 0 or not dst.exists():
        raise PipelineError(f"Couldn't read {src.name}. Is it a valid audio file? {res.stderr.strip()[:200]}")

    seconds = wav_seconds(dst)
    if seconds < lim["min_seconds"]:
        dst.unlink(missing_ok=True)
        raise PipelineError(f"Recording is {seconds:.0f} s long; it needs at least {lim['min_seconds']} s.")
    if seconds > lim["max_seconds"]:
        dst.unlink(missing_ok=True)
        raise PipelineError(f"Recording is longer than {lim['max_seconds'] // 60} min, the limit.")
    return seconds


def to_mp3(src: Path, dst: Path, kbps: int) -> Path:
    """Encode a stem to MP3 for playback in the UI."""
    res = subprocess.run(
        [_ffmpeg(), "-y", "-v", "error", "-i", str(src), "-codec:a", "libmp3lame", "-b:a", f"{kbps}k", str(dst)],
        capture_output=True, text=True,
    )
    if res.returncode != 0:
        raise PipelineError(f"FFmpeg couldn't encode {dst.name}: {res.stderr.strip()[:200]}")
    return dst
