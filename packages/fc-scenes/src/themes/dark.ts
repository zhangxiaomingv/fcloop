import type {CSSProperties} from 'react';

/**
 * 深色科技主题：取 HeyGen 官网设计 token
 * hey-blue #00C3FF / gen-green #35C838 / prism-pink #F3A6FF
 * 渐变 135deg #00C3FF → #95AAFE → #FEA5FE，中性 slate/black
 * 注意：FC 标本身仍是黄底黑框（见 ui.tsx FCMark 里的品牌常量，不跟主题换色）
 */
export const C = {
  bg: '#07090D',
  paper: '#0E1218',
  panel: '#161B24',
  panel2: '#1C2330',
  ink: '#F2F6FA',
  inkSoft: '#C9D4E0',
  muted: 'rgba(226,236,246,.62)',
  dim: 'rgba(226,236,246,.38)',
  line: 'rgba(255,255,255,.14)',
  lineSoft: 'rgba(255,255,255,.08)',
  // HeyGen 品牌色（按旧 token 名沿用，方便场景代码引用）
  yellow: '#00C3FF',
  yellowDeep: '#00A6DB',
  red: '#F3A6FF',
  orange: '#FEA5FE',
  blue: '#95AAFE',
  green: '#35C838',
  // 兼容旧命名
  amber: '#00C3FF',
  amberDeep: '#00A6DB',
  cyan: '#00C3FF',
  // 深色字（压在亮色/渐变底上）
  onAccent: '#04121A',
  onRed: '#06111A',
  // 字幕 / 品牌条 tokens
  capHl: '#FFE600',
  capSpoken: '#00C3FF',
  capInk: '#FFFFFF',
  capStroke: '#05070B',
  divider: 'rgba(255,255,255,.28)',
  barText: 'rgba(255,255,255,.9)',
  chipBg: 'rgba(0,195,255,.14)',
  glow: 'radial-gradient(820px 620px at 100% 0%, rgba(0,195,255,.12), transparent 68%)',
  glowShadow: 'rgba(243,166,255,.55)',
  // HeyGen 渐变
  grad: 'linear-gradient(135deg, #00C3FF 0%, #95AAFE 52%, #FEA5FE 100%)',
  gradGreen: 'linear-gradient(109deg, #35C838 0%, #00C3FF 100%)',
};

/** FC 品牌常量：黄底黑框，永不随主题变 */
export const FC_BRAND = {
  yellow: '#FFE600',
  ink: '#16120D',
};

export const FONT = '"Noto Sans CJK SC", "Noto Sans SC", "PingFang SC", sans-serif';
/** 标题大字：得意黑（斜体高瘦，短视频网感）；字幕/正文仍用 FONT */
export const TITLE_FONT = '"Smiley Sans Oblique", "Noto Sans CJK SC", sans-serif';
export const SERIF = '"Noto Serif CJK SC", "Noto Serif SC", serif';
export const MONO = '"Noto Sans Mono CJK SC", "DejaVu Sans Mono", monospace';

/** 荧光笔高亮（青色光带） */
export const MARK: CSSProperties = {
  background: 'linear-gradient(180deg, transparent 12%, rgba(0,195,255,.34) 12%, rgba(0,195,255,.34) 90%, transparent 90%)',
  padding: '0 .08em',
  color: C.ink,
};

/** 亮色底深色字块（主强调） */
export const CHIP_Y: CSSProperties = {
  background: C.yellow,
  color: C.onAccent,
  padding: '0 .14em',
  borderRadius: 12,
};

/** HeyGen 渐变底深色字块 */
export const CHIP_K: CSSProperties = {
  background: C.grad,
  color: C.onAccent,
  padding: '0 .14em',
  borderRadius: 12,
};

/** 深色玻璃卡片 */
export const STICKER: CSSProperties = {
  background: C.panel,
  border: `2px solid ${C.line}`,
  borderRadius: 22,
  boxShadow: '0 18px 44px rgba(0,0,0,.45)',
};

export const OUTLINE: CSSProperties = {
  WebkitTextStroke: `10px ${C.bg}`,
  paintOrder: 'stroke fill',
};

export const GOLD: CSSProperties = {
  background: C.grad,
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
};

export type {Beat, KChar, Caption, SceneProps, PromoData} from '../types';

export const kind = 'dark' as const;
