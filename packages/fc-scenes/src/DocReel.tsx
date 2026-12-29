// 文档流（doc-reel）：竖屏 1080×1920 的「文章截图 + 高亮/圈注 + 大字批注」纪录片式叙事。
// 纯数据驱动：脚本写在 spec.meta.docreel = {chapters?: {beatId: 标签}, shots: [{type, from, to, fadeIn?, fadeOut?, props}]}。
//   from/to 可用秒数或锚点：@beatId（该 beat 开始）、@beatId.end、@end（片尾），可带 ±偏移，如 "@expert.end"、"@hook+2.1"、"@end+0.5"。
//   shot 内所有时间（at 等）同样是「秒数 = 相对 shot.from」或锚点（绝对时间）。
//   docStage.props.img 是相对 public/ 的截图路径。
import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Sequence,
  interpolate,
  interpolateColors,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {BlueBackground} from './blue-ui';

/* ============================ 设计 token ============================
   dark = 旧 DocReel v2 文档流默认（模块初始值，不调用 applyDocTheme 时保持）；
   blue = 蓝色科技风基准（深蓝渐变底 + 玻璃卡片 + 白字 + 黄高亮 #FFE23A + 青 #37D5FF），
   Compositor(v3/v4) 在入口 applyDocTheme() 切换。 */
const C_BASE: Record<string, string> = {
  bg: '#07090D',
  paper: '#0E1218',
  panel: '#161B24',
  panel2: '#1C2330',
  ink: '#F2F6FA',
  inkSoft: '#C9D4E0',
  muted: 'rgba(226,236,246,.62)',
  dim: 'rgba(226,236,246,.38)',
  line: 'rgba(255,255,255,.14)',
  cyan: '#00C3FF',
  blue: '#95AAFE',
  pink: '#FEA5FE',
  green: '#35C838',
  red: '#FF3B30',
  yellow: '#FFE600',
  onAccent: '#04121A',
  // 语义 token（dark 默认 → applyDocTheme 后切 blue）
  accentSoft: 'rgba(0,195,255,.13)',
  accentBorder: 'rgba(0,195,255,.45)',
  accentText: '#8BE6FF',
  accentLine: 'rgba(0,195,255,.14)',
  accentPill: 'rgba(0,195,255,.12)',
  accentRgb: '0,195,255',
  hl: '#FFE600',
  hlDim: 'rgba(255,230,0,.62)',
  captionText: '#FFFFFF',
  captionDim: 'rgba(255,255,255,.40)',
  captionShadow: '0 4px 0 #05070B, 0 0 18px rgba(0,0,0,.92), 0 0 40px rgba(0,0,0,.6)',
  badgeBg: 'rgba(22,27,36,.85)',
  footerInk: 'rgba(226,236,246,.60)',
  progressTrack: 'rgba(255,255,255,.08)',
  bgGlowA: 'rgba(0,195,255,.16)',
  bgGlowB: 'rgba(254,165,254,.11)',
  bgGrid: 'rgba(255,255,255,.03)',
  fadeRgb: '7,9,13',
  fadeSolid: '#07090D',
  codeBg: '#0B0F16',
  codeText: '#DCE6F2',
  codeHlBg: 'rgba(0,195,255,.14)',
  terminalBg: '#0A0E14',
  terminalText: '#DCE6F2',
  mediaBg: '#0B0F16',
  barBg: 'rgba(255,255,255,.06)',
  annotationShade: 'rgba(7,9,13,.5)',
  annotationLabelInk: '#07090D',
  chartBarBg: 'linear-gradient(90deg,#2B3A55,#4C66A0)',
  statDeltaBg: 'rgba(53,200,56,.14)',
  statDeltaBorder: 'rgba(53,200,56,.5)',
  fallbackBorder: 'rgba(255,255,255,.25)',
  fallbackText: '#C9D4E0',
  shadowCard: '0 24px 60px rgba(0,0,0,.45)',
  shadowMedia: '0 26px 70px rgba(0,0,0,.5)',
  gradA: '#00C3FF',
  gradB: '#95AAFE',
  gradC: '#FEA5FE',
};

/* 蓝色科技风基准（深蓝渐变底 #041549 + 玻璃卡片 + 白字 + 黄高亮 #FFE23A + 青 #37D5FF） */
export const BLUE_TOKENS: Record<string, string> = {
  bg: '#041549',
  paper: 'rgba(255,255,255,.08)',
  panel: 'rgba(255,255,255,.10)',
  panel2: 'rgba(255,255,255,.16)',
  ink: '#FFFFFF',
  inkSoft: '#D6E4FF',
  muted: 'rgba(214,228,255,.72)',
  dim: 'rgba(214,228,255,.45)',
  line: 'rgba(255,255,255,.22)',
  cyan: '#37D5FF',
  blue: '#7DB7FF',
  pink: '#C9A7FF',
  green: '#10B981',
  red: '#FF3B4E',
  yellow: '#FFE23A',
  onAccent: '#06143F',
  accentSoft: 'rgba(55,213,255,.16)',
  accentBorder: 'rgba(55,213,255,.55)',
  accentText: '#8BE6FF',
  accentLine: 'rgba(55,213,255,.22)',
  accentPill: 'rgba(55,213,255,.14)',
  accentRgb: '55,213,255',
  hl: '#FFE23A',
  hlDim: 'rgba(255,226,58,.55)',
  captionText: '#FFFFFF',
  captionDim: 'rgba(255,255,255,.45)',
  captionShadow: '0 6px 20px rgba(0,0,0,.55)',
  captionStroke: '10px #06143F',
  badgeBg: 'rgba(255,255,255,.12)',
  footerInk: 'rgba(214,228,255,.75)',
  progressTrack: 'rgba(255,255,255,.16)',
  bgGlowA: 'rgba(70,150,255,.62)',
  bgGlowB: 'rgba(60,150,255,.30)',
  bgGrid: 'rgba(255,255,255,0)',
  fadeRgb: '2,11,43',
  fadeSolid: '#020B2B',
  codeBg: '#061440',
  codeText: 'rgba(230,240,255,.92)',
  codeHlBg: 'rgba(55,213,255,.20)',
  terminalBg: '#04102F',
  terminalText: 'rgba(230,240,255,.90)',
  mediaBg: 'rgba(255,255,255,.08)',
  barBg: 'rgba(255,255,255,.10)',
  annotationShade: 'rgba(2,11,43,.62)',
  annotationLabelInk: '#06143F',
  chartBarBg: 'linear-gradient(90deg,#1E4FB8,#37D5FF)',
  statDeltaBg: 'rgba(16,185,129,.16)',
  statDeltaBorder: 'rgba(16,185,129,.5)',
  fallbackBorder: 'rgba(255,255,255,.28)',
  fallbackText: '#D6E4FF',
  shadowCard: '0 16px 40px rgba(0,8,40,.45)',
  shadowMedia: '0 24px 60px rgba(0,8,40,.55)',
  gradA: '#37D5FF',
  gradB: '#3D6EFF',
  gradC: '#6C3DF4',
};
/** 旧名保留（fcloop 墨绿主题已删除） */
export const WARM_TOKENS = BLUE_TOKENS;

/* 竖屏玻璃内容区（16:9 深蓝玻璃卡片）内的 token：亮字深底，黄高亮 + 青色强调。
   只覆盖需要变的颜色 token，Compositor 渲染竖屏 beat 时调用 setRenderScope('content') 启用；常驻 UI 与横屏保持 chrome。 */
export const CONTENT_TOKENS: Record<string, string> = {
  bg: '#071B52',
  paper: 'rgba(255,255,255,.08)',
  panel: 'rgba(255,255,255,.09)',
  panel2: 'rgba(255,255,255,.14)',
  ink: '#FFFFFF',
  inkSoft: '#D6E4FF',
  muted: 'rgba(214,228,255,.75)',
  dim: 'rgba(214,228,255,.50)',
  line: 'rgba(150,205,255,.30)',
  cyan: '#37D5FF',
  blue: '#7DB7FF',
  pink: '#C9A7FF',
  green: '#34D399',
  red: '#FF5A6E',
  yellow: '#FFE23A',
  onAccent: '#06143F',
  accentSoft: 'rgba(55,213,255,.16)',
  accentBorder: 'rgba(55,213,255,.55)',
  accentText: '#8BE6FF',
  accentLine: 'rgba(55,213,255,.24)',
  accentPill: 'rgba(55,213,255,.14)',
  accentRgb: '55,213,255',
  hl: '#FFE23A',
  hlDim: 'rgba(255,226,58,.55)',
  badgeBg: 'rgba(255,255,255,.12)',
  barBg: 'rgba(255,255,255,.10)',
  chartBarBg: 'linear-gradient(90deg,#2B63D9,#37D5FF)',
  statDeltaBg: 'rgba(52,211,153,.16)',
  statDeltaBorder: 'rgba(52,211,153,.5)',
  fallbackBorder: 'rgba(255,255,255,.28)',
  fallbackText: '#D6E4FF',
  shadowCard: '0 16px 40px rgba(0,8,40,.45)',
  shadowMedia: '0 24px 60px rgba(0,8,40,.55)',
  mediaBg: 'rgba(255,255,255,.08)',
  annotationShade: 'rgba(2,11,43,.62)',
  annotationLabelInk: '#FFFFFF',
};

/* 渲染作用域：'content' = 竖屏白色内容区（组件取 CONTENT_TOKENS）；'chrome' = 背景/字幕/页眉等常驻 UI。
   依赖 React 深度优先同步渲染顺序：BeatView 渲染时置 content，之后的常驻 UI 组件各自置回 chrome。 */
let _renderScope: 'chrome' | 'content' = 'chrome';
export const setRenderScope = (s: 'chrome' | 'content') => {
  _renderScope = s;
};

export const C: Record<string, string> = new Proxy(C_BASE, {
  get(target, key, recv) {
    if (_renderScope === 'content' && typeof key === 'string' && key in CONTENT_TOKENS) return CONTENT_TOKENS[key];
    return Reflect.get(target, key, recv);
  },
});

let _docTheme = 'dark';
export const isBlue = () => _docTheme === 'blue';
/** Compositor(v3/v4) 入口调用：切到蓝色科技风基准；DocReel(v2) 不调用则保持 dark */
export function applyDocTheme(_name?: string) {
  Object.assign(C, BLUE_TOKENS);
  _docTheme = 'blue';
}

export const FONT = '"Noto Sans CJK SC", "Noto Sans SC", "PingFang SC", sans-serif';
export const TITLE = '"Smiley Sans Oblique", "Noto Sans CJK SC", sans-serif';
export const SERIF = '"Noto Serif CJK SC", "Noto Serif SC", serif';
export const MONO = '"Noto Sans Mono CJK SC", "DejaVu Sans Mono", monospace';
export const GRAD = 'linear-gradient(135deg,var(--fc-grad-a,#00C3FF) 0%,var(--fc-grad-b,#95AAFE) 52%,var(--fc-grad-c,#FEA5FE) 100%)';
export const gradText: React.CSSProperties = {
  backgroundImage: GRAD,
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
  WebkitTextFillColor: 'transparent',
};
const FAMS: Record<string, string> = {FONT, TITLE, SERIF, MONO};
const fam = (f?: string) => (f ? FAMS[f] || f : FONT);

/* 颜色 token：名字（red/cyan/muted/…）或直接 #hex；也可用单字母简写 */
const COLORS = (): Record<string, string | null> => ({
  g: null,
  c: C.cyan,
  r: C.red,
  s: C.red,
  y: C.yellow,
  m: C.muted,
  d: C.dim,
  p: C.pink,
  b: C.blue,
  k: C.ink,
  o: C.inkSoft,
  G: C.green,
});
export const col = (v: any, d: string): string => (v == null ? d : COLORS()[v] ?? C[v] ?? String(v));

/* 行内标记：[[g|渐变]] [[c|青]] [[r|红]] [[s|红删除线]] [[y|黄]] [[m|灰]] [[p|粉]] [[b|蓝]] [[k|白]] [[o|浅灰]] [[d|暗]] [[G|绿]]，前缀 * 表加粗，例如 [[*c|LLM]] */
export const rich = (text: any, key = 'x'): React.ReactNode => {
  const src = String(text ?? '');
  const out: React.ReactNode[] = [];
  const re = /\[\[(\*?)([A-Za-z#0-9]+)\|([\s\S]*?)\]\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const bold = m[1] === '*';
    const tok = m[2];
    const style: React.CSSProperties = {};
    if (tok === 'g') Object.assign(style, gradText);
    else if (tok === 's') Object.assign(style, {color: C.red, textDecoration: 'line-through', textDecorationThickness: 8});
    else {
      const c = COLORS[tok] ?? C[tok] ?? (tok.startsWith('#') ? tok : undefined);
      if (c) style.color = c;
    }
    if (bold) style.fontWeight = 700;
    out.push(
      <span key={`${key}-${i++}`} style={style}>
        {m[3]}
      </span>
    );
    last = re.lastIndex;
  }
  if (last < src.length) out.push(src.slice(last));
  return out;
};

/* ============================ 数学小工具 ============================ */
export const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
export const lin = (t: number, a: number, b: number) => (b <= a ? (t >= b ? 1 : 0) : interpolate(t, [a, b], [0, 1], clamp));
export const easeOut = (t: number, a: number, b: number) =>
  b <= a ? (t >= b ? 1 : 0) : interpolate(t, [a, b], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
export const easeIO = (t: number, a: number, b: number) =>
  b <= a ? (t >= b ? 1 : 0) : interpolate(t, [a, b], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
export const pop = (t: number, a: number, d = 0.32) => interpolate(t, [a, a + d], [0, 1], {...clamp, easing: Easing.out(Easing.back(1.7))});
export const stampEase = (t: number, a: number) => interpolate(t, [a, a + 0.22], [1.9, 1], {...clamp, easing: Easing.out(Easing.cubic)});

type CamKey = {t: number; x: number; y: number; s: number};
const camera = (t: number, keys: CamKey[]): {x: number; y: number; s: number} => {
  if (!keys.length) return {x: 0, y: 0, s: 1};
  if (t <= keys[0].t) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (t <= b.t) {
      const p = easeIO(t, a.t, b.t);
      return {x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, s: a.s + (b.s - a.s) * p};
    }
  }
  return keys[keys.length - 1];
};

/* ============================ 锚点解析 ============================ */
export function resolveAnchor(v: any, ctx: {beats: any[]; total: number}): number {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim();
  const m = /^@([A-Za-z0-9_-]+)(\.end)?([+-]\d*\.?\d+)?$/.exec(s);
  if (!m) throw new Error(`docreel 时间/锚点格式非法: "${v}"（示例: 1.5 或 "@hook" / "@hook+2.1" / "@expert.end" / "@end"）`);
  const id = m[1];
  let base: number;
  if (id === 'end') base = ctx.total;
  else {
    const b = (ctx.beats || []).find((x) => x && x.id === id);
    if (!b) throw new Error(`docreel 锚点引用了不存在的 beat "${id}"`);
    base = m[2] ? b.end : b.start;
  }
  return base + (m[3] ? parseFloat(m[3]) : 0);
}

/* ============================ 分段包装：本地帧 → 绝对秒 ============================ */
const SegInner: React.FC<{
  from: number;
  to: number;
  fadeIn: number;
  fadeOut: number;
  fps: number;
  children: (p: {t: number; dur: number}) => React.ReactNode;
}> = ({from, to, fadeIn, fadeOut, fps, children}) => {
  const f = useCurrentFrame();
  const t = from + f / fps;
  const dur = to - from;
  const ft = f / fps;
  const a = fadeIn > 0 ? lin(ft, 0, fadeIn) : 1;
  const b = fadeOut > 0 ? 1 - lin(ft, dur - fadeOut, dur) : 1;
  const op = Math.min(a, b);
  const ty = fadeIn > 0 ? (1 - easeOut(ft, 0, fadeIn)) * 28 : 0;
  return <AbsoluteFill style={{opacity: op, transform: `translateY(${ty}px)`}}>{children({t, dur})}</AbsoluteFill>;
};

export const Seg: React.FC<{
  from: number;
  to: number;
  fadeIn?: number;
  fadeOut?: number;
  children: (p: {t: number; dur: number}) => React.ReactNode;
}> = ({from, to, fadeIn = 0.14, fadeOut = 0.06, children}) => {
  const {fps} = useVideoConfig();
  const fromF = Math.max(0, Math.round(from * fps));
  const durF = Math.max(1, Math.round((to - from) * fps));
  return (
    <Sequence from={fromF} durationInFrames={durF}>
      <SegInner from={from} to={to} fadeIn={fadeIn} fadeOut={fadeOut} fps={fps}>
        {children}
      </SegInner>
    </Sequence>
  );
};

/* ============================ 背景 / 顶栏 / 字幕 / 页脚 / 进度条 ============================ */
export const Bg: React.FC = () => {
  setRenderScope('chrome');
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // 蓝色科技风：渐变 + 顶部光晕 + 光束 + 粒子 + 暗角
  if (isBlue()) {
    return (
      <AbsoluteFill style={{background: C.bg}}>
        <BlueBackground f={frame} fps={fps} />
      </AbsoluteFill>
    );
  }
  const dx = Math.sin(frame / 90) * 40;
  const dy = Math.cos(frame / 110) * 30;
  return (
    <AbsoluteFill style={{background: C.bg}}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(820px 620px at 100% 0%, ${C.bgGlowA}, transparent 68%)`,
          transform: `translate(${dx}px, ${dy}px)`,
        }}
      />
      <AbsoluteFill style={{background: `radial-gradient(720px 560px at 0% 100%, ${C.bgGlowB}, transparent 70%)`}} />
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${C.bgGrid} 1px, transparent 1px), linear-gradient(90deg, ${C.bgGrid} 1px, transparent 1px)`,
          backgroundSize: '60px 60px',
        }}
      />
    </AbsoluteFill>
  );
};

/* 竖屏手机端安全区（沿用 v2 手机界面规范）：
   顶部 0–358 平台头图区；内容区 230–1196；字幕带 1196–1432；底部 1432–1920（488px）留给抖音/视频号底部 UI；
   右侧互动按钮列留 132px，正文右边界 ≤ x 948。横屏保持原版式。 */
const VSAFE = {
  captionBottom: 520, // 488 + 32：字幕底边抬到 y=1400，避开字幕带底部的进度条（1426–1432）
  captionPadLeft: 54,
  captionPadRight: 132,
  captionMaxWidth: 894,
  footerTop: 124,
  footerRight: 48,
  progressBottom: 488,
  fadeHeight: 724, // 1196 → 1920
};
const useVertical = () => {
  const {width, height} = useVideoConfig();
  return height > width;
};

export const TopBar: React.FC<{meta: any}> = ({meta}) => {
  setRenderScope('chrome');
  const frame = useCurrentFrame();
  const brand = meta?.brand || {};
  // brand.name 显式为空串时不显示品牌（undefined 才回落 fcloop）
  const brandName = brand.name === undefined ? 'fcloop' : brand.name;
  // 2026-12-27 起：视频不放 FC logo（只留字标），也不出「含营销信息 / AI 生成」角标；
  // 需要时用 meta.brand.showLogo=true / meta.brand.showDisclosure=true 显式打开。
  const showLogo = brand.showLogo === true;
  const showDisclosure = brand.showDisclosure === true;
  const d = meta?.disclosure || {};
  const labels: string[] = [];
  if (showDisclosure) {
    if (d.marketing) labels.push('含营销信息');
    if (d.ai) labels.push('AI 生成');
  }
  if (!brandName && !labels.length) return null;
  const blink = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(frame / 7));
  return (
    <div
      style={{
        position: 'absolute',
        top: 34,
        left: 48,
        right: 48,
        height: 66,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      {brandName ? (
        <div style={{display: 'flex', alignItems: 'center', gap: 18}}>
          {showLogo ? <Img src={staticFile('fc-mark.png')} style={{width: 56, height: 56, borderRadius: 15, display: 'block'}} /> : null}
          {isBlue() ? (
            <div style={{display: 'flex', alignItems: 'baseline', gap: 14}}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  background: 'rgba(255,255,255,0.96)',
                  color: '#0A2A8A',
                  fontFamily: FONT,
                  fontWeight: 900,
                  fontSize: 30,
                  letterSpacing: 2,
                  padding: '10px 22px',
                  borderRadius: 18,
                  boxShadow: '0 8px 22px rgba(0,0,0,0.35)',
                }}
              >
                <span style={{width: 14, height: 14, borderRadius: 4, background: 'linear-gradient(135deg,#FFD21E,#37D5FF)', flex: 'none'}} />
                {brandName}
              </span>
              <span style={{fontFamily: FONT, fontWeight: 600, fontSize: 22, color: C.muted}}>{brand.tagline || ''}</span>
            </div>
          ) : (
            <div style={{display: 'flex', alignItems: 'baseline', gap: 14}}>
              <span style={{fontFamily: FONT, fontWeight: 900, fontSize: 34, color: C.ink, letterSpacing: 1}}>
                {brandName}
              </span>
              <span style={{fontFamily: FONT, fontWeight: 600, fontSize: 22, color: C.muted}}>{brand.tagline || ''}</span>
            </div>
          )}
        </div>
      ) : null}
      <div style={{display: 'flex', alignItems: 'center', gap: 12, marginLeft: 'auto'}}>
        {labels.map((l) => (
          <span
            key={l}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 9,
              fontFamily: FONT,
              fontSize: 22,
              fontWeight: 800,
              color: C.inkSoft,
              background: C.badgeBg,
              border: `1.5px solid ${C.line}`,
              borderRadius: 999,
              padding: '9px 20px',
              whiteSpace: 'nowrap',
            }}
          >
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: 99,
                background: l.includes('AI') ? C.cyan : C.yellow,
                opacity: l.includes('AI') ? 0.5 + 0.5 * blink : 1,
                flex: 'none',
              }}
            />
            {l}
          </span>
        ))}
      </div>
    </div>
  );
};

export const ChapterPill: React.FC<{label: string; p: number}> = ({label, p}) => {
  setRenderScope('chrome');
  if (!label) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: 52,
        top: 122,
        height: 48,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 12,
        padding: isBlue() ? '0 28px' : '0 24px',
        borderRadius: 999,
        background: isBlue() ? 'linear-gradient(180deg,#FFEA5C 0%,#FFD21E 100%)' : C.accentSoft,
        border: isBlue() ? 'none' : `1.5px solid ${C.accentBorder}`,
        boxShadow: isBlue() ? '0 8px 22px rgba(0,0,0,0.35)' : undefined,
        fontFamily: FONT,
        fontSize: isBlue() ? 28 : 25,
        fontWeight: isBlue() ? 900 : 800,
        letterSpacing: 2,
        color: isBlue() ? '#151515' : C.accentText,
        opacity: p,
        transform: `translateX(${(1 - p) * -16}px)`,
      }}
    >
      <span style={{width: 10, height: 10, borderRadius: 99, background: isBlue() ? '#151515' : C.yellow, opacity: 0.9 + 0.1 * Math.sin(p * 9), flex: 'none'}} />
      {label}
    </div>
  );
};

export const Captions: React.FC<{data: any}> = ({data}) => {
  setRenderScope('chrome');
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const vertical = useVertical();
  const t = frame / fps;
  const cap = (data.captions || []).find((c: any) => t >= c.start - 0.03 && t <= c.end + 0.08);
  if (!cap) return null;
  const chars: any[] = cap.chars || [];
  const big = cap.text.length > 13 ? 54 : 62;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: vertical ? VSAFE.captionBottom : 176,
        display: 'flex',
        justifyContent: 'center',
        padding: vertical ? `0 ${VSAFE.captionPadRight}px 0 ${VSAFE.captionPadLeft}px` : '0 50px',
      }}
    >
      <div
        style={{
          fontFamily: FONT,
          fontWeight: 900,
          fontSize: big,
          lineHeight: 1.26,
          textAlign: 'center',
          color: C.captionText,
          letterSpacing: 1,
          maxWidth: vertical ? VSAFE.captionMaxWidth : 1000,
          textShadow: C.captionShadow,
          ...(C.captionStroke ? {WebkitTextStroke: C.captionStroke, paintOrder: 'stroke fill' as const} : {}),
        }}
      >
        {chars.map((ch: any, i: number) => {
          const s = ch.s ?? 0;
          const spoken = s > 0 && t >= s - 0.02;
          const color = ch.hl
            ? spoken
              ? C.hl
              : C.hlDim
            : spoken
              ? C.captionText
              : C.captionDim;
          const p = s > 0 ? lin(t, s - 0.02, s + 0.1) : 0;
          const sc = s > 0 && p > 0 && p < 1 ? 1 + 0.14 * (1 - p) : 1;
          return (
            <span key={i} style={{color, display: 'inline-block', whiteSpace: 'pre', transform: `scale(${sc})`}}>
              {ch.c}
            </span>
          );
        })}
      </div>
    </div>
  );
};

export const Footer: React.FC<{meta: any}> = ({meta}) => {
  setRenderScope('chrome');
  const vertical = useVertical();
  const footer = meta?.brand?.footer;
  if (!footer) return null;
  // 竖屏底部 488px 是平台 UI 安全区：落款移到顶行右侧，与章节条同行
  return (
    <div
      style={{
        position: 'absolute',
        ...(vertical
          ? {top: VSAFE.footerTop, right: VSAFE.footerRight, left: 'auto', justifyContent: 'flex-end'}
          : {left: 0, right: 0, bottom: 44, justifyContent: 'center'}),
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        fontFamily: FONT,
        fontSize: vertical ? 24 : 27,
        fontWeight: isBlue() ? 900 : 700,
        letterSpacing: 2,
        color: isBlue() ? '#0A2A8A' : C.footerInk,
        ...(isBlue()
          ? {background: 'rgba(255,255,255,0.96)', padding: '10px 22px', borderRadius: 18, boxShadow: '0 8px 22px rgba(0,0,0,0.35)'}
          : {}),
      }}
    >
      <svg width={28} height={28} viewBox="0 0 24 24" style={{display: 'block'}}>
        <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke={isBlue() ? '#0A2A8A' : C.footerInk} strokeWidth="2.4" />
        <line x1="15.6" y1="15.6" x2="21" y2="21" stroke={isBlue() ? '#0A2A8A' : C.footerInk} strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      {footer}
    </div>
  );
};

export const Progress: React.FC = () => {
  setRenderScope('chrome');
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const vertical = useVertical();
  const p = Math.min(1, frame / Math.max(1, durationInFrames - 1));
  // 竖屏进度条收进字幕带底部（y≈1426–1432），避开平台底部 UI 与右侧按钮列
  return (
    <div
      style={
        vertical
          ? {position: 'absolute', left: VSAFE.captionPadLeft, right: VSAFE.captionPadRight, bottom: VSAFE.progressBottom, height: 6, borderRadius: 3, overflow: 'hidden', background: C.progressTrack}
          : {position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, background: C.progressTrack}
      }
    >
      <div style={{height: 6, width: `${p * 100}%`, background: GRAD}} />
    </div>
  );
};

export const BottomFade: React.FC = () => {
  setRenderScope('chrome');
  const vertical = useVertical();
  // 竖屏：渐变从内容区底（y1196）开始，34%（y1442）起全底色，底部 488px 保持干净留白
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: vertical ? VSAFE.fadeHeight : 640,
        background: vertical
          ? `linear-gradient(180deg, rgba(${C.fadeRgb},0) 0%, rgba(${C.fadeRgb},.88) 22%, ${C.fadeSolid} 34%, ${C.fadeSolid} 100%)`
          : `linear-gradient(180deg, rgba(${C.fadeRgb},0) 0%, rgba(${C.fadeRgb},.80) 52%, ${C.fadeSolid} 100%)`,
        pointerEvents: 'none',
      }}
    />
  );
};

/* ============================ 文档舞台与标注 ============================ */
const DocStage: React.FC<{
  img: string;
  iw: number;
  ih: number;
  left: number;
  top: number;
  w: number;
  h: number;
  fx: number;
  fy: number;
  zoom: number;
  rotate?: number;
  children?: React.ReactNode;
}> = ({img, iw, ih, left, top, w, h, fx, fy, zoom, rotate = 0, children}) => {
  const k = (w / iw) * zoom;
  const tx = w / 2 - fx * k;
  const ty = h / 2 - fy * k;
  return (
    <div
      style={{
        position: 'absolute',
        left,
        top,
        width: w,
        height: h,
        borderRadius: 26,
        overflow: 'hidden',
        background: '#fff',
        boxShadow: '0 34px 90px rgba(0,0,0,.62), 0 0 0 1.5px rgba(255,255,255,.14)',
        transform: `rotate(${rotate}deg)`,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: iw,
          height: ih,
          transform: `translate(${tx}px, ${ty}px) scale(${k})`,
          transformOrigin: '0 0',
        }}
      >
        <Img src={staticFile(img)} style={{width: iw, height: ih, display: 'block'}} />
        {children}
      </div>
    </div>
  );
};

const BoxMark: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  p: number;
  color?: string;
  fill?: string;
  lw?: number;
  r?: number;
}> = ({x, y, w, h, p, color = C.red, fill = 'rgba(255,59,48,.08)', lw = 7, r = 10}) => {
  if (p <= 0) return null;
  const per = 2 * (w + h);
  const s = lw / 2;
  return (
    <svg style={{position: 'absolute', left: x - s, top: y - s, width: w + lw, height: h + lw, overflow: 'visible'}}>
      <rect
        x={s}
        y={s}
        width={w}
        height={h}
        rx={r}
        fill={fill}
        opacity={Math.min(1, p * 1.4)}
        stroke={color}
        strokeWidth={lw}
        strokeLinecap="round"
        strokeDasharray={per}
        strokeDashoffset={per * (1 - Math.min(1, p))}
      />
    </svg>
  );
};

const HlMark: React.FC<{x: number; y: number; w: number; h: number; p: number; color?: string}> = ({
  x,
  y,
  w,
  h,
  p,
  color = 'rgba(255,230,0,.88)',
}) => {
  if (p <= 0) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: x - 4,
        top: y - 2,
        width: w + 8,
        height: h + 4,
        background: color,
        borderRadius: 8,
        mixBlendMode: 'multiply',
        transformOrigin: 'left center',
        transform: `rotate(-0.8deg) scaleX(${p})`,
        opacity: Math.min(1, p * 3),
      }}
    />
  );
};

const StrikeMark: React.FC<{x: number; y: number; w: number; h: number; p: number; color?: string}> = ({
  x,
  y,
  w,
  h,
  p,
  color = C.red,
}) => {
  if (p <= 0) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: x - 6,
        top: y + h / 2 - 6,
        width: w + 12,
        height: 12,
        background: color,
        borderRadius: 8,
        transformOrigin: 'left center',
        transform: `rotate(-2deg) scaleX(${p})`,
        boxShadow: '0 0 12px rgba(255,59,48,.6)',
      }}
    />
  );
};

const CheckIcon: React.FC<{size?: number; color?: string}> = ({size = 56, color = '#0B2E0F'}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{display: 'block'}}>
    <path d="M4.5 12.6l5 5 10-11" fill="none" stroke={color} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const CrossIcon: React.FC<{size?: number; color?: string; lw?: number}> = ({size = 56, color = C.red, lw = 3.2}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{display: 'block'}}>
    <path d="M5 5l14 14M19 5L5 19" fill="none" stroke={color} strokeWidth={lw} strokeLinecap="round" />
  </svg>
);

type ShotProps = {p: any; t: number; R: (v: any) => number};

/* 批注块：mode = slide（上移淡入）| pop（回弹缩放）| opacity（仅淡入）| static（无动画；有 at 时至少等到 at 才显示） */
const NoteBlock: React.FC<{bl: any; t: number; R: (v: any) => number; idx: number}> = ({bl, t, R, idx}) => {
  const at = bl.at != null ? R(bl.at) : null;
  const mode = bl.mode || (at == null ? 'static' : 'slide');
  const dur = bl.dur ?? (mode === 'pop' ? 0.42 : mode === 'slide' ? 0.32 : 0.28);
  let op = 1;
  let tf: string | undefined;
  if (at != null) {
    if (mode === 'slide') {
      const q = easeOut(t, at, at + dur);
      op = q;
      tf = `translateY(${(1 - q) * 26}px)`;
    } else if (mode === 'pop') {
      const q = pop(t, at, dur);
      op = Math.min(1, q * 2);
      tf = `scale(${q})`;
    } else if (mode === 'opacity') {
      op = easeOut(t, at, at + dur);
    } else if (mode === 'static') {
      op = t >= at ? 1 : 0;
    }
  }
  return (
    <div
      key={idx}
      style={{
        marginTop: bl.marginTop ?? 0,
        fontFamily: fam(bl.family),
        fontWeight: bl.weight ?? 900,
        fontSize: bl.size ?? 48,
        color: col(bl.color, C.ink),
        letterSpacing: bl.letter ?? 0,
        lineHeight: bl.lh ?? 1.15,
        whiteSpace: 'nowrap',
        opacity: op,
        transform: tf,
        ...(bl.parts ? {display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: bl.gap ?? 26} : {}),
      }}
    >
      {bl.parts
        ? bl.parts.map((pt: any, pi: number) => {
            const st: React.CSSProperties = {
              fontFamily: fam(pt.family || bl.family),
              fontWeight: pt.weight ?? 900,
              fontSize: pt.size ?? 50,
              color: pt.grad ? undefined : col(pt.color, C.ink),
              letterSpacing: pt.letter ?? 0,
              lineHeight: pt.lh,
              whiteSpace: 'nowrap',
              ...(pt.grad ? gradText : {}),
            };
            return (
              <span key={pi} style={st}>
                {rich(pt.text, `np${idx}-${pi}`)}
              </span>
            );
          })
        : rich(bl.text, `nb${idx}`)}
    </div>
  );
};

const Notes: React.FC<{notes: any[]; t: number; R: (v: any) => number}> = ({notes, t, R}) => (
  <>
    {(notes || []).map((n, ni) => {
      const inP = n.inAt != null ? easeOut(t, R(n.inAt), R(n.inAt) + (n.inDur ?? 0.28)) : 1;
      const outP = n.outAt != null ? 1 - lin(t, R(n.outAt), R(n.outAt) + (n.outDur ?? 0.14)) : 1;
      const op = inP * outP;
      if (op <= 0) return null;
      // 面板（n.bg）：若只有一个 block，把 block 的入场动画（pop/slide/opacity）提到面板容器上，面板与内容同时出现
      const bls: any[] = n.blocks || [];
      let blocks = bls;
      let pOp = 1;
      let pTf: string | undefined;
      if (n.bg && bls.length === 1 && bls[0].at != null) {
        const bl = bls[0];
        const at = R(bl.at);
        const mode = bl.mode || 'pop';
        const dur = bl.dur ?? (mode === 'pop' ? 0.42 : 0.32);
        if (mode === 'pop') {
          const q = pop(t, at, dur);
          pOp = Math.min(1, q * 2.2);
          pTf = `scale(${q})`;
        } else if (mode === 'opacity') {
          pOp = easeOut(t, at, at + dur);
        } else if (mode === 'slide') {
          const q = easeOut(t, at, at + dur);
          pOp = q;
          pTf = `translateY(${(1 - q) * 26}px)`;
        } else if (mode === 'static') {
          pOp = t >= at ? 1 : 0;
        }
        blocks = [{...bl, at: undefined, mode: 'static'}];
      }
      const panel: React.CSSProperties = n.bg
        ? {
            width: n.width ?? 960,
            height: n.height,
            borderRadius: n.radius ?? 30,
            background: n.bg,
            border: n.border,
            boxShadow: n.shadow,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: n.gap ?? 26,
            transform: pTf,
          }
        : {};
      return (
        <div
          key={ni}
          style={{
            position: 'absolute',
            left: n.left ?? 0,
            ...(n.left == null ? {right: 0} : {}),
            top: n.top ?? 0,
            textAlign: n.align ?? 'center',
            opacity: op * pOp,
            ...panel,
          }}
        >
          {blocks.map((bl: any, bi: number) => (
            <NoteBlock key={bi} bl={bl} t={t} R={R} idx={bi} />
          ))}
        </div>
      );
    })}
  </>
);

const ROW_TONE: Record<string, React.CSSProperties> = {
  plain: {background: '#11161F', border: `1.5px solid ${C.line}`},
  green: {
    background: 'linear-gradient(135deg, rgba(53,200,56,.16), rgba(0,195,255,.10)), #0E131B',
    border: '2px solid rgba(53,200,56,.55)',
    boxShadow: '0 18px 50px rgba(53,200,56,.16)',
  },
  cyan: {
    background: 'linear-gradient(135deg, rgba(0,195,255,.18), rgba(254,165,254,.12)), #0E131B',
    border: '2px solid rgba(0,195,255,.6)',
    boxShadow: '0 22px 60px rgba(0,195,255,.2)',
  },
};

const Row: React.FC<{r: any; t: number; R: (v: any) => number}> = ({r, t, R}) => {
  const at = R(r.at);
  const isPop = r.anim === 'pop';
  const dur = r.dur ?? (isPop ? 0.42 : 0.35);
  const q = isPop ? pop(t, at, dur) : easeOut(t, at, at + dur);
  const tone = r.tone || 'plain';
  const dim = !isPop && r.dimAt != null && t > R(r.dimAt) ? r.dimFactor ?? 0.55 : 1;
  const icon = r.icon;
  return (
    <div
      style={{
        position: 'absolute',
        left: r.left ?? 60,
        top: r.top ?? 0,
        width: r.width ?? 960,
        height: r.height ?? 110,
        borderRadius: r.radius ?? (tone === 'plain' ? 26 : 28),
        display: 'flex',
        alignItems: 'center',
        gap: r.gap ?? 26,
        padding: r.padding ?? '0 34px',
        ...(ROW_TONE[tone] || ROW_TONE.plain),
        opacity: isPop ? Math.min(1, q * 2) : q * dim,
        transform: isPop ? `scale(${q})` : `translateX(${(1 - q) * (r.slideX ?? -40)}px)`,
      }}
    >
      {icon && (
        <span
          style={{
            width: icon.size ?? 54,
            height: icon.size ?? 54,
            borderRadius: 99,
            background: icon.kind === 'check' ? C.green : 'rgba(255,59,48,.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 'none',
          }}
        >
          {icon.kind === 'check' ? <CheckIcon size={icon.iconSize ?? 48} /> : <CrossIcon size={icon.iconSize ?? 34} />}
        </span>
      )}
      {(r.items || []).map((it: any, i: number) =>
        it.type === 'pill' ? (
          <span
            key={i}
            style={{
              fontFamily: fam(it.family),
              fontWeight: 900,
              fontSize: it.size ?? 44,
              color: col(it.color, C.inkSoft),
              background: it.grad ? GRAD : it.bg ?? 'rgba(255,255,255,.08)',
              borderRadius: it.radius ?? 18,
              padding: it.pad ?? '12px 26px',
              whiteSpace: 'nowrap',
            }}
          >
            {rich(it.text, `rp${i}`)}
          </span>
        ) : (
          <span
            key={i}
            style={{
              fontFamily: fam(it.family),
              fontWeight: it.weight ?? 900,
              fontSize: it.size ?? 46,
              color: col(it.color, C.ink),
              letterSpacing: it.letter ?? 0,
              lineHeight: it.lh,
              whiteSpace: 'nowrap',
              ...(it.grad ? gradText : {}),
              ...(it.strike
                ? {textDecoration: 'line-through', textDecorationColor: it.strikeColor ?? C.red, textDecorationThickness: it.strikeThickness ?? 6}
                : {}),
            }}
          >
            {rich(it.text, `rt${i}`)}
          </span>
        )
      )}
    </div>
  );
};

/* ============================ 镜头 1：文档类（docStage） ============================ */
const ShotDocStage: React.FC<ShotProps> = ({p, t, R}) => {
  const iw = p.iw ?? 1080;
  const ih = p.ih ?? 1080;
  const st = p.stage || {};
  const cam = p.camera && p.camera.length ? camera(t, p.camera.map((k: any) => ({t: R(k.at), x: k.x, y: k.y, s: k.s}))) : null;
  const fx = cam ? cam.x : st.fx ?? iw / 2;
  const fy = cam ? cam.y : st.fy ?? ih / 2;
  const zoom = cam ? cam.s : st.zoom ?? 1;

  const header = p.header;
  let headP = 0;
  if (header) headP = easeOut(t, R(header.at), R(header.at) + (header.dur ?? 0.35));

  const sticker = p.sticker;
  let stickerP = 0;
  if (sticker) stickerP = pop(t, R(sticker.at), sticker.dur ?? 0.4);

  const stamp = p.stamp;
  let stampIn = 0;
  let stampO = 0;
  if (stamp) {
    stampIn = stampEase(t, R(stamp.at));
    stampO = lin(t, R(stamp.at), R(stamp.at) + (stamp.dur ?? 0.1));
  }

  const arrow = p.arrowRow;
  let arrowP = 0;
  if (arrow) arrowP = pop(t, R(arrow.at), arrow.dur ?? 0.4);

  return (
    <AbsoluteFill>
      {header && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: header.top ?? 190,
            textAlign: 'center',
            fontFamily: fam(header.family || 'TITLE'),
            fontWeight: 900,
            fontSize: header.size ?? 62,
            color: col(header.color, C.ink),
            letterSpacing: header.letter ?? 3,
            opacity: headP,
            transform: `translateY(${(1 - headP) * 20}px)`,
          }}
        >
          {rich(header.text, 'hd')}
        </div>
      )}
      <DocStage
        img={p.img}
        iw={iw}
        ih={ih}
        left={st.left ?? 50}
        top={st.top ?? 280}
        w={st.w ?? 980}
        h={st.h ?? 380}
        fx={fx}
        fy={fy}
        zoom={zoom}
        rotate={st.rotate ?? 0}
      >
        {(p.marks || []).map((m: any, i: number) => {
          const a = R(m.at);
          const b = a + (m.dur ?? (m.kind === 'hl' ? 0.5 : m.kind === 'strike' ? 0.48 : 0.45));
          const pp = easeOut(t, a, b);
          if (m.kind === 'hl') return <HlMark key={i} x={m.x} y={m.y} w={m.w} h={m.h} p={pp} color={col(m.color, 'rgba(255,230,0,.88)')} />;
          if (m.kind === 'strike') return <StrikeMark key={i} x={m.x} y={m.y} w={m.w} h={m.h} p={pp} color={col(m.color, C.red)} />;
          return (
            <BoxMark
              key={i}
              x={m.x}
              y={m.y}
              w={m.w}
              h={m.h}
              p={pp}
              color={col(m.color, C.red)}
              fill={col(m.fill, 'rgba(255,59,48,.08)')}
              lw={m.lw ?? 7}
              r={m.r ?? 10}
            />
          );
        })}
      </DocStage>
      {sticker && (
        <div
          style={{
            position: 'absolute',
            left: sticker.left ?? 690,
            top: sticker.top ?? 116,
            padding: sticker.pad ?? '14px 30px',
            borderRadius: 999,
            background: GRAD,
            color: C.onAccent,
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: sticker.size ?? 32,
            letterSpacing: 1,
            boxShadow: '0 14px 34px rgba(0,195,255,.35)',
            transform: `scale(${stickerP}) rotate(${sticker.rotate ?? -3}deg)`,
            opacity: Math.min(1, stickerP * 2),
            whiteSpace: 'nowrap',
          }}
        >
          {rich(sticker.text, 'stk')}
        </div>
      )}
      {stamp && stampO > 0 && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: stamp.top ?? 650,
            display: 'flex',
            justifyContent: 'center',
            opacity: stampO,
            transform: `rotate(${stamp.rotate ?? -8}deg) scale(${stampIn})`,
          }}
        >
          <div
            style={{
              fontFamily: TITLE,
              fontWeight: 900,
              fontSize: stamp.size ?? 200,
              color: C.red,
              letterSpacing: stamp.letter ?? 16,
              padding: stamp.pad ?? '0 56px 14px',
              border: `${stamp.border ?? 12}px solid ${C.red}`,
              borderRadius: stamp.radius ?? 28,
              background: 'rgba(7,9,13,.72)',
              textShadow: '0 0 44px rgba(255,59,48,.55)',
              lineHeight: stamp.lh ?? 1.12,
            }}
          >
            {stamp.text}
          </div>
        </div>
      )}
      {arrow && (
        <div
          style={{
            position: 'absolute',
            left: arrow.left ?? 60,
            top: arrow.top ?? 800,
            width: arrow.width ?? 960,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 28,
            transform: `scale(${arrowP})`,
            opacity: Math.min(1, arrowP * 2),
          }}
        >
          <span
            style={{
              fontFamily: FONT,
              fontWeight: 900,
              fontSize: arrow.pillSize ?? 46,
              color: C.inkSoft,
              background: C.panel,
              border: `1.5px solid ${C.line}`,
              borderRadius: 20,
              padding: '16px 30px',
              whiteSpace: 'nowrap',
            }}
          >
            {arrow.pill}
          </span>
          <span style={{fontFamily: FONT, fontWeight: 900, fontSize: 56, color: C.cyan}}>{arrow.arrow ?? '→'}</span>
          <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: arrow.bigSize ?? 86, ...gradText, lineHeight: 1}}>
            {rich(arrow.big, 'ar')}
          </span>
        </div>
      )}
      <Notes notes={p.notes} t={t} R={R} />
      {(p.rows || []).map((r: any, i: number) => (
        <Row key={i} r={r} t={t} R={R} />
      ))}
    </AbsoluteFill>
  );
};

/* ============================ 镜头 2：四宫格类目（docTiles） ============================ */
const Tile: React.FC<{t: number; num: string; label: string; at: number; left: number; top: number; color: string}> = ({
  t,
  num,
  label,
  at,
  left,
  top,
  color,
}) => {
  const p = pop(t, at, 0.38);
  const activeGlow = Math.max(0, 1 - Math.abs(t - (at + 0.25)) / 0.6);
  return (
    <div
      style={{
        position: 'absolute',
        left,
        top,
        width: 460,
        height: 340,
        borderRadius: 32,
        background: `linear-gradient(155deg, ${color}2E 0%, #10161F 62%)`,
        border: `2px solid ${color}66`,
        boxShadow: `0 0 ${20 + activeGlow * 50}px ${color}${activeGlow > 0.2 ? '55' : '22'}`,
        overflow: 'hidden',
        transform: `scale(${p})`,
        opacity: Math.min(1, p * 2),
      }}
    >
      <div style={{position: 'absolute', left: 30, top: 24, fontFamily: MONO, fontSize: 30, fontWeight: 700, color}}>{num}</div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 86,
          textAlign: 'center',
          fontFamily: TITLE,
          fontWeight: 900,
          fontSize: 128,
          color: C.ink,
          letterSpacing: 6,
          textShadow: `0 0 36px ${color}55`,
        }}
      >
        {label}
      </div>
      <div style={{position: 'absolute', left: 30, right: 30, bottom: 26, height: 8, borderRadius: 8, background: `linear-gradient(90deg, ${color}, transparent)`}} />
    </div>
  );
};

const ShotDocTiles: React.FC<ShotProps> = ({p, t, R}) => (
  <AbsoluteFill>
    {(p.tiles || []).map((it: any, i: number) => (
      <Tile key={i} t={t} num={it.num} label={it.label} at={R(it.at)} left={it.left} top={it.top} color={col(it.color, C.cyan)} />
    ))}
  </AbsoluteFill>
);

/* ============================ 镜头 3：数据大字 + 对比柱（docStat） ============================ */
const ShotDocStat: React.FC<ShotProps> = ({p, t, R}) => {
  const value = p.value ?? 45;
  const suffix = p.suffix ?? '×';
  const countAt = R(p.countAt);
  const cnt = Math.max(1, Math.round(value * easeOut(t, countAt, countAt + (p.countDur ?? 1.0))));
  const barsP = easeOut(t, R(p.barsAt), R(p.barsAt) + (p.barsDur ?? 0.4));
  const pulseAt = p.pulseAt != null ? R(p.pulseAt) : null;
  const pk = pulseAt != null ? interpolate(t, [pulseAt, pulseAt + 0.18, pulseAt + 0.4], [0, 1, 0], clamp) : 0;
  const numS = 1 + 0.055 * pk;
  const bars: any[] = p.bars || [];
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: p.labelTop ?? 238,
          textAlign: 'center',
          fontFamily: MONO,
          fontSize: 28,
          letterSpacing: 7,
          color: C.muted,
          fontWeight: 700,
        }}
      >
        {p.label || null}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 286,
          height: 420,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `scale(${numS})`,
        }}
      >
        <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: 360, lineHeight: 1, ...gradText}}>
          {cnt}
          {suffix}
        </span>
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 700,
          textAlign: 'center',
          fontFamily: FONT,
          fontWeight: 900,
          fontSize: 58,
          letterSpacing: 12,
          color: C.ink,
        }}
      >
        {rich(p.sub, 'st')}
      </div>
      {bars.length > 0 && (<div
        style={{
          position: 'absolute',
          left: 70,
          top: 820,
          width: 940,
          height: 320,
          borderRadius: 30,
          background: '#0F141C',
          border: `1.5px solid ${C.line}`,
          padding: '30px 34px',
          opacity: barsP,
          transform: `translateY(${(1 - barsP) * 30}px)`,
        }}
      >
        {bars.map((b, i) =>
          b.grow ? (
            <div key={i} style={{display: 'flex', alignItems: 'center', gap: 22, height: 120, marginTop: 26}}>
              <span style={{width: 176, fontFamily: FONT, fontWeight: 900, fontSize: 32, color: C.ink}}>{b.label}</span>
              <div style={{flex: 1, height: 62, borderRadius: 14, background: 'rgba(255,255,255,.07)'}}>
                <div
                  style={{
                    width: `${Math.max(4, (cnt / value) * 100)}%`,
                    height: 62,
                    borderRadius: 14,
                    background: GRAD,
                    boxShadow: '0 0 26px rgba(0,195,255,.45)',
                  }}
                />
              </div>
              <span style={{width: 150, textAlign: 'right', fontFamily: TITLE, fontWeight: 900, fontSize: 68, ...gradText}}>
                {cnt}
                {suffix}
              </span>
            </div>
          ) : (
            <div key={i} style={{display: 'flex', alignItems: 'center', gap: 22, height: 100}}>
              <span style={{width: 176, fontFamily: FONT, fontWeight: 700, fontSize: 32, color: C.muted}}>{b.label}</span>
              <div style={{flex: 1, height: 46, borderRadius: 12, background: 'rgba(255,255,255,.07)'}}>
                <div style={{width: 22, height: 46, borderRadius: 12, background: 'rgba(0,195,255,.45)'}} />
              </div>
              <span style={{width: 150, textAlign: 'right', fontFamily: MONO, fontWeight: 800, fontSize: 50, color: C.muted}}>{b.display}</span>
            </div>
          )
        )}
      </div>)}
      {p.footnote && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 1184,
            textAlign: 'center',
            fontFamily: FONT,
            fontSize: 26,
            color: C.dim,
            letterSpacing: 1,
          }}
        >
          {p.footnote}
        </div>
      )}
    </AbsoluteFill>
  );
};

/* ============================ 镜头 4：金句（docQuote） ============================ */
const quoteTextW = (s: string, f: number, ls: number) => {
  const chars = Array.from(String(s || ''));
  let em = 0;
  for (const ch of chars) {
    const code = ch.codePointAt(0) || 0;
    if (ch === ' ') em += 0.32;
    else if (code < 0x2e80) em += 0.6;
    else em += 1;
  }
  return em * f + chars.length * ls;
};
// 两行金句都按可用宽度自适应字号（最大 104），避免长句从右侧被裁掉
const fitQuoteFont = (parts: {text: string; ls: number}[], maxW = 930, max = 104, min = 40) => {
  for (let f = max; f >= min; f -= 2) {
    if (parts.reduce((a, q) => a + quoteTextW(q.text, f, q.ls), 0) <= maxW) return f;
  }
  return min;
};
const ShotDocQuote: React.FC<ShotProps> = ({p, t, R}) => {
  const f1 = fitQuoteFont([{text: String(p.line1 || ''), ls: 2}]);
  const f2 = fitQuoteFont([{text: String(p.line2pre || ''), ls: 2}, {text: String(p.line2hl || ''), ls: 4}]);
  const p1 = easeOut(t, R(p.line1At), R(p.line1At) + (p.line1Dur ?? 0.45));
  const barAt = R(p.barAt ?? p.line1At);
  const line1Bar = easeOut(t, barAt, barAt + (p.barDur ?? 0.75));
  const line2At = R(p.line2At);
  const p2 = easeOut(t, line2At, line2At + (p.line2Dur ?? 0.42));
  const markAt = R(p.markAt ?? p.line2At);
  const markP = easeOut(t, markAt, markAt + (p.markDur ?? 0.95));
  const textCol = interpolateColors(markP, [0.3, 0.62], ['#FFFFFF', '#07090D']);
  const attrAt = R(p.attrAt ?? p.line2At);
  const attrP = easeOut(t, attrAt, attrAt + (p.attrDur ?? 0.4));
  const outO = p.outAt != null ? 1 - lin(t, R(p.outAt), R(p.outAt) + (p.outDur ?? 0.16)) : 1;
  return (
    <AbsoluteFill style={{opacity: outO}}>
      <div
        style={{
          position: 'absolute',
          left: 78,
          top: 318,
          fontFamily: SERIF,
          fontWeight: 900,
          fontSize: 190,
          lineHeight: 0.9,
          color: 'rgba(0,195,255,.55)',
          opacity: p1,
        }}
      >
        “
      </div>
      <div style={{position: 'absolute', left: 84, top: 500, opacity: p1, transform: `translateY(${(1 - p1) * 30}px)`}}>
        <div style={{fontFamily: SERIF, fontWeight: 900, fontSize: f1, color: C.ink, letterSpacing: 2, whiteSpace: 'nowrap'}}>
          {p.line1}
        </div>
        <div
          style={{
            marginTop: 26,
            height: 10,
            width: (p.barW ?? 660) * line1Bar,
            borderRadius: 8,
            background: GRAD,
            boxShadow: '0 0 18px rgba(0,195,255,.45)',
          }}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          left: 84,
          top: 760,
          opacity: Math.min(1, p2 * 1.6),
          transform: `translateY(${(1 - p2) * 34}px)`,
          display: 'flex',
          alignItems: 'center',
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{fontFamily: SERIF, fontWeight: 900, fontSize: f2, color: C.ink, letterSpacing: 2}}>{p.line2pre}</span>
        <span style={{position: 'relative', display: 'inline-block'}}>
          <span
            style={{
              position: 'absolute',
              left: -10,
              right: -14,
              top: 10,
              bottom: 4,
              background: C.yellow,
              borderRadius: 10,
              transformOrigin: 'left center',
              transform: `rotate(-1deg) scaleX(${Math.min(1, markP)})`,
              opacity: markP > 0 ? 1 : 0,
            }}
          />
          <span style={{position: 'relative', fontFamily: SERIF, fontWeight: 900, fontSize: f2, color: textCol, letterSpacing: 4}}>
            {p.line2hl}
          </span>
        </span>
      </div>
      {p.attr && (
        <div
          style={{
            position: 'absolute',
            right: 84,
            top: 1030,
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: 32,
            color: C.muted,
            letterSpacing: 2,
            opacity: attrP,
          }}
        >
          {p.attr}
        </div>
      )}
    </AbsoluteFill>
  );
};

/* ============================ 镜头 5：终端流程（docTerminal） ============================ */
const TermLine: React.FC<{t: number; at: number; color?: string; children: React.ReactNode; cursor?: boolean}> = ({
  t,
  at,
  color = C.inkSoft,
  children,
  cursor,
}) => {
  const p = easeOut(t, at, at + 0.18);
  const on = t >= at;
  const blink = Math.floor(t * 2.6) % 2 === 0;
  if (!on) return null;
  return (
    <div
      style={{
        fontFamily: MONO,
        fontSize: 30,
        lineHeight: 1.72,
        color,
        whiteSpace: 'pre',
        opacity: p,
        transform: `translateX(${(1 - p) * -12}px)`,
        display: 'flex',
        alignItems: 'center',
      }}
    >
      <span>{children}</span>
      {cursor && <span style={{display: 'inline-block', width: 15, height: 32, background: C.cyan, marginLeft: 6, opacity: blink ? 1 : 0.15}} />}
    </div>
  );
};

const ShotDocTerminal: React.FC<ShotProps> = ({p, t, R}) => {
  const cmdAt = R(p.cmdAt);
  const cmdDur = p.cmdDur ?? 0.55;
  const typeP = lin(t, cmdAt, cmdAt + cmdDur);
  const cmd = String(p.cmd ?? '');
  const shown = cmd.slice(0, Math.round(cmd.length * typeP));
  const typing = t >= cmdAt && t < cmdAt + cmdDur + 0.05;
  const stages: any[] = p.stages || [];
  const hot = stages.find((s) => s.hot);
  const hotP = hot ? easeOut(t, R(hot.at), R(hot.at) + 0.35) : 0;
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 188,
          textAlign: 'center',
          fontFamily: TITLE,
          fontWeight: 900,
          fontSize: 64,
          color: C.ink,
          letterSpacing: 3,
        }}
      >
        {rich(p.title, 'tt')}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 44,
          top: 290,
          width: 992,
          height: 1000,
          borderRadius: 26,
          background: '#0A0E14',
          border: '1.5px solid rgba(255,255,255,.16)',
          boxShadow: '0 30px 90px rgba(0,0,0,.6)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: 64,
            background: '#131922',
            borderBottom: '1px solid rgba(255,255,255,.1)',
            display: 'flex',
            alignItems: 'center',
            padding: '0 24px',
            position: 'relative',
          }}
        >
          <div style={{display: 'flex', gap: 10}}>
            <span style={{width: 17, height: 17, borderRadius: 99, background: '#FF5F57'}} />
            <span style={{width: 17, height: 17, borderRadius: 99, background: '#FEBC2E'}} />
            <span style={{width: 17, height: 17, borderRadius: 99, background: '#28C840'}} />
          </div>
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              textAlign: 'center',
              fontFamily: MONO,
              fontSize: 24,
              color: C.muted,
            }}
          >
            {p.windowTitle}
          </div>
        </div>
        <div style={{padding: '26px 32px'}}>
          <div style={{fontFamily: MONO, fontSize: 30, lineHeight: 1.72, color: C.ink, whiteSpace: 'pre', display: 'flex', alignItems: 'center'}}>
            <span style={{color: C.green, fontWeight: 700}}>{shown.slice(0, 1)}</span>
            <span>{shown.slice(1)}</span>
            {typing && <span style={{display: 'inline-block', width: 15, height: 32, background: C.cyan, marginLeft: 4}} />}
          </div>
          {(p.lines || []).map((l: any, i: number) => (
            <TermLine key={i} t={t} at={R(l.at)} color={col(l.color, C.inkSoft)} cursor={!!l.cursor}>
              {rich(l.text, `tl${i}`)}
            </TermLine>
          ))}
        </div>
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 30,
            display: 'flex',
            justifyContent: 'center',
            gap: 14,
            padding: '0 30px',
          }}
        >
          {stages.map((s, i) => {
            const at = R(s.at);
            const lit = t >= at;
            const lp = lit ? easeOut(t, at, at + 0.25) : 0;
            const isAI = !!s.hot;
            return (
              <span
                key={i}
                style={{
                  fontFamily: FONT,
                  fontWeight: 900,
                  fontSize: 28,
                  padding: '12px 22px',
                  borderRadius: 14,
                  whiteSpace: 'nowrap',
                  color: lit ? (isAI ? C.onAccent : '#04121A') : C.dim,
                  background: lit ? (isAI ? GRAD : 'rgba(0,195,255,.85)') : 'rgba(255,255,255,.05)',
                  border: `1.5px solid ${lit ? 'transparent' : 'rgba(255,255,255,.14)'}`,
                  transform: `scale(${0.92 + 0.08 * lp})`,
                  opacity: lit ? 1 : 0.7,
                  boxShadow: lit && isAI ? `0 0 ${26 * hotP + 8}px rgba(0,195,255,.55)` : 'none',
                }}
              >
                {s.label}
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ============================ 镜头 6：交付物 + 关注收藏（docSave） ============================ */
const FileChip: React.FC<{name: string; sub: string; at: number; t: number; left: number; top: number; color: string}> = ({
  name,
  sub,
  at,
  t,
  left,
  top,
  color,
}) => {
  const p = easeOut(t, at, at + 0.34);
  return (
    <div
      style={{
        position: 'absolute',
        left,
        top,
        width: 470,
        height: 112,
        borderRadius: 20,
        background: '#121824',
        border: `1.5px solid rgba(255,255,255,.15)`,
        display: 'flex',
        alignItems: 'center',
        gap: 20,
        padding: '0 24px',
        opacity: p,
        transform: `translateY(${(1 - p) * 26}px)`,
      }}
    >
      <svg width={46} height={54} viewBox="0 0 46 54" style={{display: 'block', flex: 'none'}}>
        <path d="M6 2h22l12 12v36a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3z" fill={`${color}22`} stroke={color} strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M28 2v12h12" fill="none" stroke={color} strokeWidth="2.6" strokeLinejoin="round" />
        <line x1="13" y1="28" x2="33" y2="28" stroke={color} strokeWidth="3" strokeLinecap="round" />
        <line x1="13" y1="37" x2="27" y2="37" stroke={color} strokeWidth="3" strokeLinecap="round" />
      </svg>
      <div>
        <div style={{fontFamily: MONO, fontWeight: 700, fontSize: 30, color: C.ink, whiteSpace: 'nowrap'}}>{name}</div>
        <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 23, color: C.muted, marginTop: 2}}>{sub}</div>
      </div>
    </div>
  );
};

const ShotDocSave: React.FC<ShotProps> = ({p, t, R}) => {
  const headlineAt = R(p.headlineAt);
  const p1 = easeOut(t, headlineAt, headlineAt + (p.headlineDur ?? 0.43));
  const bigAt = R(p.bigAt);
  const p2 = pop(t, bigAt, p.bigDur ?? 0.42);
  const saveAt = R(p.saveAt);
  const p3 = pop(t, saveAt, p.saveDur ?? 0.4);
  const brandAt = R(p.brandAt);
  const brandP = easeOut(t, brandAt, brandAt + (p.brandDur ?? 0.45));
  const beatPulse = 1 + 0.03 * Math.max(0, Math.sin((t - bigAt) * 5.2)) * (t > bigAt ? 1 : 0);
  const labelAt = R(p.labelAt);
  const labelP = easeOut(t, labelAt, labelAt + (p.labelDur ?? 0.35));
  const filesAt = R(p.filesAt);
  const files: any[] = p.files || [];
  // brand 显式传 null/false 或 name 为空串时不显示品牌行
  const brandRaw = p.brand === undefined ? {name: 'fcloop', tagline: '· 自媒体内容生产系统'} : p.brand;
  const brand = brandRaw && brandRaw.name === '' ? null : brandRaw;
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 196,
          textAlign: 'center',
          fontFamily: TITLE,
          fontWeight: 900,
          fontSize: 112,
          color: C.ink,
          letterSpacing: 4,
          opacity: p1,
          transform: `translateY(${(1 - p1) * 30}px)`,
          lineHeight: 1.1,
        }}
      >
        {rich(p.headline, 'sh')}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 350,
          textAlign: 'center',
          fontFamily: TITLE,
          fontWeight: 900,
          fontSize: 178,
          lineHeight: 1.1,
          letterSpacing: 10,
          transform: `scale(${p2 * beatPulse})`,
          opacity: Math.min(1, p2 * 2),
        }}
      >
        {rich(p.big, 'sb')}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 640,
          textAlign: 'center',
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 32,
          letterSpacing: 6,
          color: C.muted,
          opacity: labelP,
        }}
      >
        {p.label}
      </div>
      {files.map((f, i) => (
        <FileChip
          key={i}
          name={f.name}
          sub={f.sub}
          color={col(f.color, C.cyan)}
          t={t}
          at={filesAt + i * (p.fileGap ?? 0.13)}
          left={i % 2 === 0 ? 58 : 540}
          top={700 + Math.floor(i / 2) * 132}
        />
      ))}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 1150,
          display: 'flex',
          justifyContent: 'center',
          gap: 26,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            height: 112,
            padding: '0 44px',
            borderRadius: 999,
            background: GRAD,
            color: C.onAccent,
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 50,
            letterSpacing: 3,
            boxShadow: '0 18px 50px rgba(0,195,255,.42)',
            transform: `scale(${p2 * beatPulse})`,
            opacity: Math.min(1, p2 * 2),
          }}
        >
          <svg width={36} height={36} viewBox="0 0 24 24" style={{display: 'block'}}>
            <line x1="12" y1="4" x2="12" y2="20" stroke={C.onAccent} strokeWidth="3.4" strokeLinecap="round" />
            <line x1="4" y1="12" x2="20" y2="12" stroke={C.onAccent} strokeWidth="3.4" strokeLinecap="round" />
          </svg>
          {p.follow ?? '关注我'}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            height: 112,
            padding: '0 40px',
            borderRadius: 999,
            background: C.badgeBg,
            border: '2px solid rgba(255,255,255,.35)',
            color: C.ink,
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 46,
            letterSpacing: 2,
            transform: `scale(${p3})`,
            opacity: Math.min(1, p3 * 2),
          }}
        >
          <svg width={34} height={38} viewBox="0 0 24 28" style={{display: 'block'}}>
            <path d="M4 2h16v24l-8-6-8 6z" fill="none" stroke={C.yellow} strokeWidth="2.6" strokeLinejoin="round" />
          </svg>
          {p.saveBtn ?? p.save ?? '先收藏这一条'}
        </div>
      </div>
      {brand ? (
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 1352,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 18,
          opacity: brandP,
          transform: `translateY(${(1 - brandP) * 18}px)`,
        }}
      >
        <Img src={staticFile(brand.mark || 'fc-mark.png')} style={{width: 62, height: 62, borderRadius: 16, display: 'block'}} />
        <span style={{fontFamily: FONT, fontWeight: 900, fontSize: 40, color: C.ink}}>{brand.name}</span>
        <span style={{fontFamily: FONT, fontWeight: 600, fontSize: 28, color: C.muted}}>{brand.tagline}</span>
      </div>
      ) : null}
    </AbsoluteFill>
  );
};

const SHOTS: Record<string, React.FC<ShotProps>> = {
  docStage: ShotDocStage,
  docTiles: ShotDocTiles,
  docStat: ShotDocStat,
  docQuote: ShotDocQuote,
  docTerminal: ShotDocTerminal,
  docSave: ShotDocSave,
};

/* ============================ 主合成 ============================ */
export const DocReel: React.FC<{data?: any}> = ({data}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const D = data;
  if (!D) return <AbsoluteFill style={{background: C.bg}} />;
  const meta = D.meta || {};
  const beats: any[] = D.beats || [];
  const total = Math.min(D.totalSec || durationInFrames / fps, durationInFrames / fps);
  const t = frame / fps;
  const dr = meta.docreel || {};
  const shots: any[] = Array.isArray(dr.shots) ? dr.shots : [];
  const chapters: Record<string, string> = dr.chapters && typeof dr.chapters === 'object' ? dr.chapters : {};

  // ---- BGM 包络（与 FcVideo 一致） ----
  const bgm = D.bgm && D.bgm.file ? D.bgm : null;
  const bgmVol = (f: number): number => {
    if (!bgm) return 0;
    const s = f / fps;
    let w = 0;
    for (const [a, b] of bgm.vo || []) {
      if (s >= a - 0.45 && s <= b + 0.45) {
        const up = interpolate(s, [a - 0.45, a - 0.05], [0, 1], clamp);
        const down = interpolate(s, [b + 0.05, b + 0.45], [1, 0], clamp);
        w = Math.max(w, Math.min(up, down));
      }
    }
    const base = bgm.idle + (bgm.speak - bgm.idle) * w;
    const fi = interpolate(f, [0, Math.max(1, (bgm.fadeIn ?? 1) * fps)], [0, 1], clamp);
    const fo = interpolate(f, [durationInFrames - (bgm.fadeOut ?? 2.2) * fps, durationInFrames - 4], [1, 0], clamp);
    return base * fi * fo;
  };

  const activeBeat = beats.find((b, i) => t >= b.start && (t < b.end || i === beats.length - 1)) || beats[0];
  const chapter = (activeBeat && chapters[activeBeat.id]) || '';
  const chapterP = activeBeat ? easeOut(t, activeBeat.start, activeBeat.start + 0.25) : 0;

  const audioNodes = (
    <>
      {bgm && <Audio src={staticFile(bgm.file)} volume={bgmVol} loop />}
      {beats.map((b) => (
        <Sequence key={`vo${b.n}`} from={Math.round(b.voStart * fps)} durationInFrames={Math.ceil(b.dur * fps) + 3} name={`vo${b.n}`}>
          <Audio src={staticFile(`audio/vo${b.n}_norm.mp3`)} volume={1.0} />
        </Sequence>
      ))}
      {(D.sfx || []).map((s: any, i: number) => (
        <Sequence key={`sfx${i}`} from={Math.max(0, Math.round(s.at * fps))} durationInFrames={Math.round(fps * 3)} name={`sfx-${s.src}`}>
          <Audio src={staticFile(s.src)} volume={s.vol ?? 0.8} />
        </Sequence>
      ))}
    </>
  );

  const ctx = {beats, total};
  return (
    <AbsoluteFill style={{background: C.bg, fontFamily: FONT}}>
      <Bg />

      {/* ===== 分镜时间线（spec.meta.docreel.shots） ===== */}
      {shots.map((s, i) => {
        const Comp = SHOTS[s.type];
        if (!Comp) return null;
        const from = resolveAnchor(s.from, ctx);
        const to = resolveAnchor(s.to, ctx);
        const R = (v: any) => (typeof v === 'number' ? v : resolveAnchor(v, ctx) - from);
        return (
          <Seg key={i} from={from} to={to} fadeIn={s.fadeIn ?? 0.08} fadeOut={s.fadeOut ?? 0.06}>
            {({t: st}) => <Comp p={s.props || {}} t={st - from} R={R} />}
          </Seg>
        );
      })}

      {/* ===== 常驻 UI ===== */}
      <BottomFade />
      <ChapterPill label={chapter} p={chapterP} />
      <TopBar meta={meta} />
      <Captions data={D} />
      <Footer meta={meta} />
      <Progress />

      {audioNodes}
    </AbsoluteFill>
  );
};
