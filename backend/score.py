"""Score a singing recording from the command line.

    python score.py take.mp3                     # default mode (medium)
    python score.py take.mp3 --mode fast
    python score.py take.mp3 --voice low --out ../data/cli/test1
    python score.py take.mp3 --stems-from DIR    # reuse vocals + instrumental from DIR (skip separation)
    python score.py take.mp3 --keep-wav          # also keep vocals.wav + instrumental.wav in the output

--stems-from takes .wav or .mp3 stems. Use WAV (from --keep-wav) to match the app: the MP3
playback copies score slightly differently (baseline take: 60.1 vs 58.8, see docs/scoring.md).

Run from backend/ with the venv active. Results go to data/cli/<date-time>_<name>_<mode>/ by default.
"""
import argparse
import sys
import time
from datetime import datetime
from pathlib import Path

from app import settings
from app.pipeline import run as pipeline
from app.pipeline.core import PipelineError

LABELS = {
    "pitch_accuracy": "Pitch accuracy",
    "pitch_stability": "Pitch stability",
    "in_key": "In key",
    "dynamics": "Dynamics",
    "vibrato": "Vibrato",
}


def main() -> int:
    # Windows uses a legacy code page when output is piped or redirected; "·" and "–" would crash.
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")

    ap = argparse.ArgumentParser(description="Score a singing recording.")
    ap.add_argument("file", type=Path)
    ap.add_argument("--mode", choices=["fast", "medium", "slow"])
    ap.add_argument("--voice", default="auto", choices=["auto", "low", "high"])
    ap.add_argument("--backing", type=Path, help="The backing track you sang over (MP3/WAV/M4A)")
    ap.add_argument("--stems-from", type=Path, help="Folder with vocals and instrumental stems (.wav or .mp3) to reuse")
    ap.add_argument("--keep-wav", action="store_true", help="Keep the separated WAV stems")
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()

    mode_tag = "reused" if args.stems_from else (args.mode or settings.config()["modes"]["default"])
    out = args.out or settings.DATA_DIR / "cli" / f"{datetime.now():%Y-%m-%d_%H%M%S}_{args.file.stem[:30]}_{mode_tag}"
    start = time.perf_counter()

    def progress(stage: str, detail: str = "") -> None:
        print(f"[{time.perf_counter() - start:6.1f}s] {stage}{' — ' + detail if detail else ''}", flush=True)

    try:
        r = pipeline.run(args.file, out, mode=args.mode, voice_type=args.voice, backing=args.backing,
                         stems_from=args.stems_from, keep_wav=args.keep_wav, progress=progress)
    except PipelineError as e:
        print(f"\nCouldn't score: {e}", file=sys.stderr)
        return 1

    m = r["metrics"]
    print(f"\n== {r['input']['file']} · mode {r['mode']['used']}"
          + (f" ({r['mode']['note']})" if r["mode"]["note"] else ""))
    print(f"Total: {r['total']:.1f}" + (f"   (with timing: {r['total_with_timing']:.1f})" if r["total_with_timing"] is not None else ""))
    for k, label in LABELS.items():
        print(f"  {label:<16} {r['scores'][k]:5.1f}")
    t = r["timing"]
    if t["score"] is not None:
        print(f"  {'Timing (opt.)':<16} {t['score']:5.1f}   confidence {t['confidence']}")
    mu = r["music"]
    print(f"\nKey {mu['key']} ({mu['key_method']}) · track tuning {mu['tuning_cents']:+.0f} c ({mu['tuning_source']}) · "
          f"{mu['tempo_bpm']:.0f} BPM · range {m['range'][0]}–{m['range'][1]}")
    print(f"Pitch: {m['mean_abs_cents']} c off on average (vs your own reference: {m['mean_abs_cents_own_reference']} c), "
          f"signed {m['mean_signed_cents']:+} c")
    b = r["backing"]
    if b.get("used") or b.get("match") == "none":
        print(f"Backing: match {b['match']} (score {b['match_score']}), offset {b['offset_ms'] / 1000:+.3f} s, "
              f"drift {b['drift_ms']} ms, key shift {b['key_shift']}, used for {', '.join(b['used_for']) or 'nothing'}")
        for w in b["warnings"]:
            print(f"  ! {w}")
    print(f"Cleaning: {r['cleaning']}")
    if r["tips"]["strengths"]:
        print("\nWent well:")
        for x in r["tips"]["strengths"]:
            print(f"  + {x}")
    if r["tips"]["improve"]:
        print("To work on:")
        for x in r["tips"]["improve"]:
            print(f"  - {x}")
    print(f"\nTimings: {r['timings_s']}")
    print(f"Saved: {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
