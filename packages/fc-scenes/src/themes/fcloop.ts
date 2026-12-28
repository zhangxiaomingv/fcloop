import type {CSSProperties} from 'react';
import {alpha, isDefaultKit, paletteFor, resolveBrandKit, type BrandColorTokens} from '../fcloop/brand';

/**
 * fcloop 主题：墨绿底 #20332F + 浅字 #EEF5F2 + 品牌青 #139C82
 * 主视觉由 src/fcloop/* 组件使用（统一读 fcloop/theme.config.ts）；
 * 本文件让 fc-spec 校验、FcCover 封面、以及旧卡片流也能识别 fcloop 主题。
 */
export const C = {
  bg: '#20332F',
  beige: '#20332F',
  paper: '#273E39',
  ink: '#EEF5F2',
  inkSoft: '#C3D3CE',
  muted: '#8FA6A0',
  dim: 'rgba(238,245,242,.44)',
  line: 'rgba(238,245,242,.12)',
  lineSoft: 'rgba(238,245,242,.06)',
  panel2: '#243A35',
  panel: '#273E39',
  yellow: '#35C7A9',
  yellowDeep: '#2AB89C',
  red: '#FF6B5E',
  orange: '#139C82',
  blue: '#9BB5AF',
  green: '#3DDC84',
  amber: '#35C7A9',
  amberDeep: '#2AB89C',
  cyan: '#35C7A9',
  onAccent: '#081C17',
  onRed: '#081C17',
  capHl: '#35C7A9',
  capSpoken: '#2AB89C',
  capInk: '#EEF5F2',
  capStroke: '#20332F',
  divider: 'rgba(238,245,242,.18)',
  barText: 'rgba(238,245,242,.86)',
  chipBg: 'rgba(19,156,130,.22)',
  glow: 'radial-gradient(900px 640px at 88% -4%, rgba(19,156,130,.18), transparent 62%), radial-gradient(760px 560px at 0% 104%, rgba(19,156,130,.12), transparent 64%)',
  glowShadow: 'rgba(0,0,0,.30)',
  grad: 'linear-gradient(135deg, #139C82 0%, #35C7A9 100%)',
  gradGreen: 'linear-gradient(109deg, #35C7A9 0%, #139C82 100%)',
};

export const FONT = '"Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';

const COVER_BASE_TOKENS: BrandColorTokens = {
  beige: '#20332F',
  sand: '#2C4540',
  sandDeep: '#2A423D',
  ink: '#EEF5F2',
  orange: '#139C82',
  warmGray: '#7C938D',
  bg: '#20332F',
  sandSoft: '#243A35',
  surface: '#273E39',
  surfaceBright: '#2E4842',
  inkSoft: '#C3D3CE',
  muted: '#8FA6A0',
  dim: 'rgba(238,245,242,.44)',
  line: 'rgba(238,245,242,.12)',
  lineSoft: 'rgba(238,245,242,.06)',
  orangeText: '#35C7A9',
  orangeInk: '#2AB89C',
  orangeSoft: 'rgba(19,156,130,.22)',
  orangeTrack: 'rgba(19,156,130,.32)',
  onOrange: '#081C17',
  track: 'rgba(238,245,242,.14)',
  done: 'rgba(238,245,242,.42)',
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

/** 关键词浅青底高亮 */
export const MARK: CSSProperties = {
  background: 'rgba(19,156,130,.22)',
  padding: '0 .08em',
  borderRadius: 6,
  color: C.ink,
};

export const CHIP_Y: CSSProperties = {
  background: C.orange,
  color: C.onAccent,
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
  boxShadow: '0 12px 32px rgba(0,0,0,.28)',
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
