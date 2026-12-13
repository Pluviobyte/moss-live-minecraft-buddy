"""配音单元工具：时长、某句话在单元里的时间（提速后）"""
import json, subprocess
from pathlib import Path
P = Path(__file__).resolve().parent; VO = P / "配音_x1.2"
def unit(i): return json.loads((VO / f"{i:03d}.json").read_text())
def dur(i):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(VO / f"{i:03d}.mp3")], capture_output=True, text=True)
    return float(r.stdout)
def at(i, phrase):
    d = unit(i); text = d["text"]; k = text.index(phrase)
    return d["chars"][k][1]
