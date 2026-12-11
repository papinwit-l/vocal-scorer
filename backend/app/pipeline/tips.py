"""Plain-language strengths and things to work on, derived from the metrics."""
from .core import Music


def _fmt_time(t: float) -> str:
    return f"{int(t // 60)}:{int(t % 60):02d}"


def tips(res: dict, music: Music) -> dict:
    m, sc = res["metrics"], res["scores"]
    good, improve = [], []

    if sc["pitch_stability"] >= 80 and m["stability_cents_sd"] is not None:
        good.append(f"Long notes are steady (about {m['stability_cents_sd']:.0f} cents of wobble).")
    if sc["vibrato"] >= 80 and m["vibrato_hz"]:
        good.append(f"Natural vibrato: {m['vibrato_hz']:.1f} per second, about ±{m['vibrato_cents']:.0f} cents.")
    if m["pct_in_key"] >= 90:
        good.append(f"{m['pct_in_key']:.0f}% of your singing is on notes in the song's key.")
    elif m["pct_in_key"] < 85:
        improve.append(f"{100 - m['pct_in_key']:.0f}% of your singing lands on notes outside the song's key. "
                       "Check the melody of the lines marked below.")
    if sc["dynamics"] >= 75:
        good.append("Your voice sits evenly against the music.")
    if sc["pitch_accuracy"] >= 70:
        good.append(f"Accurate pitch: notes are {m['mean_abs_cents']:.0f} cents off on average.")

    signed = m["mean_signed_cents"]
    if signed <= -8:
        improve.append(f"You sit about {abs(signed):.0f} cents flat of the music on average. Aim a touch higher, "
                       "especially on long notes.")
    elif signed >= 8:
        improve.append(f"You sit about {signed:.0f} cents sharp of the music on average. Relax slightly on long notes.")
    if abs(music.tuning_cents) >= 15:
        a_hz = 440 * 2 ** (music.tuning_cents / 1200)
        direction = "above" if music.tuning_cents > 0 else "below"
        improve.append(f"This track is tuned {abs(music.tuning_cents):.0f} cents {direction} standard pitch. "
                       f"If you practise with a tuner, set it to A = {a_hz:.0f} Hz.")
    if m["vocal_dynamic_range_db"] < 12:
        improve.append("Add more volume contrast: softer verses and stronger choruses.")
    if res["sections"]:
        worst = max(res["sections"], key=lambda x: x["mean_abs_cents"])
        if worst["mean_abs_cents"] > m["mean_abs_cents"] + 5:
            improve.append(f"{_fmt_time(worst['start'])}–{_fmt_time(worst['end'])} is your least accurate section "
                           f"({worst['mean_abs_cents']:.0f} cents average).")
    unsteady = [x for x in res["moments"] if x["type"] == "unsteady" or x.get("wobble")]
    if unsteady:
        times = ", ".join(_fmt_time(x["time"]) for x in unsteady[:3])
        improve.append(f"Let notes settle before moving on at {times}.")

    return {"strengths": good, "improve": improve}
