import type {CSSProperties} from 'react';

/**
 * 蓝色科技风主题（v4 默认视觉基准）
 * 深蓝渐变底 #041549 + 顶部光晕 + 光束 + 粒子；玻璃卡片；白字 + 黄高亮 #FFE23A + 青 #37D5FF。
 * 与 dark 主题同契约（kind = 'dark'，亮字深底），可直接用于 v2 场景与 FcCover。
 */
export const C = {
  bg: '#041549',
  paper: '#0A2160',
  panel: 'rgba(255,255,255,.10)',
  panel2: 'rgba(255,255,255,.16)',
  ink: '#FFFFFF',
  inkSoft: '#D6E4FF',
  muted: 'rgba(214,228,255,.72)',
  dim: 'rgba(214,228,255,.45)',
  line: 'rgba(255,255,255,.22)',
  lineSoft: 'rgba(255,255,255,.12)',
  // 主强调黄 + 辅助青/蓝/绿
  yellow: '#FFE23A',
  yellowDeep: '#FFC61A',
  red: '#FF3B4E',
  orange: '#FF9F43',
  blue: '#7DB7FF',
  green: '#10B981',
  // 兼容旧命名
  amber: '#FFE23A',
  amberDeep: '#FFC61A',
  cyan: '#37D5FF',
  // 兼容 fcloop 主题遗留 key（部分场景仍引用）
  beige: '#0A2160',
  sand: 'rgba(255,255,255,.10)',
  sandSoft: 'rgba(255,255,255,.16)',
  orangeText: '#37D5FF',
  orangeInk: '#37D5FF',
  orangeSoft: 'rgba(55,213,255,.16)',
  orangeTrack: 'rgba(55,213,255,.28)',
  onOrange: '#06143F',
  track: 'rgba(255,255,255,.16)',
  done: 'rgba(255,255,255,.42)',
  white: '#FFFFFF',
  // 深色字（压在黄/亮色块上）
  onAccent: '#06143F',
  onRed: '#FFFFFF',
  // 字幕 / 品牌条 tokens
  capHl: '#FFE23A',
  capSpoken: '#37D5FF',
  capInk: '#FFFFFF',
  capStroke: '#06143F',
  divider: 'rgba(255,255,255,.25)',
  barText: 'rgba(255,255,255,.9)',
  chipBg: 'rgba(55,213,255,.18)',
  glow: 'radial-gradient(900px 700px at 50% -6%, rgba(70,150,255,.55), transparent 64%), radial-gradient(760px 560px at 0% 104%, rgba(40,110,255,.35), transparent 64%)',
  glowShadow: 'rgba(37,99,235,.55)',
  grad: 'linear-gradient(135deg, #37D5FF 0%, #3D6EFF 52%, #6C3DF4 100%)',
  gradGreen: 'linear-gradient(109deg, #10B981 0%, #37D5FF 100%)',
};

/** FC 品牌常量：黄底黑框，永不随主题变 */
export const FC_BRAND = {
  yellow: '#FFE600',
  ink: '#16120D',
};

export const FONT = '"Noto Sans CJK SC", "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif';
/** 标题大字：得意黑（斜体高瘦，短视频网感）；字幕/正文仍用 FONT */
export const TITLE_FONT = '"Smiley Sans Oblique", "Noto Sans CJK SC", sans-serif';
export const SERIF = '"Noto Serif CJK SC", "Noto Serif SC", serif';
export const MONO = '"Noto Sans Mono CJK SC", "DejaVu Sans Mono", monospace';

/** 荧光笔高亮（青色光带） */
export const MARK: CSSProperties = {
  background: 'linear-gradient(180deg, transparent 12%, rgba(55,213,255,.34) 12%, rgba(55,213,255,.34) 90%, transparent 90%)',
  padding: '0 .08em',
  color: C.ink,
};

/** 亮色底深色字块（主强调：黄底深蓝字） */
export const CHIP_Y: CSSProperties = {
  background: C.yellow,
  color: C.onAccent,
  padding: '0 .14em',
  borderRadius: 12,
};

/** 渐变底深色字块 */
export const CHIP_K: CSSProperties = {
  background: C.grad,
  color: C.onAccent,
  padding: '0 .14em',
  borderRadius: 12,
};

/** 玻璃卡片 */
export const STICKER: CSSProperties = {
  background: C.panel,
  border: '2px solid rgba(120,200,255,.38)',
  borderRadius: 22,
  boxShadow: '0 18px 44px rgba(0,8,40,.45)',
  backdropFilter: 'blur(10px)',
};

export const OUTLINE: CSSProperties = {
  WebkitTextStroke: `10px ${C.capStroke}`,
  paintOrder: 'stroke fill',
  textShadow: '0 8px 26px rgba(0,0,0,.55)',
};

export const GOLD: CSSProperties = {
  background: C.grad,
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
};

export type {Beat, KChar, Caption, SceneProps, PromoData} from '../types';

export const kind = 'dark' as const;
