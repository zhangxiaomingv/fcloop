#!/usr/bin/env python3
"""FC Pipeline v2 — 抽帧拼图（stdin JSON: {images:[{path,label}], out, cols, cellW, cellH, cols?}）"""
import json
import sys
from PIL import Image, ImageDraw, ImageFont, ImageStat


def fit(im, tw, th):
    w, h = im.size
    a = tw / th
    if w / h > a:
        nw = int(round(h * a))
        x0 = (w - nw) // 2
        im = im.crop((x0, 0, x0 + nw, h))
    else:
        nh = int(round(w / a))
        y0 = (h - nh) // 2
        im = im.crop((0, y0, w, y0 + nh))
    return im.resize((tw, th), Image.LANCZOS)


def main():
    job = json.load(sys.stdin)
    images = job["images"]
    cols = int(job.get("cols", 4))
    cw, ch = int(job.get("cellW", 270)), int(job.get("cellH", 480))
    rows = (len(images) + cols - 1) // cols
    pad = 6
    W = cols * cw + (cols + 1) * pad
    H = rows * ch + (rows + 1) * pad
    canvas = Image.new("RGB", (W, H), (12, 14, 18))
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)
    except Exception:
        font = ImageFont.load_default()
    frame_stats = []
    for i, it in enumerate(images):
        r, k = divmod(i, cols)
        x, y = pad + k * (cw + pad), pad + r * (ch + pad)
        st = None
        try:
            im = Image.open(it["path"]).convert("RGB")
            canvas.paste(fit(im, cw, ch), (x, y))
            gray = im.convert("L")
            ist = ImageStat.Stat(gray)
            hist = gray.histogram()
            total = max(1, sum(hist))
            st = {
                "label": it.get("label") or str(i + 1),
                "path": it.get("path"),
                "mean": round(ist.mean[0], 2),
                "std": round(ist.stddev[0], 2),
                "dark": round(sum(hist[:12]) / total, 3),
                "w": im.size[0],
                "h": im.size[1],
            }
        except Exception as e:
            draw.rectangle([x, y, x + cw, y + ch], fill=(60, 20, 20))
            draw.text((x + 8, y + 8), f"ERR {e}"[:30], fill=(255, 200, 200), font=font)
            st = {"label": it.get("label") or str(i + 1), "path": it.get("path"), "error": str(e)[:120]}
        frame_stats.append(st)
        label = it.get("label")
        if label:
            tw = draw.textlength(label, font=font)
            draw.rectangle([x, y, x + tw + 16, y + 28], fill=(0, 0, 0))
            draw.text((x + 8, y + 3), label, fill=(255, 255, 255), font=font)
    canvas.save(job["out"], "JPEG", quality=86, optimize=True)
    if job.get("stats"):
        print(json.dumps({"out": job["out"], "frames": frame_stats}, ensure_ascii=False))
    else:
        print(job["out"])


if __name__ == "__main__":
    main()
