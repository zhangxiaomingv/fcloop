import type {CSSProperties} from 'react';

/**
 * fcloop 主题：暖米色 + 深墨 + 品牌橙
 * 主视觉由 src/fcloop/* 组件使用（统一读 fcloop/theme.config.ts）；
 * 本文件让 fc-spec 校验、FcCover 封面、以及旧卡片流也能识别 fcloop 主题。
 */
export const C = {
  bg: '#F5F0E6',
  paper: '#FBF8F1',
  ink: '#252525',
  inkSoft: '#4A4640',
  muted: '#6E685F',
  dim: 'rgba(37,37,37,.42)',
  line: 'rgba(37,37,37,.12)',
  lineSoft: 'rgba(37,37,37,.06)',
  panel2: '#EDE3D1',
  panel: '#FBF8F1',
  yellow: '#F47732',
  yellowDeep: '#D9571A',
  red: '#D9571A',
  orange: '#F47732',
  blue: '#4A4640',
  green: '#4A4640',
  amber: '#F47732',
  amberDeep: '#D9571A',
  cyan: '#4A4640',
  onAccent: '#252525',
  onRed: '#FBF8F1',
  capHl: '#C94E12',
  capSpoken: '#F47732',
  capInk: '#252525',
  capStroke: '#F5F0E6',
  divider: 'rgba(37,37,37,.18)',
  barText: 'rgba(37,37,37,.86)',
  chipBg: 'rgba(244,119,50,.14)',
  glow: 'radial-gradient(900px 640px at 88% -4%, rgba(232,221,201,.60), transparent 62%), radial-gradient(760px 560px at 0% 104%, rgba(232,221,201,.45), transparent 64%)',
  glowShadow: 'rgba(37,37,37,.12)',
  grad: 'linear-gradient(135deg, #F47732 0%, #D9571A 100%)',
  gradGreen: 'linear-gradient(109deg, #D9571A 0%, #F47732 100%)',
};

export const FONT = '"Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
/** fcloop 统一用现代中文无衬线，不用得意黑做标题 */
export const TITLE_FONT = FONT;
export const SERIF = FONT;
export const MONO = '"Noto Sans Mono CJK SC", "JetBrains Mono", "DejaVu Sans Mono", monospace';

/** 关键词浅橙底高亮 */
export const MARK: CSSProperties = {
  background: 'rgba(244,119,50,.16)',
  padding: '0 .08em',
  borderRadius: 6,
  color: C.ink,
};

export const CHIP_Y: CSSProperties = {
  background: C.orange,
  color: C.ink,
  padding: '0 .14em',
  borderRadius: 10,
};

export const CHIP_K: CSSProperties = {
  background: C.ink,
  color: C.beige,
  padding: '0 .14em',
  borderRadius: 10,
};

export const STICKER: CSSProperties = {
  background: C.panel,
  border: `1.5px solid ${C.line}`,
  borderRadius: 22,
  boxShadow: '0 12px 32px rgba(37,37,37,.10)',
};

export const OUTLINE: CSSProperties = {
  WebkitTextStroke: `8px ${C.beige}`,
  paintOrder: 'stroke fill',
};

export const GOLD: CSSProperties = {
  color: C.orange,
};

export type {Beat, KChar, Caption, SceneProps, PromoData} from '../types';

export const kind = 'fcloop' as const;
export const FC_BRAND = {yellow: C.orange, ink: C.ink};
