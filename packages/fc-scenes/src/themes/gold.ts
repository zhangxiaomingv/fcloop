import type {CSSProperties} from 'react';

/**
 * 黑金红主题：深黑底 + 金色强调 + 暗红点题，适合横屏知识解说/财经拆解
 */
export const C = {
  bg: '#07070A',
  paper: '#0C0B0A',
  panel: '#141210',
  panel2: '#1C1814',
  ink: '#F4ECDD',
  inkSoft: '#CFC2A6',
  muted: 'rgba(244,236,221,.60)',
  dim: 'rgba(244,236,221,.36)',
  line: 'rgba(217,178,95,.22)',
  lineSoft: 'rgba(217,178,95,.10)',
  yellow: '#D9B25F',
  yellowDeep: '#B98F3E',
  red: '#C8202E',
  orange: '#E0A94A',
  blue: '#C9A24B',
  green: '#C9A24B',
  amber: '#D9B25F',
  amberDeep: '#B98F3E',
  cyan: '#D9B25F',
  onAccent: '#140F06',
  onRed: '#FFF4E0',
  capHl: '#E8C15A',
  capSpoken: '#E8C15A',
  capInk: '#F4ECDD',
  capStroke: '#07070A',
  divider: 'rgba(217,178,95,.38)',
  barText: 'rgba(244,236,221,.88)',
  chipBg: 'rgba(217,178,95,.14)',
  glow: 'radial-gradient(1100px 720px at 100% 0%, rgba(217,178,95,.10), transparent 66%), radial-gradient(900px 640px at 0% 100%, rgba(200,32,46,.10), transparent 68%)',
  glowShadow: 'rgba(217,178,95,.45)',
  grad: 'linear-gradient(135deg, #D9B25F 0%, #E8C15A 52%, #C8202E 130%)',
  gradGreen: 'linear-gradient(109deg, #D9B25F 0%, #E08A3C 100%)',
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

export const MARK: Record<string, CSSProperties> = {};
export const CHIP_Y: Record<string, CSSProperties> = {};
export const CHIP_K: Record<string, CSSProperties> = {};
export const STICKER: Record<string, CSSProperties> = {};
export const OUTLINE: Record<string, CSSProperties> = {};
export const GOLD: Record<string, CSSProperties> = {};
export const kind = 'dark';
