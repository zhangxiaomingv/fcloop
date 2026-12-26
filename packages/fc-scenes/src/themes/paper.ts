import type {CSSProperties} from 'react';

/** 浅色纸感主题：奶油纸底 + 墨色大字 + 高亮黄/红，抖音快剪风格 */
export const C = {
  bg: '#F2E8D2',
  paper: '#FBF6E7',
  ink: '#16120D',
  inkSoft: '#3B332A',
  muted: 'rgba(22,18,13,.66)',
  dim: 'rgba(22,18,13,.40)',
  line: 'rgba(22,18,13,.14)',
  lineSoft: 'rgba(22,18,13,.07)',
  panel2: '#F1E7D2',
  panel: '#FFFDF6',
  yellow: '#FFD400',
  yellowDeep: '#FFB300',
  red: '#E02B20',
  orange: '#FF7A1A',
  blue: '#1C5CFF',
  green: '#0E9F4E',
  // 兼容旧命名
  amber: '#FFD400',
  amberDeep: '#E0A800',
  cyan: '#1C5CFF',
  onAccent: '#16120D',
  onRed: '#FFFDF6',
  // 字幕 / 品牌条 tokens
  capHl: '#FF6A00',
  capSpoken: '#FFD400',
  capInk: '#FFFFFF',
  capStroke: '#16120D',
  divider: 'rgba(22,18,13,.28)',
  barText: 'rgba(22,18,13,.86)',
  chipBg: 'rgba(255,212,0,.35)',
  glow: 'radial-gradient(980px 700px at 86% 0%, rgba(255,212,0,.50), transparent 62%), radial-gradient(820px 640px at 2% 100%, rgba(224,43,32,.16), transparent 64%), radial-gradient(700px 520px at 50% 110%, rgba(28,92,255,.10), transparent 66%)',
  glowShadow: 'rgba(224,43,32,.30)',
  grad: 'linear-gradient(135deg, #FFD400 0%, #FF8A1A 100%)',
  gradGreen: 'linear-gradient(109deg, #0E9F4E 0%, #1C5CFF 100%)',
};

export const FONT = '"Noto Sans CJK SC", "Noto Sans SC", "PingFang SC", sans-serif';
/** 标题大字：与深色主题一致，用得意黑 */
export const TITLE_FONT = '"Smiley Sans Oblique", "Noto Sans CJK SC", sans-serif';
export const SERIF = '"Noto Serif CJK SC", "Noto Serif SC", serif';
export const MONO = '"Noto Sans Mono CJK SC", "DejaVu Sans Mono", monospace';

/** 荧光笔高亮（墨字 + 黄底） */
export const MARK: CSSProperties = {
  background: 'linear-gradient(180deg, transparent 10%, #FFD400 10%, #FFD400 90%, transparent 90%)',
  padding: '0 .08em',
  color: C.ink,
};

/** 黄底墨字块 */
export const CHIP_Y: CSSProperties = {
  background: C.yellow,
  color: C.ink,
  padding: '0 .14em',
  borderRadius: 12,
};

/** 墨底黄字块 */
export const CHIP_K: CSSProperties = {
  background: C.ink,
  color: C.yellow,
  padding: '0 .14em',
  borderRadius: 12,
};

/** 新拟物贴纸：白底黑边硬阴影 */
export const STICKER: CSSProperties = {
  background: C.panel,
  border: `4px solid ${C.ink}`,
  borderRadius: 22,
  boxShadow: `10px 10px 0 ${C.ink}`,
};

export const OUTLINE: CSSProperties = {
  WebkitTextStroke: `10px ${C.ink}`,
  paintOrder: 'stroke fill',
};

export const GOLD: CSSProperties = {
  background: 'linear-gradient(180deg, #FF9E00 0%, #E02B20 100%)',
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
};

export type {Beat, KChar, Caption, SceneProps, PromoData} from '../types';

export const kind = 'paper' as const;
/** FC 标品牌色（纸面主题沿用黄色 C.yellow） */
export const FC_BRAND = {yellow: C.yellow, ink: C.ink};
