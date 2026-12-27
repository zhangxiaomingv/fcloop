#!/usr/bin/env python3
"""用本机 ACE-Step 1.5 生成 fcloop 内置 BGM 曲库（纯音乐、可商用）。

用法:
    ~/ace-step/.venv/bin/python gen_bgm.py [--out /tmp/fcloop-bgm] [--only calm,focus] \
        [--m4a-out ../assets/audio/bgm]

依赖 ~/ace-step（ACE_STEP_DIR 可覆盖）。INT8 量化 + CPU offload，6GB 显存可跑。
加 --m4a-out 时顺手用 ffmpeg 响度归一并转 160k m4a 到目标目录（改完记得同步 manifest.json）。
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ace-dir", default=os.environ.get("ACE_STEP_DIR", os.path.expanduser("~/ace-step")))
    ap.add_argument("--out", default="/tmp/fcloop-bgm")
    ap.add_argument("--only", default="")
    ap.add_argument("--m4a-out", default="")
    args = ap.parse_args()

    for k in ("http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"):
        os.environ.pop(k, None)
    sys.path.insert(0, args.ace_dir)

    from acestep.handler import AceStepHandler
    from acestep.inference import GenerationConfig, GenerationParams, generate_music

    spec = json.load(open(os.path.join(HERE, "prompts.json"), encoding="utf-8"))
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    tracks = [t for t in spec["tracks"] if not only or t["name"] in only]
    os.makedirs(args.out, exist_ok=True)

    print(f"[bgm] init DiT int8 + offload ...", flush=True)
    t0 = time.time()
    dit = AceStepHandler()
    msg, ok = dit.initialize_service(
        project_root=args.ace_dir,
        config_path=spec.get("model", "acestep-v15-turbo"),
        device="auto",
        offload_to_cpu=True,
        offload_dit_to_cpu=True,
        quantization="int8_weight_only",
    )
    if not ok:
        print(f"[bgm] DiT init failed: {msg}", flush=True)
        sys.exit(1)
    print(f"[bgm] DiT ready in {time.time() - t0:.1f}s", flush=True)

    for t in tracks:
        out_dir = os.path.join(args.out, t["name"])
        os.makedirs(out_dir, exist_ok=True)
        params = GenerationParams(
            task_type="text2music",
            thinking=False,
            caption=t["caption"],
            lyrics="[Instrumental]",
            instrumental=True,
            vocal_language="unknown",
            bpm=t.get("bpm"),
            keyscale=t.get("keyscale", ""),
            timesignature=t.get("timesignature", ""),
            duration=t.get("duration", spec.get("duration", 60)),
            inference_steps=8,
            guidance_scale=1.0,
            seed=t.get("seed", -1),
            enable_normalization=True,
            normalization_db=-1.0,
        )
        config = GenerationConfig(batch_size=1, audio_format="wav")
        t1 = time.time()
        res = generate_music(dit, None, params=params, config=config, save_dir=out_dir)
        if not res.success:
            print(f"[bgm] {t['name']} FAILED: {res.status_message}", flush=True)
            continue
        for a in res.audios:
            wav = a.get("path")
            print(f"[bgm] {t['name']} ok {time.time() - t1:.1f}s -> {wav}", flush=True)
            if args.m4a_out and wav and shutil.which("ffmpeg"):
                os.makedirs(args.m4a_out, exist_ok=True)
                dst = os.path.join(args.m4a_out, f"{t['name']}.m4a")
                subprocess.run(
                    ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav,
                     "-af", "loudnorm=I=-18:TP=-1.5:LRA=11",
                     "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2",
                     "-movflags", "+faststart", dst],
                    check=True,
                )
                print(f"[bgm] {t['name']} m4a -> {dst}", flush=True)


if __name__ == "__main__":
    main()
