#!/usr/bin/env python3
"""逐句合成配音 + 词级时间戳。

用法: python3 scripts/tts.py spec.json out_dir [provider]
spec.json: [{"text": "...", "voice": "...", "rate": "-5%"}, ...]

provider:
  edge    默认，edge-tts（免费）
  doubao  火山引擎豆包语音合成（需 VOLC_APPID / VOLC_ACCESS_TOKEN）
  qwen    本机 Qwen3-TTS（qwentts.cpp GGUF，免费离线）；词级时间轴用 faster-whisper 对齐

输出: out_dir/vo1.mp3, out_dir/vo1.words.json ...
"""
import asyncio
import base64
import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

DEFAULT_EDGE_VOICE = "zh-CN-YunyangNeural"
DEFAULT_DOUBAO_VOICE = "zh_male_taocheng_uranus_bigtts"
# 火山「豆包语音 2.0」V3 单向流式接口：只需 X-Api-Key（~/.volc_key），
# 与拍啥子项目共用同一个 key；VOLC_KEY 可覆盖路径，VOLC_VOICE 可换音色。
DOUBAO_URL = "https://openspeech.bytedance.com/api/v3/tts/unidirectional"
DOUBAO_RESOURCE = "seed-tts-2.0"
# 豆包 3.0：独立端点，音色 ID 形如 multi_male_dayi_v3_uranus_bigtts，
# 同一个 ~/.volc_key，按字计费。
DOUBAO3_URL = (
    "https://voice.cn-beijing.volces.com/api/v3/text-to-speech/{voice}/streaming"
)
DOUBAO3_MODEL = "doubao-seed-tts-3.0"

# 千问 Qwen3-TTS（本机 GGUF，免费离线）：CustomVoice 音色 vivian/serena/uncle_fu/dylan/eric
DEFAULT_QWEN_VOICE = "dylan"
QWEN_TTS_BIN = os.environ.get(
    "QWEN_TTS_BIN", os.path.expanduser("~/qwen3-tts/qwentts.cpp/build/qwen-tts")
)
QWEN_TTS_MODEL = os.environ.get(
    "QWEN_TTS_MODEL",
    os.path.expanduser("~/qwen3-tts/gguf/qwen-talker-0.6b-customvoice-Q8_0.gguf"),
)
QWEN_TTS_CODEC = os.environ.get(
    "QWEN_TTS_CODEC",
    os.path.expanduser("~/qwen3-tts/gguf/qwen-tokenizer-12hz-Q8_0.gguf"),
)
QWEN_ASR_MODEL = os.environ.get("QWEN_ASR_MODEL", "medium")
_QWEN_ASR = {}

# 本机 DNS 可能只返回 IPv6（不可达），urllib 会一直卡住；强制优先 IPv4，与 curl 行为一致
_gai = socket.getaddrinfo
def _gai_v4(*args, **kwargs):
    res = _gai(*args, **kwargs)
    v4 = [r for r in res if r[0] == socket.AF_INET]
    return v4 or res
socket.getaddrinfo = _gai_v4


def norm_rate(rate):
    if rate is None:
        return "-5%"
    if isinstance(rate, (int, float)):
        return f"{rate:+d}%"
    rate = str(rate).strip()
    if rate.endswith("%"):
        return rate
    return f"{int(rate):+d}%"


def rate_to_speed(rate):
    """edge 的 -5% -> 豆包 speed_ratio 0.95。"""
    pct = float(norm_rate(rate).rstrip("%"))
    return max(0.5, min(2.0, 1 + pct / 100))


async def synth_edge(i, item, out_dir):
    import edge_tts

    text = item["text"]
    voice = item.get("voice", DEFAULT_EDGE_VOICE)
    rate = norm_rate(item.get("rate"))
    mp3 = os.path.join(out_dir, f"vo{i + 1}.mp3")
    last_err = None
    attempts = 8

    async def once():
        com = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
        words = []
        chunks = []
        async for chunk in com.stream():
            if chunk["type"] == "audio":
                chunks.append(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                words.append(
                    {
                        "text": chunk["text"],
                        "start": round(chunk["offset"] / 1e7, 4),
                        "dur": round(chunk["duration"] / 1e7, 4),
                    }
                )
        if not chunks or not words:
            raise RuntimeError(
                f"第 {i + 1} 句没有拿到音频或词级时间戳（edge-tts 版本或边界设置不对）"
            )
        return b"".join(chunks), words

    for attempt in range(1, attempts + 1):
        try:
            audio, words = await asyncio.wait_for(once(), timeout=25)
            with open(mp3, "wb") as f:
                f.write(audio)
            write_words(i, out_dir, words)
            return
        except Exception as e:  # edge 服务偶发断流/超时，重试时用全新连接
            last_err = e
            if attempt < attempts:
                print(f"  vo{i + 1} edge 第 {attempt} 次失败（{type(e).__name__}: {e}），重试…", flush=True)
                await asyncio.sleep(0.8 * attempt)
    raise RuntimeError(f"第 {i + 1} 句 edge 合成重试 {attempts} 次仍失败: {type(last_err).__name__}: {last_err}") from last_err


def write_words(i, out_dir, words):
    with open(os.path.join(out_dir, f"vo{i + 1}.words.json"), "w") as f:
        json.dump(words, f, ensure_ascii=False, indent=1)


def doubao_key():
    path = os.path.expanduser(os.environ.get("VOLC_KEY", "~/.volc_key"))
    try:
        with open(path) as f:
            key = f.read().strip()
    except OSError:
        raise RuntimeError(
            f"豆包配音缺少 key：把火山语音 API Key 写到 {path}（chmod 600）"
        )
    if not key:
        raise RuntimeError(f"豆包配音 key 为空：{path}")
    return key


def is_doubao3(voice):
    return voice.endswith("_v3_uranus_bigtts")


def _read_frames(resp, words):
    """读 V3/3.0 的 JSONL 帧；2.0 用 data/sentence，3.0 用 event/audio/alignment。"""
    audio = bytearray()
    error = ""
    for raw in resp:
        line = raw.decode("utf-8", "replace").strip()
        if not line:
            continue
        try:
            frame = json.loads(line)
        except ValueError:
            continue
        code = frame.get("code")
        event = frame.get("event")
        if frame.get("data"):
            audio += base64.b64decode(frame["data"])
        elif event == "audio" and frame.get("audio"):
            audio += base64.b64decode(frame["audio"])
        elif event == "error":
            err = frame.get("error") or {}
            error = f"code={err.get('code')} {err.get('message') or ''}".strip()
        elif code not in (None, 0, 20000000) and not error:
            error = f"code={code} {frame.get('message') or ''}".strip()

        sentences = []
        if isinstance(frame.get("sentence"), dict):
            sentences.append(frame["sentence"])
        if event == "alignment":
            sentences.append(frame)
        for sentence in sentences:
            for w in sentence.get("words") or []:
                if not isinstance(w, dict):
                    continue
                word = w.get("word")
                start = w.get("startTime")
                end = w.get("endTime")
                if word and start is not None and end is not None and float(end) > float(start):
                    words.append(
                        {
                            "text": word,
                            "start": round(float(start), 4),
                            "dur": round(float(end) - float(start), 4),
                        }
                    )
    return bytes(audio), error


def _request_doubao(i, req, out_dir):
    # 豆包偶发「有音频无字幕时间轴」，单句重试，避免整条片重跑
    last = ""
    for attempt in range(1, 5):
        words = []
        error = ""
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                audio, error = _read_frames(resp, words)
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")[:300]
            raise RuntimeError(f"豆包第 {i + 1} 句请求失败 HTTP {e.code}: {detail}")
        except urllib.error.URLError as e:
            last = f"网络失败: {e.reason}"
        else:
            if audio and words:
                with open(os.path.join(out_dir, f"vo{i + 1}.mp3"), "wb") as f:
                    f.write(audio)
                write_words(i, out_dir, words)
                return
            last = f"没有返回音频 {error}".strip() if not audio else "没有返回字级时间轴"
        if attempt < 4:
            time.sleep(1.5 * attempt)

    raise RuntimeError(f"豆包第 {i + 1} 句合成失败（已重试 4 次）：{last}")


def synth_doubao3(i, item, out_dir, key, text, voice):
    body = {
        "text": text,
        "model_id": DOUBAO3_MODEL,
        "language_code": "auto",
        "output_format": {"format": "mp3", "sample_rate": 24000, "bit_rate": 64000},
        "voice_settings": {"speed": rate_to_speed(item.get("rate"))},
        "enable_subtitle": True,
        "enable_markdown_filter": True,
    }
    req = urllib.request.Request(
        DOUBAO3_URL.format(voice=urllib.parse.quote(voice)),
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "X-Api-Key": key},
        method="POST",
    )
    return _request_doubao(i, req, out_dir)


def synth_doubao(i, item, out_dir):
    key = doubao_key()
    text = item["text"]
    voice = item.get("voice") or os.environ.get("VOLC_VOICE") or DEFAULT_DOUBAO_VOICE
    if is_doubao3(voice):
        return synth_doubao3(i, item, out_dir, key, text, voice)

    try:
        speech_rate = max(-50, min(100, int(norm_rate(item.get("rate")).rstrip("%"))))
    except ValueError:
        speech_rate = 0

    payload = {
        "user": {"uid": "carfilm"},
        "req_params": {
            "text": text,
            "speaker": voice,
            "audio_params": {
                "format": "mp3",
                "sample_rate": 24000,
                "speech_rate": speech_rate,
                "enable_subtitle": True,
            },
            "additions": json.dumps(
                {"explicit_language": "zh", "disable_markdown_filter": True}
            ),
        },
    }
    req = urllib.request.Request(
        DOUBAO_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "X-Api-Key": key,
            "X-Api-Resource-Id": DOUBAO_RESOURCE,
        },
        method="POST",
    )
    return _request_doubao(i, req, out_dir)


def _qwen_asr_words(mp3, prompt):
    """faster-whisper 本地转写，拿词级时间轴（原句作为 initial_prompt 纠正同音字）。"""
    import numpy as np

    global _QWEN_ASR
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", mp3, "-ar", "16000", "-ac", "1", "-f", "s16le", "-"],
        capture_output=True,
        check=True,
    ).stdout
    audio = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    model = _QWEN_ASR.get(QWEN_ASR_MODEL)
    if model is None:
        from faster_whisper import WhisperModel

        model = WhisperModel(
            QWEN_ASR_MODEL, device="cpu", compute_type="int8", local_files_only=True
        )
        _QWEN_ASR[QWEN_ASR_MODEL] = model
    segs, _ = model.transcribe(
        audio,
        language="zh",
        word_timestamps=True,
        initial_prompt=prompt,
        condition_on_previous_text=False,
        vad_filter=False,
    )
    words = []
    for s in segs:
        for w in s.words or []:
            t = (w.word or "").strip()
            if t and w.end > w.start:
                words.append(
                    {
                        "text": t,
                        "start": round(float(w.start), 3),
                        "dur": round(float(w.end - w.start), 3),
                    }
                )
    return words


def synth_qwen(i, item, out_dir):
    """本机 Qwen3-TTS 合成：裁掉首尾静音 + atempo 按 rate 变速，再 ASR 取词级时间轴。"""
    text = item["text"]
    voice = item.get("voice") or DEFAULT_QWEN_VOICE
    speed = rate_to_speed(item.get("rate"))
    wav = os.path.join(out_dir, f"vo{i + 1}.raw.wav")
    cmd = [
        QWEN_TTS_BIN,
        "--model",
        QWEN_TTS_MODEL,
        "--codec",
        QWEN_TTS_CODEC,
        "--speaker",
        voice,
        "--lang",
        item.get("lang", "Chinese"),
    ]
    if item.get("seed") is not None:
        cmd += ["--seed", str(item["seed"])]
    cmd += ["-o", wav]
    p = subprocess.run(cmd, input=text.encode("utf-8"), capture_output=True)
    if p.returncode != 0 or not os.path.exists(wav):
        detail = (p.stderr.decode("utf-8", "replace") or p.stdout.decode("utf-8", "replace"))[-300:]
        raise RuntimeError(f"千问第 {i + 1} 句合成失败: {detail}")
    mp3 = os.path.join(out_dir, f"vo{i + 1}.mp3")
    af = (
        "silenceremove=start_periods=1:start_threshold=-45dB:start_duration=0.03,"
        "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_duration=0.03,areverse,"
        f"atempo={speed:.3f}"
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", wav,
            "-af", af, "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", mp3,
        ],
        check=True,
    )
    os.remove(wav)
    words = _qwen_asr_words(mp3, text)
    if not words:
        raise RuntimeError(f"千问第 {i + 1} 句 ASR 没拿到词级时间轴")
    write_words(i, out_dir, words)


def _load_pronounce(spec_path):
    """读音词典：同目录 pronounce.json（fc-core 共享）+ spec 同目录 pronounce.json（工程级）。"""
    rules = []
    for p in (
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "pronounce.json"),
        os.path.join(os.path.dirname(os.path.abspath(spec_path)), "pronounce.json"),
    ):
        if os.path.exists(p):
            with open(p) as f:
                for r in json.load(f):
                    if len(r["from"]) != len(r["to"]):
                        raise RuntimeError(f"读音规则必须等长（字幕按字对齐）：{r}")
                    rules.append(r)
    rules.sort(key=lambda r: len(r["from"]), reverse=True)
    return rules


def spoken_text(item, rules):
    """送去 TTS 的文本：逐句可用 item['tts'] 整句覆盖；否则按词典把多音字换成同音字。
    字幕仍显示 item['text']，所以只允许等长替换。"""
    base = item["text"]
    if item.get("tts"):
        spoken = item["tts"]
    else:
        spoken = base
        for r in rules:
            spoken = spoken.replace(r["from"], r["to"])
    if len(spoken) != len(base):
        raise RuntimeError(f"配音文本必须与原文字数一致（字幕逐字对齐）：{base!r} -> {spoken!r}")
    return spoken


async def main(spec_path, out_dir, provider):
    with open(spec_path) as f:
        spec = json.load(f)
    rules = _load_pronounce(spec_path)
    os.makedirs(out_dir, exist_ok=True)
    for i, item in enumerate(spec):
        p = item.get("provider") or provider
        spoken = spoken_text(item, rules)
        # build.mjs 按 spoken.txt 对齐原文字幕；没有该文件时退回 item.text
        with open(os.path.join(out_dir, f"vo{i + 1}.spoken.txt"), "w") as f:
            f.write(spoken)
        item = dict(item, text=spoken)
        if p == "doubao":
            await asyncio.to_thread(synth_doubao, i, item, out_dir)
        elif p == "qwen":
            await asyncio.to_thread(synth_qwen, i, item, out_dir)
        elif p == "edge":
            await synth_edge(i, item, out_dir)
        else:
            raise RuntimeError(f"未知配音引擎: {p}")
        changed = f" [读音: {spoken}]" if spoken != spec[i]["text"] else ""
        print(f"  vo{i + 1} [{p}]: {spec[i]['text'][:24]}…{changed}", flush=True)


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        sys.exit("用法: tts.py spec.json out_dir [edge|doubao|qwen]")
    provider = sys.argv[3] if len(sys.argv) == 4 else os.environ.get("TTS_PROVIDER", "edge")
    asyncio.run(main(sys.argv[1], sys.argv[2], provider))
