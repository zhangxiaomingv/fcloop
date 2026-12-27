/**
 * fcloop 视频视觉系统 · 统一配置
 * ------------------------------------------------------------------
 * 所有 fcloop 组件（BrandHeader / VideoStage / SubtitlePanel /
 * HighlightText / ProgressIndicator / BrandOutro / FCLoopLayout）
 * 只从这里取色值、字体、间距、尺寸、圆角与动效参数。
 * 换肤 / 换尺度只需要改本文件，不必改组件。
 *
 * 品牌原则：统一品牌，灵活表达；让内容成为主角，让品牌自然被记住。
 * 配色配比目标：暖米色 ≈70% / 墨色+暖灰 ≈20% / 品牌橙 ≈10%（只做点缀）。
 */

import {DEFAULT_BRAND_KIT, deriveChrome, paletteFor, resolveBrandKit} from './brand';
export type {BrandCore, BrandKit} from './brand';
export {BRAND_PRESETS, DEFAULT_BRAND_KIT, alpha, normalizeHex, resolveBrandKit} from './brand';

export type FCLoopTheme = typeof FCLOOP_THEME;

const CLAMP = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

export const FCLOOP_THEME = {
  name: 'fcloop',

  /* ============================ 色彩 ============================ */
  color: {
    // 品牌主色（来自设计规范，不要随意改色相）
    beige: '#F5F0E6', // 暖米色：画布主背景（≈70%）
    sand: '#E8DDC9', // 浅沙色：次级面 / 分隔 / 卡片底
    sandDeep: '#EFE6D6', // 素材占位底
    ink: '#252525', // 深墨色：标题 / 正文 / 大块内容（≈20%）
    orange: '#F47732', // 品牌橙：仅用于关键词、进度、小面积点缀（≈10%）
    warmGray: '#858078', // 暖灰：辅助图形 / 非关键信息

    // 衍生色（由上面五色推导，保证对比度）
    bg: '#F5F0E6',
    sandSoft: '#EDE3D1', // 字幕面板 / 浅底卡片
    surface: '#FBF8F1', // 内容窗口 / 卡片纸面
    surfaceBright: '#FFFDF9', // 演示窗口纸面
    inkSoft: '#4A4640', // 正文次级
    muted: '#6E685F', // 小字辅助（对米色 4.85:1）
    dim: 'rgba(37,37,37,0.44)',
    line: 'rgba(37,37,37,0.12)',
    lineSoft: 'rgba(37,37,37,0.06)',
    orangeText: '#D9571A', // 标题级橙色关键词（大字对米色 3.47:1）
    orangeInk: '#C94E12', // 字幕/小字橙色关键词（对浅沙 3.6:1）
    orangeSoft: 'rgba(244,119,50,0.14)', // 关键词浅橙底
    orangeTrack: 'rgba(244,119,50,0.22)',
    onOrange: '#252525', // 橙底上的字（5.5:1）
    track: 'rgba(37,37,37,0.12)', // 进度条底槽
    done: 'rgba(37,37,37,0.34)', // 已完成进度
    white: '#FFFFFF',
  },

  /* ============================ 字体 ============================ */
  font: {
    // 现代中文无衬线：本机 / 无头渲染都可用（Noto Sans CJK SC 已装系统字体）
    sans: '"Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
    // 英文品牌字标 / 数字用同一现代无衬线，保持干净
    brand: '"Noto Sans CJK SC", "Noto Sans SC", "PingFang SC", "Helvetica Neue", Arial, sans-serif',
    mono: '"Noto Sans Mono CJK SC", "JetBrains Mono", "DejaVu Sans Mono", monospace',
    weight: {
      regular: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
      heavy: 900, // 标题 / 字幕（Noto Sans CJK SC 无 800 时回退 Bold/Black）
    },
  },

  /* ============================ 版式 ============================ */
  layout: {
    width: 1080,
    height: 1920,
    safeX: 54,
    // 竖屏安全区层级（非等高三分）：顶部品牌+标题 → 4:3 内容窗口（主角）→ 字幕面板紧贴底边 → 底部平台安全区
    zones: {
      top: {y: 0, h: 358}, // 顶部品牌 + 标题（内容实际到 ~327）
      module: {y: 440, h: 756 + 236}, // 中部 4:3 内容窗口 + 字幕面板（一体）
      bottom: {y: 1432, h: 488}, // 底部留白：抖音 / 视频号底部 UI 安全区 ≈25%
    },
    brandRow: {y: 60, h: 48, logo: 48, logoRadius: 13, wordmark: 34, gap: 14},
    category: {size: 27, dot: 9, gap: 12},
    title: {y: 132, w: 972, maxLines: 2},
    // 内容窗口上方信息行（位于进度条之上）
    stageMeta: {x: 54, y: 358, w: 972, h: 36},
    // 4:3 内容窗口：1008×756 恰好 4:3；底边 = y + h = 1196，字幕面板从这里开始
    stage: {x: 36, y: 440, w: 1008, h: 756, radius: 30},
    // 分段进度条位于内容窗口上方，不隔断内容窗口与字幕
    progress: {x: 54, y: 404, w: 972, h: 7, gap: 10, radius: 4},
    // 字幕面板：x / w / top 不再独立配置——由 getStageRect() 的内容窗口底边与宽度推导，
    // 与内容窗口同宽同边、上下圆角拼接成一体。padRight 加大到 132，让正文避开右侧互动按钮列。
    subtitle: {
      minH: 236,
      radius: 30, // 与 stage.radius 一致，拼成统一圆角
      padTop: 38,
      padBottom: 38,
      padLeft: 46,
      padRight: 132,
      accentW: 8,
      accentH: 60,
    },
  },

  /* ============================ 字号 ============================ */
  size: {
    // 标题按字数自适应（取不超过 maxLines 行的最大档）
    title: [
      {max: 9, px: 94},
      {max: 13, px: 84},
      {max: 18, px: 74},
      {max: 999, px: 66},
    ],
    titleLineHeight: 1.16,
    brandWordmark: 34,
    category: 27,
    stageMeta: 26,
    // 字幕 1–2 行，按字数自适应
    subtitle: [
      {max: 11, px: 64},
      {max: 15, px: 60},
      {max: 19, px: 54},
      {max: 999, px: 48},
    ],
    subtitleLineHeight: 1.38,
    // 内容窗口内部字号（均由各 stage 读取）
    stage: {
      h1: 46,
      h2: 34,
      body: 25,
      small: 21,
      tiny: 18,
      index: 44,
      terminal: 23,
      quote: 44,
    },
    outro: {logo: 132, wordmark: 94, slogan: 34, sub: 24, ctaLead: 74, cta: 54},
  },

  /* ============================ 圆角 ============================ */
  radius: {
    stage: 30,
    card: 22,
    cardSm: 16,
    panel: 34,
    pill: 999,
    chip: 10,
    logo: 13,
  },

  /* ============================ 间距 ============================ */
  spacing: {
    xs: 8,
    sm: 14,
    md: 22,
    lg: 32,
    xl: 44,
    stagePad: 40,
    cardPad: 28,
  },

  /* ============================ 阴影 / 描边 ============================ */
  shadow: {
    stage: '0 18px 48px rgba(37,37,37,0.10), 0 2px 6px rgba(37,37,37,0.05)',
    card: '0 8px 24px rgba(37,37,37,0.07)',
    cardLift: '0 14px 34px rgba(37,37,37,0.10)',
    panel: '0 8px 26px rgba(37,37,37,0.06)',
  },
  border: {
    hairline: '1.5px solid rgba(37,37,37,0.10)',
    soft: '1px solid rgba(37,37,37,0.07)',
  },

  /* ============================ 动效 ============================ */
  // 统一缓动：快起慢收，不做回弹 / 闪烁；所有组件共用同一套节奏
  motion: {
    easeOut: [0.16, 1, 0.3, 1] as [number, number, number, number],
    easeInOut: [0.65, 0, 0.35, 1] as [number, number, number, number],
    // 时长（帧 @30fps）
    dur: {
      brand: 14,
      title: 16,
      stage: 16,
      stageMeta: 12,
      card: 14,
      item: 14,
      subtitle: 8,
      caption: 6,
      progress: 10,
      outroLogo: 18,
      outroText: 16,
      chart: 22,
      line: 16,
      page: 16,
    },
    // 位移幅度（px）
    shift: {
      title: 22,
      stage: 26,
      item: 18,
      subtitle: 14,
      small: 10,
    },
    // 卡片 / 要点之间的交错间隔（帧）
    stagger: {
      item: 4,
      fast: 2,
    },
    // 内容窗口切换：极轻微推近，不花哨
    stageScaleFrom: 0.985,
  },

  /* ============================ 品牌资产 ============================ */
  brand: {
    // 2026-12-27 用户：以后不出 FC 的 logo 图（只留 fcloop 字标）
    showLogo: false,
    // 2026-12-27 用户：以后取消右上角栏目名（科技解读等）与合规小标签（AI 生成 / 含营销信息）
    showCategory: false,
    showDisclosure: false,
    logoFile: 'fc-mark.png', // 粉紫渐变 fcloop 标，品牌资产不重新着色
    name: 'fcloop',
    slogan: '让内容持续生产。',
    // 固定片尾文案（2026-12-27 用户定）：画面与口播统一用它；spec 的 outro beat.text 也写同一句
    outroCta: '关注我，教你搭建一套自己的自媒体系统。',
    descriptor: 'AI 驱动的内容生产系统',
  },
} as const;

export const CLAMP_OPT = CLAMP;

/** 仅暴露给组件使用的便捷引用（对象引用稳定） */
export const T = FCLOOP_THEME;

const DEFAULT_COLOR = {...FCLOOP_THEME.color};
const DEFAULT_SHADOW = {...FCLOOP_THEME.shadow};
const DEFAULT_BORDER = {...FCLOOP_THEME.border};

/**
 * 应用品牌色系统（spec.meta.brandKit）：原地改写 T.color / T.shadow / T.border。
 * 模块级 `const C = T.color` 持有同一对象引用，因此换肤对全部组件生效。
 * 不传 / 非法 → 复位到默认暖米橙。
 */
export function applyBrandKit(input?: any) {
  const kit = resolveBrandKit(input);
  const color = paletteFor(kit, DEFAULT_COLOR as any);
  Object.assign(FCLOOP_THEME.color as any, color);
  const isDefault = color.bg === DEFAULT_COLOR.bg && color.ink === DEFAULT_COLOR.ink && color.orange === DEFAULT_COLOR.orange;
  const chrome = isDefault ? {shadow: DEFAULT_SHADOW, border: DEFAULT_BORDER} : deriveChrome(color.ink);
  Object.assign(FCLOOP_THEME.shadow as any, chrome.shadow);
  Object.assign(FCLOOP_THEME.border as any, chrome.border);
  return kit || DEFAULT_BRAND_KIT;
}
/** 4:3 内容窗口的实际矩形（px）；字幕面板的 top 由它的底边（bottom）动态推导 */
export const getStageRect = (s: {x: number; y: number; w: number; h: number} = FCLOOP_THEME.layout.stage) => ({
  x: s.x,
  y: s.y,
  w: s.w,
  h: s.h,
  right: s.x + s.w,
  bottom: s.y + s.h,
});
