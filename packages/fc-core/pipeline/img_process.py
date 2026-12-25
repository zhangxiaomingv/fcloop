#!/usr/bin/env python3
"""FC Pipeline v2 — 图片裁切 / 拼图（stdin 读 JSON 任务列表，只用 PIL）
job:
  {"type":"image","src":..., "out":..., "width":1080,"height":1920,"focus":[0.5,0.5],"quality":86}
  {"type":"collage","out":..., "width":1080,"height":1920,"cols":2,"rows":2,"quality":86,
   "cells":[{"src":...,"focus":[0.5,0.5]}, ...]}
"""
import json
import sys
from PIL import Image, ImageOps


def load_rgb(src):
    im = Image.open(src)
    im = ImageOps.exif_transpose(im)
    if im.mode != "RGB":
        bg = Image.new("RGB", im.size, (0, 0, 0))
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
            bg.paste(im, mask=im.split()[-1])
            im = bg
        else:
            im = im.convert("RGB")
    return im


def crop_aspect(im, tw, th, focus):
    w, h = im.size
    a = tw / th
    fx, fy = focus if focus else (0.5, 0.5)
    fx = min(max(float(fx), 0.0), 1.0)
    fy = min(max(float(fy), 0.0), 1.0)
    if w / h > a:
        nw = int(round(h * a))
        x0 = int(round((w - nw) * fx))
        box = (x0, 0, x0 + nw, h)
    else:
        nh = int(round(w / a))
        y0 = int(round((h - nh) * fy))
        box = (0, y0, w, y0 + nh)
    return im.crop(box)


def do_image(job):
    im = load_rgb(job["src"])
    tw, th = int(job.get("width", 1080)), int(job.get("height", 1920))
    im = crop_aspect(im, tw, th, job.get("focus")).resize((tw, th), Image.LANCZOS)
    im.save(job["out"], "JPEG", quality=int(job.get("quality", 86)), optimize=True, progressive=True)
    return f"{job['out']} {tw}x{th} {job['src']}"


def do_collage(job):
    tw, th = int(job.get("width", 1080)), int(job.get("height", 1920))
    cols, rows = int(job.get("cols", 2)), int(job.get("rows", 2))
    cw, ch = tw // cols, th // rows
    canvas = Image.new("RGB", (tw, th), (7, 9, 13))
    cells = job.get("cells", [])
    for idx, c in enumerate(cells[: cols * rows]):
        r, k = divmod(idx, cols)
        im = crop_aspect(load_rgb(c["src"]), cw, ch, c.get("focus")).resize((cw, ch), Image.LANCZOS)
        canvas.paste(im, (k * cw, r * ch))
    canvas.save(job["out"], "JPEG", quality=int(job.get("quality", 86)), optimize=True, progressive=True)
    return f"{job['out']} collage {len(cells)} cells"


def main():
    jobs = json.load(sys.stdin)
    for job in jobs:
        t = job.get("type", "image")
        msg = do_image(job) if t == "image" else do_collage(job) if t == "collage" else None
        if msg is None:
            raise SystemExit(f"未知任务类型: {t}")
        print(msg, flush=True)


if __name__ == "__main__":
    main()
