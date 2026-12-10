"""Step 4: analyze the music (tuning, key, chroma, beat) from the backing or separated instrumental."""
import numpy as np
import librosa

from .core import Music

NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
_MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
_MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
_STEPS = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10]}


def _tuning(music: np.ndarray, vocals: np.ndarray, cfg: dict) -> tuple[float, str]:
    """Estimate the track's tuning from moments where the vocal is silent (less voice leakage)."""
    a = cfg["analysis"]
    sr, hop = a["sample_rate"], a["hop_length"]
    t = a["tuning"]
    rms = librosa.feature.rms(y=vocals, frame_length=2048, hop_length=hop)[0]
    db = 20 * np.log10(rms + 1e-9)
    quiet = db < (np.percentile(db, 95) - t["vocal_silent_db"])
    if quiet.sum() * hop / sr >= t["min_silent_seconds"]:
        mask = np.repeat(quiet, hop)[: len(music)]
        mask = np.pad(mask, (0, max(0, len(music) - len(mask))))
        quiet_audio = music[mask]
        return float(librosa.estimate_tuning(y=quiet_audio, sr=sr, resolution=0.005)) * 100, "vocal-silent"
    return float(librosa.estimate_tuning(y=music, sr=sr, resolution=0.005)) * 100, "whole-track"


def _beat_confidence(music: np.ndarray, tempo: float, beats: np.ndarray, cfg: dict) -> str:
    a = cfg["analysis"]
    if len(beats) < 8:
        return "low"
    ibi = np.diff(beats)
    cv = float(np.std(ibi) / np.mean(ibi))
    onset = librosa.onset.onset_strength(y=music, sr=a["sample_rate"], hop_length=a["hop_length"])
    alt = float(np.atleast_1d(librosa.feature.tempo(onset_envelope=onset, sr=a["sample_rate"],
                                                    hop_length=a["hop_length"], start_bpm=120))[0])
    ratio = max(alt, tempo) / max(1e-6, min(alt, tempo))
    ambiguous = abs(ratio - 2) < 0.15 or abs(ratio - 1.5) < 0.1
    if cv < 0.05 and not ambiguous:
        return "high"
    if cv < 0.10 and not ambiguous:
        return "medium"
    return "low"


def beats(music: np.ndarray, cfg: dict) -> tuple[float, np.ndarray, str]:
    a = cfg["analysis"]
    tempo, b = librosa.beat.beat_track(y=music, sr=a["sample_rate"], hop_length=a["hop_length"], units="time")
    tempo = float(np.atleast_1d(tempo)[0])
    b = np.asarray(b, dtype=float)
    return tempo, b, _beat_confidence(music, tempo, b, cfg)


def analyze(music: np.ndarray, vocals: np.ndarray, n_frames: int, cfg: dict, source: str) -> Music:
    """source: "instrumental" (separated, may contain leftover voice) or "backing" (clean upload)."""
    a = cfg["analysis"]
    sr, hop = a["sample_rate"], a["hop_length"]

    if source == "backing":  # no voice in it, so the whole track is a clean tuning reference
        played = music[np.abs(music) > 1e-4]
        tuning = float(librosa.estimate_tuning(y=played if len(played) > sr else music, sr=sr, resolution=0.005)) * 100
        tuning_source = "backing"
    else:
        tuning, tuning_source = _tuning(music, vocals, cfg)

    chroma = librosa.feature.chroma_cqt(y=music, sr=sr, hop_length=hop, tuning=tuning / 100)
    if chroma.shape[1] < n_frames:
        chroma = np.pad(chroma, ((0, 0), (0, n_frames - chroma.shape[1])), mode="edge")
    chroma = chroma[:, :n_frames]

    mean = chroma.mean(axis=1)
    candidates = sorted(((float(np.corrcoef(mean, np.roll(prof, k))[0, 1]), k, mode)
                         for k in range(12) for prof, mode in ((_MAJOR, "major"), (_MINOR, "minor"))),
                        reverse=True)
    _, key, mode = candidates[0]

    tempo, bts, conf = beats(music, cfg)

    return Music(
        tuning_cents=round(tuning, 1), tuning_source=tuning_source, key=int(key), mode=mode,
        scale_pcs={(key + s) % 12 for s in _STEPS[mode]}, chroma=chroma, tempo=tempo, beats=bts,
        beat_confidence=conf, source=source, key_candidates=candidates,
    )


def transpose(m: Music, semitones: int) -> None:
    """The recording's music is `semitones` above the analysed backing: move key and chroma with it."""
    if not semitones:
        return
    m.key = (m.key + semitones) % 12
    m.scale_pcs = {(p + semitones) % 12 for p in m.scale_pcs}
    m.chroma = np.roll(m.chroma, semitones, axis=0)
    m.key_candidates = [(sc, (k + semitones) % 12, md) for sc, k, md in m.key_candidates]


def refine_key(m: Music, notes: list, cfg: dict) -> None:
    """Choose the key from music and melody together.

    Candidates are keys whose music fit is within `key_margin` of the best. Each gets
    music_fit + melody_weight × melody_fit, where the melody histogram uses notes rounded after
    removing the singer's overall offset (so a flat singer doesn't shift the pitch classes),
    from held notes (≥ `melody_min_note_seconds`) when there are at least 10.
    Separated instrumentals can't settle the key alone: leftover voice biases them toward the
    sung notes, and clean ones may favour a neighbouring key (found in M1, docs/scoring.md).
    """
    k_cfg = cfg["analysis"]["key"]
    # Held notes only: slides and runs chop into short pieces on every semitone, which
    # blurs the pitch-class histogram (baseline take, deep-tone fix 2026-12-11).
    held = [x for x in notes if x.dur >= k_cfg["melody_min_note_seconds"]]
    notes = held if len(held) >= 10 else notes
    if len(notes) < 10 or not m.key_candidates:
        return
    dur = np.array([x.dur for x in notes])
    own = float(np.sum(dur * np.array([x.cents for x in notes])) / dur.sum()) / 100
    hist = np.zeros(12)
    for x, d in zip(notes, dur):
        hist[int(round(x.center - own)) % 12] += d
    best = m.key_candidates[0][0]
    scored = []
    for music_fit, k, mode in m.key_candidates:
        if best - music_fit > k_cfg["margin"]:
            continue
        prof = _MAJOR if mode == "major" else _MINOR
        melody_fit = float(np.corrcoef(hist, np.roll(prof, k))[0, 1])
        scored.append((music_fit + k_cfg["melody_weight"] * melody_fit, k, mode))
    _, k, mode = max(scored)
    if (k, mode) != (m.key, m.mode):
        m.key_method = "music+melody"
    m.key, m.mode = k, mode
    m.scale_pcs = {(k + s) % 12 for s in _STEPS[mode]}


def key_name(m: Music) -> str:
    return f"{NOTE_NAMES[m.key]} {m.mode}"
