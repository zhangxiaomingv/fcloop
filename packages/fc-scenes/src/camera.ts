// 运镜（镜头运动）公共层：media.fullshot / media.video / media.broll / media.split 共用
// 输入：props.camera 关键帧（秒）或 props.move 预设名 + props.focus 焦点；输出：焦点 (x,y) 与 zoom。
// x/y 是「画面内归一化焦点」[0,1]，zoom 相对铺满（cover）基准，>=1 不露边。

export const CAMERA_MOVES = ['push-in', 'pull-out', 'pan-left', 'pan-right', 'tilt-up', 'tilt-down', 'kenburns', 'handheld'] as const;
export type CameraMove = (typeof CAMERA_MOVES)[number];

export type CamKey = {at: number; x: number; y: number; zoom: number};
export type CamState = {x: number; y: number; zoom: number};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const num = (v: any, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clampZoom = (v: number) => Math.max(1, Math.min(4, v));

/** 把 camera 关键帧数组清洗成统一格式（at 取 >=0 秒，x/y 夹到 [0,1]，zoom 夹到 [1,4]） */
export function cleanCameraKeys(raw: any): CamKey[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((key: any) => key && typeof key === 'object')
    .map((key: any) => ({
      at: Math.max(0, Number(key.at) || 0),
      x: clamp01(Number.isFinite(Number(key.x)) ? Number(key.x) : 0.5),
      y: clamp01(Number.isFinite(Number(key.y)) ? Number(key.y) : 0.5),
      zoom: clampZoom(Number(key.zoom) || 1.04),
    }))
    .sort((a: CamKey, b: CamKey) => a.at - b.at);
}

/** 一个运镜预设 → 两个关键帧（起幅/落幅），覆盖整段时长 dur */
export function moveKeys(move: string, dur: number, focus?: any): CamKey[] {
  const d = Math.max(0.2, Number(dur) || 0.2);
  const f = focus && typeof focus === 'object' ? focus : {};
  const cx = clamp01(num(f.x, 0.5));
  const cy = clamp01(num(f.y, 0.5));
  const base = clampZoom(num(f.zoom, 1));
  const k = (at: number, x: number, y: number, zoom: number): CamKey => ({at, x: clamp01(x), y: clamp01(y), zoom: clampZoom(zoom)});
  switch (move) {
    case 'push-in':
      return [k(0, cx, cy, base), k(d, cx, cy, Math.min(4, base * 1.22))];
    case 'pull-out':
      return [k(0, cx, cy, Math.min(4, base * 1.22)), k(d, cx, cy, base)];
    case 'pan-left':
      return [k(0, cx + 0.14, cy, Math.max(1.18, base)), k(d, cx - 0.14, cy, Math.max(1.18, base))];
    case 'pan-right':
      return [k(0, cx - 0.14, cy, Math.max(1.18, base)), k(d, cx + 0.14, cy, Math.max(1.18, base))];
    case 'tilt-up':
      return [k(0, cx, cy + 0.14, Math.max(1.18, base)), k(d, cx, cy - 0.14, Math.max(1.18, base))];
    case 'tilt-down':
      return [k(0, cx, cy - 0.14, Math.max(1.18, base)), k(d, cx, cy + 0.14, Math.max(1.18, base))];
    case 'kenburns':
      return [k(0, cx - 0.07, cy - 0.05, Math.max(1.04, base)), k(d, cx + 0.07, cy + 0.05, Math.min(4, Math.max(1.04, base) * 1.22))];
    default:
      return [];
  }
}

/** 关键帧插值（smoothstep），t 为相对当前镜头起点的秒数 */
export function sampleKeys(keys: CamKey[], t: number, fallback: CamState): CamState {
  if (!keys.length) return fallback;
  const tt = Math.max(0, t);
  if (tt <= keys[0].at) return {x: keys[0].x, y: keys[0].y, zoom: keys[0].zoom};
  const last = keys[keys.length - 1];
  if (tt >= last.at) return {x: last.x, y: last.y, zoom: last.zoom};
  let i = 0;
  while (i < keys.length - 2 && tt >= keys[i + 1].at) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const u = b.at > a.at ? clamp01((tt - a.at) / (b.at - a.at)) : 1;
  const e = u * u * (3 - 2 * u);
  return {
    x: a.x + (b.x - a.x) * e,
    y: a.y + (b.y - a.y) * e,
    zoom: a.zoom + (b.zoom - a.zoom) * e,
  };
}

const HANDHELD: CameraMove = 'handheld';

/** 组件主入口：根据 props（camera / move / focus / handheld）算出 t 时刻的镜头状态 */
export function cameraState(p: any, t: number, dur: number): CamState {
  const f = p && p.focus && typeof p.focus === 'object' ? p.focus : null;
  const move = typeof p?.move === 'string' ? p.move : '';
  if (move === HANDHELD || p?.handheld === true) {
    const z = clampZoom(Math.max(1.07, num(f?.zoom, 1)));
    const cx = clamp01(num(f?.x, 0.5)) + Math.sin(t * 2.1) * 0.006 + Math.sin(t * 3.7 + 1.3) * 0.003;
    const cy = clamp01(num(f?.y, 0.5)) + Math.cos(t * 1.6) * 0.007 + Math.sin(t * 2.9 + 0.4) * 0.003;
    return {x: clamp01(cx), y: clamp01(cy), zoom: z};
  }
  const keys = cleanCameraKeys(p?.camera);
  if (keys.length) return sampleKeys(keys, t, {x: 0.5, y: 0.5, zoom: 1});
  if (move && (CAMERA_MOVES as readonly string[]).includes(move)) {
    return sampleKeys(moveKeys(move, dur, f), t, {x: 0.5, y: 0.5, zoom: 1});
  }
  if (f) {
    const e = t <= 0.3 ? 0 : clamp01((t - 0.3) / 0.8);
    const ee = 1 - Math.pow(1 - e, 3);
    return {
      x: clamp01(num(f.x, 0.5)),
      y: clamp01(num(f.y, 0.5)),
      zoom: f.zoom ? 1 + (num(f.zoom, 1) - 1) * ee : 1,
    };
  }
  return {x: 0.5, y: 0.5, zoom: 1};
}

/** 把 (x,y,zoom) 换算成 CSS transform（铺满 100%×100% 的元素，不露边） */
export function cameraTransform(cs: CamState, bw: number, bh: number): string {
  const z = clampZoom(cs.zoom || 1);
  const w = Math.max(1, bw);
  const h = Math.max(1, bh);
  const slackX = ((z - 1) / 2) * w;
  const slackY = ((z - 1) / 2) * h;
  const tx = Math.max(-slackX, Math.min(slackX, -(clamp01(cs.x) - 0.5) * z * w));
  const ty = Math.max(-slackY, Math.min(slackY, -(clamp01(cs.y) - 0.5) * z * h));
  return `translate(${tx}px, ${ty}px) scale(${z})`;
}

/** 秒 → 帧（trim 用） */
export function secToFrames(sec: any, fps: number): number | undefined {
  const v = Number(sec);
  if (!Number.isFinite(v) || v < 0) return undefined;
  return Math.round(v * fps);
}
