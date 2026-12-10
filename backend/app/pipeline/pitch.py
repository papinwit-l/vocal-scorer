"""Step 5: track the pitch of the vocal stem with pYIN."""
import numpy as np
import librosa

from .core import PitchTrack


def track(vocals: np.ndarray, cfg: dict) -> PitchTrack:
    a = cfg["analysis"]
    sr, hop = a["sample_rate"], a["hop_length"]
    p = a["pitch"]
    # pYIN misreads the whole track when the audio contains exact digital silence (all-zero
    # samples), which separated stems can have between phrases. An inaudible noise floor
    # (~ -100 dBFS) prevents that without affecting the measured pitch.
    rng = np.random.default_rng(0)
    vocals = vocals + rng.normal(0, 1e-5, len(vocals)).astype(vocals.dtype)
    # pYIN (default 0.1-semitone grid) gives robust voicing and note tracking. Finer grids make its
    # HMM lock onto wrong low pitches (found in M1 tests), so precision comes from a second pass:
    # YIN with parabolic interpolation, used wherever it agrees with pYIN within half a semitone.
    f0, voiced, prob = librosa.pyin(
        vocals, fmin=p["fmin_hz"], fmax=p["fmax_hz"], sr=sr, hop_length=hop,
        frame_length=2048, resolution=p["resolution"],
    )
    fine = librosa.yin(vocals, fmin=p["fmin_hz"], fmax=p["fmax_hz"], sr=sr, hop_length=hop, frame_length=2048)
    fine = fine[: len(f0)]
    with np.errstate(invalid="ignore", divide="ignore"):
        agree = np.abs(12 * np.log2(fine / f0)) < p["refine_max_semitones"]
    f0 = np.where(voiced & agree, fine, f0)
    n = len(f0)
    rms = librosa.feature.rms(y=vocals, frame_length=2048, hop_length=hop)[0][:n]
    rms_db = 20 * np.log10(rms + 1e-9)
    times = librosa.times_like(f0, sr=sr, hop_length=hop)
    return PitchTrack(times=times, f0=f0, voiced=voiced.astype(bool), prob=prob, rms_db=rms_db,
                      midi=np.full(n, np.nan), keep=np.zeros(n, dtype=bool))
