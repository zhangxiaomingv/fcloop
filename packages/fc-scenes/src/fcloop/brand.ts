/**
 * fcloop 品牌色系统（Brand Kit）
 * ------------------------------------------------------------------
 * 一套品牌色 = 4 个核心色：bg（画布底）/ surface（纸面卡片）/ ink（文字与深色块）/ accent（点缀强调）。
 * 其余 token（沙色、次级文字、描边、阴影、渐变…）由 4 色自动推导，保证对比度与一致性。
 * 视频通过 spec.meta.brandKit 指定：预设 id 字符串，或 {id, name, colors:{bg,surface,ink,accent}}。
 * 不传 / 非法 → 默认 fcloop 墨绿青（2026-12-28 起视觉基准：底 #20332F + 强调 #139C82）。
 */

export type BrandCore = {bg: string; surface: string; ink: string; accent: string};
export type BrandKit = {id: string; name: string; colors: BrandCore};

export const BRAND_PRESETS: BrandKit[] = [
  {id: 'fcloop', name: '墨绿青', colors: {bg: '#20332F', surface: '#273E39', ink: '#EEF5F2', accent: '#139C82'}},
  {id: 'ocean', name: '极简白蓝', colors: {bg: '#F1F5FA', surface: '#FFFFFF', ink: '#101828', accent: '#2563EB'}},
  {id: 'forest', name: '森林绿', colors: {bg: '#EEF4EE', surface: '#FAFDF9', ink: '#1D2A20', accent: '#2F7D4F'}},
  {id: 'blossom', name: '樱花粉', colors: {bg: '#FBF1F3', surface: '#FFF9FA', ink: '#2B1F24', accent: '#D6336C'}},
  {id: 'midnight', name: '暗夜金', colors: {bg: '#17161A', surface: '#211F24', ink: '#F4F0E8', accent: '#E0A526'}},
];

export const DEFAULT_BRAND_KIT: BrandKit = BRAND_PRESETS[0];

const HEX6 = /^#?([0-9a-f]{6})$/i;
const HEX3 = /^#?([0-9a-f]{3})$/i;

export function normalizeHex(v: any): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  let m = HEX6.exec(s);
  if (m) return `#${m[1].toUpperCase()}`;
  m = HEX3.exec(s);
  if (m) return `#${m[1].split('').map((c) => c + c).join('').toUpperCase()}`;
  return null;
}

type RGB = [number, number, number];
function parse(hex: string): RGB {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function toHex([r, g, b]: RGB): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
  return `#${c(r)}${c(g)}${c(b)}`;
}
function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
/** a → b 按 t 线性混合（t=0 为 a，t=1 为 b） */
export function mix(a: string, b: string, t: number): string {
  const x = parse(a);
  const y = parse(b);
  const k = clamp01(t);
  return toHex([x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k]);
}
function rgbStr(hex: string): string {
  const [r, g, b] = parse(hex);
  return `${r},${g},${b}`;
}
/** 给 hex 或 rgba() 套透明度（保留色相） */
export function alpha(color: string, a: number): string {
  const s = String(color || '').trim();
  const h = normalizeHex(s);
  if (h) return `rgba(${rgbStr(h)},${a})`;
  const m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) {
    const parts = m[1].split(',').map((x) => x.trim());
    if (parts.length >= 3) return `rgba(${parts[0]},${parts[1]},${parts[2]},${a})`;
  }
  return s;
}
function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
function bestOn(bg: string, candidates: string[]): string {
  let best = candidates[0];
  let bestRatio = 0;
  for (const c of candidates) {
    const r = contrast(bg, c);
    if (r > bestRatio) {
      bestRatio = r;
      best = c;
    }
  }
  return best;
}

export type BrandColorTokens = {
  beige: string;
  sand: string;
  sandDeep: string;
  ink: string;
  orange: string;
  warmGray: string;
  bg: string;
  sandSoft: string;
  surface: string;
  surfaceBright: string;
  inkSoft: string;
  muted: string;
  dim: string;
  line: string;
  lineSoft: string;
  orangeText: string;
  orangeInk: string;
  orangeSoft: string;
  orangeTrack: string;
  onOrange: string;
  track: string;
  done: string;
  white: string;
};

/** 是否默认墨绿青预设 */
export function isDefaultKit(kit: BrandKit): boolean {
  const d = DEFAULT_BRAND_KIT.colors;
  return kit.colors.bg === d.bg && kit.colors.surface === d.surface && kit.colors.ink === d.ink && kit.colors.accent === d.accent;
}

/** 由 4 核心色推导完整 token */
export function deriveColor(core: BrandCore): BrandColorTokens {
  const {bg, surface, ink, accent} = core;
  const onOrange = bestOn(accent, [ink, '#FFFFFF', '#141414', bg]);
  return {
    beige: bg,
    sand: mix(bg, ink, 0.09),
    sandDeep: mix(bg, ink, 0.07),
    ink,
    orange: accent,
    warmGray: mix(ink, bg, 0.56),
    bg,
    sandSoft: mix(bg, ink, 0.06),
    surface,
    surfaceBright: mix(surface, '#FFFFFF', 0.55),
    inkSoft: mix(ink, bg, 0.16),
    muted: mix(ink, bg, 0.42),
    dim: alpha(ink, 0.44),
    line: alpha(ink, 0.12),
    lineSoft: alpha(ink, 0.06),
    orangeText: mix(accent, ink, 0.18),
    orangeInk: mix(accent, ink, 0.28),
    orangeSoft: alpha(accent, 0.14),
    orangeTrack: alpha(accent, 0.22),
    onOrange,
    track: alpha(ink, 0.12),
    done: alpha(ink, 0.34),
    white: '#FFFFFF',
  };
}

export function deriveChrome(ink: string) {
  return {
    shadow: {
      stage: `0 18px 48px ${alpha(ink, 0.1)}, 0 2px 6px ${alpha(ink, 0.05)}`,
      card: `0 8px 24px ${alpha(ink, 0.07)}`,
      cardLift: `0 14px 34px ${alpha(ink, 0.1)}`,
      panel: `0 8px 26px ${alpha(ink, 0.06)}`,
    },
    border: {
      hairline: `1.5px solid ${alpha(ink, 0.1)}`,
      soft: `1px solid ${alpha(ink, 0.07)}`,
    },
  };
}

/** 校验并归一化一个 brandKit（字符串预设 id 或对象）；不合法返回 null */
export function resolveBrandKit(input: any): BrandKit | null {
  if (!input) return null;
  if (typeof input === 'string') {
    const hit = BRAND_PRESETS.find((k) => k.id === input.trim().toLowerCase());
    return hit ? {id: hit.id, name: hit.name, colors: {...hit.colors}} : null;
  }
  if (typeof input !== 'object' || Array.isArray(input)) return null;
  const c = input.colors || {};
  const bg = normalizeHex(c.bg);
  const surface = normalizeHex(c.surface);
  const ink = normalizeHex(c.ink);
  const accent = normalizeHex(c.accent);
  if (!bg || !surface || !ink || !accent) return null;
  const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim().slice(0, 40) : 'custom';
  const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 30) : '自定义';
  return {id, name, colors: {bg, surface, ink, accent}};
}

/** 从 brandKit 得到完整颜色 token（默认预设走精确常量，其余自动推导） */
export function paletteFor(input: any, defaultTokens: BrandColorTokens): BrandColorTokens {
  const kit = resolveBrandKit(input);
  if (!kit || isDefaultKit(kit)) return {...defaultTokens};
  return deriveColor(kit.colors);
}
