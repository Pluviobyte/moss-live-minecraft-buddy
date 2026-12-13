"""口播稿分段合成（MiniMax 云端，本人克隆音色）。云端合成，本机不加载模型，不占内存。
每个单元一个 mp3 + 句级时间戳 json。单元 = 口播稿里用空行分开的段；SPLIT 里的句首再把一段拆开。
用法：python3 -I tts_batch.py [单元号...]   不带参数 = 全部没生成或文字变了的单元
      python3 -I tts_batch.py list          只列出单元"""
import json, sys, urllib.request, hashlib, re
from pathlib import Path
P = Path(__file__).resolve().parent
ROOT = next(d for d in P.parents if (d / ".env").exists())          # 内容库根目录（放 .env 的那一层）
SRC = P.parents[1] / "口播稿.md"
OUT = P / "配音"
def env(path, key):
    for l in Path(path).read_text().splitlines():
        if l.startswith(key + "="): return l.split("=", 1)[1].strip().strip('"\'')
KEY = env(ROOT / ".env", "MINIMAX_API_KEY")
VOICE = env(ROOT / ".env", "MINIMAX_VOICE_ID")
SPEED = 1.2
SPLIT = ["它叫 Moss", "对讲机就是这样", "MOSS-Live 就是一个全双工", "另外，MOSS 说话的声音", "如果你也想试试", "想接进自己的应用"]          # 这些句子开头处，把所在段拆成新单元（一段太长、或者想在段中间换镜头节奏时用）。例：["首先呢，我们先搞清楚"]
# 念法修正：只改送去合成的文字，字幕和稿子不变。前三条通用；后面按片子加（命令、文件名、带连字符的英文最容易念错）
FIX = [("「", ""), ("」", ""), ("……", "，<#0.45#>"), ("@", "艾特"), ("MOSS-Live", "MOSS Live"), ("《", ""), ("》", "")]          # 例：("/resume", "斜杠 resume"), ("SOUL.md", "SOUL 点 md"), ("orca-demo", "orca demo")

def units():
    body = SRC.read_text().split("\n", 1)[1]
    out = []
    for pi, para in enumerate([p for p in body.split("\n\n") if p.strip()], 1):
        cur = []
        for ln in [l.strip() for l in para.strip().split("\n") if l.strip()]:
            if cur and any(ln.startswith(s) for s in SPLIT):
                out.append((pi, cur)); cur = []
            cur.append(ln)
        out.append((pi, cur))
    return [{"i": k, "para": pi, "lines": ls, "text": "".join(ls)} for k, (pi, ls) in enumerate(out)]

def speak(t):
    for a, b in FIX: t = t.replace(a, b)
    return t

if __name__ == "__main__":
    U = units()
    OUT.mkdir(exist_ok=True)
    (P / "units.json").write_text(json.dumps(U, ensure_ascii=False, indent=1))
    if sys.argv[1:2] == ["list"]:
        for u in U: print(u["i"], "段", u["para"], len(u["text"]), u["text"][:22])
        sys.exit()
    want = [int(x) for x in sys.argv[1:]] or range(len(U))
    for i in want:
        u = U[i]; t = u["text"]
        mp3 = OUT / f"{i:03d}.mp3"; js = OUT / f"{i:03d}.json"
        h = hashlib.md5((t + VOICE + str(SPEED)).encode()).hexdigest()[:8]
        if js.exists() and json.loads(js.read_text()).get("hash") == h: continue
        body = {"model": "speech-2.8-hd", "text": speak(t), "stream": False, "language_boost": "Chinese", "subtitle_enable": True,
                "voice_setting": {"voice_id": VOICE, "speed": SPEED, "vol": 1, "pitch": 0},
                "audio_setting": {"sample_rate": 44100, "bitrate": 128000, "format": "mp3", "channel": 1}}
        req = urllib.request.Request("https://api.minimax.io/v1/t2a_v2", data=json.dumps(body).encode(),
              headers={"Content-Type": "application/json", "Authorization": f"Bearer {KEY}"})
        r = json.loads(urllib.request.urlopen(req, timeout=240).read())
        assert r["base_resp"]["status_code"] == 0, (i, r["base_resp"])
        mp3.write_bytes(bytes.fromhex(r["data"]["audio"]))
        subs = []
        url = r["data"].get("subtitle_file")
        if url:
            try: subs = json.loads(urllib.request.urlopen(url, timeout=60).read())
            except Exception as e: print(i, "字幕下载失败", e)
        js.write_text(json.dumps({"i": i, "para": u["para"], "text": t, "hash": h, "voice": VOICE, "speed": SPEED, "subs": subs,
                                  "extra": r.get("extra_info", {})}, ensure_ascii=False, indent=1))
        L = r.get("extra_info", {}).get("audio_length", 0) / 1000
        print(i, round(L, 2), "s", len(subs), "句", round(len(re.sub(r"\s", "", t)) / max(L, 0.1), 2), "字/秒")
