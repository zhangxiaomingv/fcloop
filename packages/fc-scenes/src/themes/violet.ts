import type {CSSProperties} from 'react';

/**
 * 粉紫夜主题：FC 新标粉紫渐变（#F0A3FA → #B58CFF → #67E0FB），深紫底 + 亮色大字
 * 视觉气质：品牌感、偏科技/创作，区别于青蓝深色与奶油纸感
 */
export const C = {
  bg: '#0B0816',
  paper: '#151024',
  panel: '#1D1632',
  panel2: '#251C3E',
  ink: '#F7F3FF',
  inkSoft: '#D7CDF2',
  muted: 'rgba(234,225,255,.64)',
  dim: 'rgba(234,225,255,.40)',
  line: 'rgba(255,255,255,.15)',
  lineSoft: 'rgba(255,255,255,.08)',
  yellow: '#F0A3FA',
  yellowDeep: '#D77BEA',
  red: '#67E0FB',
  orange: '#B58CFF',
  blue: '#9B8CFF',
  green: '#6EE7A8',
  amber: '#F0A3FA',
  amberDeep: '#D77BEA',
  cyan: '#67E0FB',
  onAccent: '#140A1E',
  onRed: '#06121A',
  // 字幕 / 品牌条 tokens
  capHl: '#FFE600',
  capSpoken: '#67E0FB',
  capInk: '#FFFFFF',
  capStroke: '#0B0816',
  divider: 'rgba(255,255,255,.24)',
  barText: 'rgba(247,243,255,.92)',
  chipBg: 'rgba(240,163,250,.16)',
  glow: 'radial-gradient(820px 620px at 100% 0%, rgba(240,163,250,.20), transparent 68%), radial-gradient(720px 560px at 0% 100%, rgba(103,224,251,.13), transparent 66%)',
  glowShadow: 'rgba(103,224,251,.60)',
  grad: 'linear-gradient(135deg, #F0A3FA 0%, #B58CFF 50%, #67E0FB 100%)',
  gradGreen: 'linear-gradient(109deg, #6EE7A8 0%, #67E0FB 100%)',
};

/** FC 品牌常量：黄底黑框，永不随主题变 */
export const FC_BRAND = {
  yellow: '#FFE600',
  ink: '#16120D',
};

export const FONT = '"Noto Sans CJK SC", "Noto Sans SC", "PingFang SC", sans-serif';
export const TITLE_FONT = '"Smiley Sans Oblique", "Noto Sans CJK SC", sans-serif';
export const SERIF = '"Noto Serif CJK SC", "Noto Serif SC", serif';
export const MONO = '"Noto Sans Mono CJK SC", "DejaVu Sans Mono", monospace';

/** 荧光笔高亮（粉紫光带） */
export const MARK: CSSProperties = {
  background: 'linear-gradient(180deg, transparent 12%, rgba(240,163,250,.38) 12%, rgba(240,163,250,.38) 90%, transparent 90%)',
  padding: '0 .08em',
  color: C.ink,
};

export const CHIP_Y: CSSProperties = {
  background: C.yellow,
  color: C.onAccent,
  padding: '0 .14em',
  borderRadius: 12,
};

export const CHIP_K: CSSProperties = {
  background: C.grad,
  color: C.onAccent,
  padding: '0 .14em',
  borderRadius: 12,
};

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
