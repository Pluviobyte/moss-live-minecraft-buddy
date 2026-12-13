"""把 配音/ 里的每段口播整体提速（音高不变），写到 配音_x{R}/，字级时间同比缩短。
用法：python3 speedup.py 1.2"""
import json, subprocess, sys
from pathlib import Path
R = float(sys.argv[1]) if len(sys.argv) > 1 else 1.2
SRC = Path(__file__).parent / "配音"; DST = Path(__file__).parent / f"配音_x{R:g}"; DST.mkdir(exist_ok=True)
for js in sorted(SRC.glob("[0-9][0-9][0-9].json")):
    d = json.loads(js.read_text()); mp3 = js.with_suffix(".mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-af", f"rubberband=tempo={R}:pitch=1:formant=preserved:pitchq=quality:window=short",
                    "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-q:a", "2", str(DST / mp3.name)], check=True)
    d["chars"] = [[c, round(t / R, 4)] for c, t in d["chars"]]
    for g in d.get("subs", []):
        for k in ("time_begin", "time_end"):
            if k in g: g[k] = g[k] / R
    d["tempo"] = R; d["eff_speed"] = round(d.get("speed", 1) * R, 3)
    (DST / js.name).write_text(json.dumps(d, ensure_ascii=False))
    print(js.name, flush=True)
