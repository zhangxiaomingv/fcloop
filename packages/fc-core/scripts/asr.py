#!/usr/bin/env python3
# faster-whisper 本地转写（优先离线加载本机 HF 缓存，避免联网解析权重名拖慢）
# 用法: python3 asr.py <media> <out.json> [model=small] [language=zh]
import json
import sys
import time


def main():
    if len(sys.argv) < 3:
        print('用法: asr.py <media> <out.json> [model=small] [language=zh]', file=sys.stderr)
        sys.exit(2)
    media, out = sys.argv[1], sys.argv[2]
    size = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] else 'small'
    lang = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] not in ('', 'auto', '-') else None
    from faster_whisper import WhisperModel

    t0 = time.time()
    kw = dict(device='cpu', compute_type='int8')
    try:
        model = WhisperModel(size, local_files_only=True, **kw)
    except TypeError:
        model = WhisperModel(size, **kw)
    except Exception:
        # 本机没有缓存时才允许联网下载
        model = WhisperModel(size, **kw)
    segments, info = model.transcribe(
        media,
        language=lang,
        vad_filter=True,
        beam_size=5,
        condition_on_previous_text=False,
    )
    segs, parts = [], []
    for s in segments:
        text = (s.text or '').strip()
        if not text:
            continue
        segs.append({'start': round(float(s.start), 2), 'end': round(float(s.end), 2), 'text': text})
        parts.append(text)
    payload = {
        'version': 1,
        'media': media,
        'model': size,
        'language': getattr(info, 'language', None) or lang or '',
        'duration': round(float(getattr(info, 'duration', 0) or 0), 2),
        'sec': round(time.time() - t0, 1),
        'text': '\n'.join(parts),
        'segments': segs,
    }
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f'ASR 完成: {len(parts)} 段 · {sum(len(p) for p in parts)} 字 · {payload["sec"]}s')


if __name__ == '__main__':
    main()
