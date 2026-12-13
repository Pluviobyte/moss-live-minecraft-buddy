"""逐字对齐：用本机 whisper（large-v3-turbo，内存上限 3GB）给每个单元补逐字时间，写进 配音/NNN.json 的 chars。
用法：python3 align.py [单元号...]   不带参数 = 全部还没对齐的单元。一次只处理一个音频。"""
import json, sys, difflib, re
from pathlib import Path
P = Path(__file__).resolve().parent; VO = P / "配音"
PROMPT = "以下是普通话口播，提到模思智能 MOSS、MOSS-Live 1.1、Moss、我的世界、Mineflayer、WebSocket、Playground、API。"          # 按片子改：把稿子里的英文名、专有名词列进来，识别更准。例："以下是普通话口播，提到 Orca、Claude Code、Codex。"
def limit():
    import mlx.core as mx
    mx.set_memory_limit(int(3.0 * 1024 ** 3)); mx.set_cache_limit(int(0.5 * 1024 ** 3))
def norm(c): return c.lower()
def align(i):
    import mlx_whisper
    js = VO / f"{i:03d}.json"; d = json.loads(js.read_text())
    if d.get("chars_hash") == d["hash"]: return
    res = mlx_whisper.transcribe(str(VO / f"{i:03d}.mp3"), path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language="zh",
                                 word_timestamps=True, condition_on_previous_text=False, initial_prompt=PROMPT)
    hyp = []                                    # [(字, 起, 止)]
    for s in res["segments"]:
        for w in s.get("words", []):
            t = w["word"].strip()
            if not t: continue
            n = len(t)
            for k, c in enumerate(t):
                hyp.append((c, w["start"] + (w["end"] - w["start"]) * k / n, w["start"] + (w["end"] - w["start"]) * (k + 1) / n))
    text = d["text"]
    keep = [k for k, c in enumerate(text) if c.isalnum()]
    a = [norm(text[k]) for k in keep]; hk = [k for k, h in enumerate(hyp) if h[0].isalnum()]; b = [norm(hyp[k][0]) for k in hk]
    tm = [None] * len(text)
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    for blk in sm.get_matching_blocks():
        for q in range(blk.size): tm[keep[blk.a + q]] = hyp[hk[blk.b + q]][1]
    total = d["extra"]["audio_length"] / 1000
    # 没对上的字：前后已知时间之间按位置插值
    known = [(k, t) for k, t in enumerate(tm) if t is not None]
    known = [(-1, 0.0)] + known + [(len(text), total)]
    out = []
    for (k0, t0), (k1, t1) in zip(known, known[1:]):
        for k in range(max(k0, 0), k1):
            if k == k0: out.append(t0)
            else: out.append(t0 + (t1 - t0) * (k - k0) / (k1 - k0))
    out = out[:len(text)]
    for k in range(1, len(out)): out[k] = max(out[k], out[k - 1])
    d["chars"] = [[c, round(t, 3)] for c, t in zip(text, out)]; d["chars_hash"] = d["hash"]
    d["match"] = round(sum(b.size for b in sm.get_matching_blocks()) / max(1, len(a)), 3)
    js.write_text(json.dumps(d, ensure_ascii=False, indent=1))
    print(i, "对齐率", d["match"], "识别：", "".join(h[0] for h in hyp)[:60])
if __name__ == "__main__":
    limit()
    ids = [int(x) for x in sys.argv[1:]] or sorted(int(p.stem) for p in VO.glob("*.json"))
    for i in ids: align(i)
