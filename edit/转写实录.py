"""转写实录音轨，出带时间的句子：实录转写.json"""
import json, mlx.core as mx, mlx_whisper
mx.set_memory_limit(int(3.0 * 1024 ** 3)); mx.set_cache_limit(int(0.5 * 1024 ** 3))
r = mlx_whisper.transcribe("实录音轨16k.wav", path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language="zh", word_timestamps=True,
    condition_on_previous_text=False, initial_prompt="我的世界游戏实录，玩家和 AI 搭子 Moss 对话：铁镐、僵尸、苦力怕、岩浆、小屋、钻石镐、麻辣烫。")
out = [{"s": round(s["start"], 2), "e": round(s["end"], 2), "t": s["text"].strip(), "w": [[w["word"], round(w["start"], 2), round(w["end"], 2)] for w in s.get("words", [])]} for s in r["segments"]]
json.dump(out, open("实录转写.json", "w"), ensure_ascii=False, indent=0)
for s in out: print(f'{s["s"]:7.2f} {s["e"]:7.2f} {s["t"]}')
