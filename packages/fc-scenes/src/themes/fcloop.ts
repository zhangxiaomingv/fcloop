import type {CSSProperties} from 'react';
import {alpha, isDefaultKit, paletteFor, resolveBrandKit, type BrandColorTokens} from '../fcloop/brand';

/**
 * fcloop 主题：暖米色 + 深墨 + 品牌橙
 * 主视觉由 src/fcloop/* 组件使用（统一读 fcloop/theme.config.ts）；
 * 本文件让 fc-spec 校验、FcCover 封面、以及旧卡片流也能识别 fcloop 主题。
 */
export const C = {
  bg: '#F5F0E6',
  beige: '#F5F0E6',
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

const COVER_BASE_TOKENS: BrandColorTokens = {
  beige: '#F5F0E6',
  sand: '#E8DDC9',
  sandDeep: '#EFE6D6',
  ink: '#252525',
  orange: '#F47732',
  warmGray: '#858078',
  bg: '#F5F0E6',
  sandSoft: '#EDE3D1',
  surface: '#FBF8F1',
  surfaceBright: '#FFFDF9',
  inkSoft: '#4A4640',
  muted: '#6E685F',
  dim: 'rgba(37,37,37,.42)',
  line: 'rgba(37,37,37,.12)',
  lineSoft: 'rgba(37,37,37,.06)',
  orangeText: '#D9571A',
  orangeInk: '#C94E12',
  orangeSoft: 'rgba(244,119,50,.16)',
  orangeTrack: 'rgba(244,119,50,.22)',
  onOrange: '#252525',
  track: 'rgba(37,37,37,.12)',
  done: 'rgba(37,37,37,.34)',
  white: '#FFFFFF',
};

/** 封面用色：按 meta.brandKit 换肤；缺省 / 非法 / 默认预设 → 原样返回默认 C */
export function fcloopCoverColors(brandKit?: any) {
  const kit = resolveBrandKit(brandKit);
  if (!kit || isDefaultKit(kit)) return C;
  const p = paletteFor(kit, COVER_BASE_TOKENS);
  return {
    ...C,
    bg: p.bg,
    beige: p.bg,
    paper: p.surface,
    panel: p.surface,
    panel2: p.sandSoft,
    ink: p.ink,
    inkSoft: p.inkSoft,
    muted: p.muted,
    dim: alpha(p.ink, 0.42),
    line: alpha(p.ink, 0.12),
    lineSoft: alpha(p.ink, 0.06),
    yellow: p.orange,
    yellowDeep: p.orangeText,
    red: p.orangeText,
    orange: p.orange,
    blue: p.inkSoft,
    green: p.inkSoft,
    amber: p.orange,
    amberDeep: p.orangeText,
    cyan: p.inkSoft,
    onAccent: p.onOrange,
    onRed: p.surface,
    capHl: p.orangeInk,
    capSpoken: p.orange,
    capInk: p.ink,
    capStroke: p.bg,
    divider: alpha(p.ink, 0.18),
    barText: alpha(p.ink, 0.86),
    chipBg: p.orangeSoft,
    glow: `radial-gradient(900px 640px at 88% -4%, ${alpha(p.sand, 0.6)}, transparent 62%), radial-gradient(760px 560px at 0% 104%, ${alpha(p.sand, 0.45)}, transparent 64%)`,
    glowShadow: alpha(p.ink, 0.12),
    grad: `linear-gradient(135deg, ${p.orange} 0%, ${p.orangeText} 100%)`,
    gradGreen: `linear-gradient(109deg, ${p.orangeText} 0%, ${p.orange} 100%)`,
  };
}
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
