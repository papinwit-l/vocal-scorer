"""Step 8: turn notes and frames into metrics and 0–100 category scores (scope §6)."""
import numpy as np
import librosa

from .core import Music, Note, PitchTrack


def _lin(value: float, best: float, worst: float) -> float:
    """best → 100, worst → 0, clamped."""
    if worst == best:
        return 100.0
    return float(np.clip((worst - value) / (worst - best), 0, 1) * 100)


def _band(value: float, lo: float, hi: float, penalty: float) -> float:
    """100 inside [lo, hi], minus `penalty` per unit outside."""
    if lo <= value <= hi:
        return 100.0
    return max(0.0, 100 - penalty * min(abs(value - lo), abs(value - hi)))


def note_name(midi: int) -> str:
    return librosa.midi_to_note(midi, unicode=False)


def score(track: PitchTrack, notes: list[Note], music: Music, music_audio: np.ndarray, cfg: dict) -> dict:
    a, s = cfg["analysis"], cfg["scoring"]
    sr, hop = a["sample_rate"], a["hop_length"]
    fr = sr / hop
    m: dict = {}

    if len(notes) < 5:
        from .core import PipelineError

        raise PipelineError("Not enough clear singing was found to score. Is the voice audible in the recording?")

    durs = np.array([x.dur for x in notes])
    w = durs / durs.sum()
    cents = np.array([x.cents for x in notes])
    abs_c = np.abs(cents)

    # ── Pitch accuracy ──
    m["mean_abs_cents"] = round(float(np.sum(w * abs_c)), 1)
    m["mean_signed_cents"] = round(float(np.sum(w * cents)), 1)
    m["pct_within_25c"] = round(float(np.sum(w * (abs_c <= 25)) * 100), 1)
    m["pct_over_40c"] = round(float(np.sum(w * (abs_c > 40)) * 100), 1)
    own = m["mean_signed_cents"] / 100
    c2 = np.array([x.center for x in notes]) - own
    c2 = (c2 - np.round(c2)) * 100
    m["mean_abs_cents_own_reference"] = round(float(np.sum(w * np.abs(c2))), 1)

    # ── In key ──
    # Notes are rounded after removing the singer's overall offset, so a consistently flat
    # singer isn't punished twice (pitch accuracy already covers that).
    inkey = np.array([(int(round(x.center - own)) % 12) in music.scale_pcs for x in notes])
    m["pct_in_key"] = round(float(np.sum(w * inkey) * 100), 1)
    # Chord fit is reported for information only: on separated instrumentals it mostly measures
    # how much voice leaked into the music (see docs/scoring.md), so it isn't scored.
    fit = []
    for x in notes:
        c = music.chroma[:, x.i:x.j + 1].mean(axis=1)
        fit.append(c[x.target % 12] / (c.max() + 1e-9))
    fit = np.array(fit)
    m["pct_chord_fit_info"] = round(float(np.sum(w * (fit >= 0.5)) * 100), 1)

    # ── Stability and vibrato (long notes) ──
    n_cfg = a["notes"]
    stab, rates, exts = [], [], []
    long_notes = [x for x in notes if x.dur >= n_cfg["long_note"]]
    vib_candidates = 0
    for x in long_notes:
        core = x.core * 100
        tt = np.arange(len(core))
        detr = core - np.polyval(np.polyfit(tt, core, 1), tt) if len(core) > 2 else core - core.mean()
        is_vib = False
        if x.dur >= n_cfg["vibrato_min_note"] and len(detr) > 20:
            vib_candidates += 1
            spec = np.abs(np.fft.rfft(detr * np.hanning(len(detr)), n=1024))
            freqs = np.fft.rfftfreq(1024, 1 / fr)
            band = (freqs >= 4) & (freqs <= 8)
            if spec[band].max() > 2.5 * np.median(spec[(freqs > 1) & (freqs < 20)]):
                ext = (np.percentile(detr, 90) - np.percentile(detr, 10)) / 2
                if ext > 15:
                    is_vib = True
                    rate = float(freqs[band][np.argmax(spec[band])])
                    rates.append(rate)
                    exts.append(float(ext))
                    # Stability of a vibrato note = how much its centre moves: average over whole
                    # cycles at this note's own rate (fixed 150 ms blocks caught part of each swing).
                    k = max(1, int(round(fr / rate)))
                    means = [np.mean(core[q:q + k]) for q in range(0, len(core) - k + 1, k)]
                    stab.append(float(np.std(means)) if len(means) > 1 else 0.0)
        if not is_vib:
            stab.append(float(np.std(detr)))
        x.stability = stab[-1]  # type: ignore[attr-defined]
    m["long_notes"] = len(long_notes)
    m["stability_cents_sd"] = round(float(np.median(stab)), 1) if stab else None
    m["vibrato_notes"] = len(rates)
    m["vibrato_pct_of_long_notes"] = round(100 * len(rates) / max(1, vib_candidates), 1)
    m["vibrato_hz"] = round(float(np.median(rates)), 2) if rates else None
    m["vibrato_cents"] = round(float(np.median(exts)), 1) if exts else None
    m["vibrato_rate_sd"] = round(float(np.std(rates)), 2) if rates else None

    # ── Dynamics ──
    keep = track.keep
    vd = track.rms_db[keep]
    m["vocal_dynamic_range_db"] = round(float(np.percentile(vd, 95) - np.percentile(vd, 10)), 1)
    mrms = librosa.feature.rms(y=music_audio, frame_length=2048, hop_length=hop)[0]
    mrms = np.pad(mrms, (0, max(0, len(track.rms_db) - len(mrms))))[: len(track.rms_db)]
    bal = track.rms_db[keep] - 20 * np.log10(mrms[keep] + 1e-9)
    m["vocal_vs_music_db"] = round(float(np.median(bal)), 1)
    m["vocal_vs_music_iqr_db"] = round(float(np.percentile(bal, 75) - np.percentile(bal, 25)), 1)

    # ── Timing ──
    sixteenth = 60 / music.tempo / 4 if music.tempo > 0 else 0.25
    grid = []
    for b0, b1 in zip(music.beats[:-1], music.beats[1:]):
        grid.extend(np.linspace(b0, b1, 5)[:-1])
    grid = np.array(grid)
    starts = np.array([x.start for x in notes])
    offs = np.array([])
    if len(grid) > 4:
        inside = starts[(starts > grid[0] - 0.2) & (starts < grid[-1] + 0.2)]
        offs = np.array([(o - grid[np.argmin(np.abs(grid - o))]) * 1000 for o in inside])
    baseline = sixteenth * 1000 / 4
    timing = {
        "mean_abs_ms": round(float(np.mean(np.abs(offs))), 1) if len(offs) else None,
        "mean_signed_ms": round(float(np.mean(offs)), 1) if len(offs) else None,
        "onsets": int(len(offs)),
        "random_level_ms": round(baseline, 1),
        "tempo_bpm": round(music.tempo, 1),
        "confidence": music.beat_confidence if len(offs) >= 10 else "low",
    }
    timing["score"] = round(_lin(timing["mean_abs_ms"], s["timing_ms"]["best"], baseline), 1) if len(offs) else None

    # ── Range (absolute note names) ──
    absm = track.midi[keep] + music.tuning_cents / 100
    lo, hi = np.percentile(absm, 2), np.percentile(absm, 98)
    m["range"] = [note_name(int(round(lo))), note_name(int(round(hi)))]
    m["range_semitones"] = int(round(hi) - round(lo))
    m["sung_seconds"] = round(float(keep.sum() / fr), 1)
    m["notes"] = len(notes)

    # ── Category scores ──
    sc = {
        "pitch_accuracy": _lin(m["mean_abs_cents"], **s["pitch_accuracy_cents"]),
        "pitch_stability": _lin(m["stability_cents_sd"], **s["pitch_stability_cents"]) if stab else 50.0,
        "in_key": _lin(100 - m["pct_in_key"], **s["key_out_of_key_pct"]),
        "dynamics": 0.5 * _band(m["vocal_dynamic_range_db"], *s["dynamics_range_db"]["ideal"],
                                s["dynamics_range_db"]["penalty_per_db"])
        + 0.5 * _lin(m["vocal_vs_music_iqr_db"], **s["dynamics_balance_iqr_db"]),
    }
    if rates:
        sc["vibrato"] = (
            _band(m["vibrato_hz"], *s["vibrato_rate_hz"]["ideal"], s["vibrato_rate_hz"]["penalty_per_hz"])
            + _band(m["vibrato_cents"], *s["vibrato_extent_cents"]["ideal"], s["vibrato_extent_cents"]["penalty_per_cent"])
            + _lin(m["vibrato_rate_sd"], **s["vibrato_rate_sd"])
        ) / 3
    else:
        sc["vibrato"] = float(s["vibrato_missing_score"])

    weights = s["weights"]
    total = sum(sc[k] * weights[k] for k in weights)
    tw = s["timing_weight"]
    total_t = total * (1 - tw) + (timing["score"] or 0) * tw if timing["score"] is not None else None

    # ── Moments to work on ──
    # One per note: its pitch problem (flat/sharp) if any, else "unsteady". A note that is
    # both off and unsteady keeps one row, with the wobble attached (`wobble`, cents).
    off = {id(x) for x in notes if x.dur >= s["problem_note_min_seconds"] and abs(x.cents) > s["problem_note_cents"]}
    wobbly = {id(x) for x in long_notes if getattr(x, "stability", 0) > s["unstable_note_cents"]}
    moments = []
    for x in notes:
        if id(x) not in off and id(x) not in wobbly:
            continue
        name = note_name(x.target)
        if id(x) in off and abs(x.cents) >= s["ambiguous_cents"]:
            other = note_name(x.target + (1 if x.cents > 0 else -1))
            lo_n, hi_n = sorted([name, other], key=lambda n: librosa.note_to_midi(n))
            name = f"between {lo_n} and {hi_n}"
        stab = round(float(getattr(x, "stability", 0)))
        if id(x) in off:
            mo = {"time": round(x.start, 2), "dur": round(x.dur, 2), "note": name,
                  "type": "sharp" if x.cents > 0 else "flat", "cents": round(x.cents)}
            if id(x) in wobbly:
                mo["wobble"] = stab
        else:
            mo = {"time": round(x.start, 2), "dur": round(x.dur, 2), "note": name, "type": "unsteady", "cents": stab}
        moments.append(mo)
    moments.sort(key=lambda p: -(abs(p["cents"]) + p.get("wobble", 0)) * p["dur"])
    moments = sorted(moments[:15], key=lambda p: p["time"])

    # ── Sections ──
    sections = []
    step = a["sections_seconds"]
    end = float(track.times[-1])
    for s0 in np.arange(0, end, step):
        sel = [x for x in notes if s0 <= x.start < s0 + step]
        if not sel:
            continue
        dd = np.array([x.dur for x in sel])
        cc = np.abs([x.cents for x in sel])
        sections.append({"start": int(s0), "end": int(min(end, s0 + step)),
                         "mean_abs_cents": round(float(np.sum(dd * cc) / dd.sum()), 1), "notes": len(sel)})

    return {
        "total": round(total, 1),
        "total_with_timing": None if total_t is None else round(total_t, 1),
        "scores": {k: round(v, 1) for k, v in sc.items()},
        "weights": weights,
        "timing": timing,
        "metrics": m,
        "moments": moments,
        "sections": sections,
    }
