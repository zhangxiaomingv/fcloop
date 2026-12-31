// Pipeline v3 合成器：按 beat.visual（组件注册表 + layout 预设 + motion）渲染，
// 同时兼容 v2 legacy 场景（visual.component = "legacy.<SceneName>" 或无 visual 的 beat）。
// 常驻 UI（Bg/TopBar/ChapterPill/Captions/Footer/Progress/BottomFade）复用 DocReel 的导出。
import React from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {C, FONT, easeOut, applyDocTheme, setRenderScope, Bg, TopBar, ChapterPill, Captions, Footer, Progress, BottomFade} from './DocReel';
import {SCENE_REGISTRY} from './scenes';
import {H_SCENE_REGISTRY} from './scenes-h';
import {V3_COMPONENTS, V3Fallback} from './components-v3';

const CLAMP = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 与 packages/fc-scenes/registry.json 的 layouts 保持一致（那是校验唯一来源） */
export const LAYOUT_PRESETS: Record<string, any> = {
  full: {x: 0, y: 0, w: 1, h: 1, align: 'center', anchor: 'center'},
  center: {x: 0.04, y: 0.06, w: 0.92, h: 0.88, align: 'center', anchor: 'center'},
  left: {x: 0, y: 0.05, w: 0.94, h: 0.9, align: 'left', anchor: 'center'},
  top: {x: 0, y: 0, w: 1, h: 0.5, align: 'center', anchor: 'top'},
  bottom: {x: 0, y: 0.5, w: 1, h: 0.5, align: 'center', anchor: 'bottom'},
  'left-half': {x: 0, y: 0, w: 0.49, h: 1, align: 'left', anchor: 'center'},
  'right-half': {x: 0.51, y: 0, w: 0.49, h: 1, align: 'left', anchor: 'center'},
  wide: {x: 0, y: 0.16, w: 1, h: 0.68, align: 'center', anchor: 'center'},
  hero: {x: 0, y: 0.08, w: 1, h: 0.84, align: 'center', anchor: 'center'},
  inset: {x: 0.08, y: 0.1, w: 0.84, h: 0.8, align: 'center', anchor: 'center'},
  'top-strip': {x: 0, y: 0, w: 1, h: 0.28, align: 'center', anchor: 'top'},
  lower: {x: 0, y: 0.4, w: 1, h: 0.6, align: 'center', anchor: 'center'},
  media: {x: 0.02, y: 0.05, w: 0.96, h: 0.9, align: 'center', anchor: 'center'},
  bleed: {x: 0, y: 0, w: 1, h: 1, align: 'center', anchor: 'center'},
};
/** bleed 布局：该 beat 铺满整幅画布，跳过竖屏玻璃面板与章节胶囊 */
export const isBleedLayout = (layout: any): boolean => {
  if (!layout) return false;
  if (typeof layout === 'string') return layout === 'bleed';
  return layout.bleed === true || layout.preset === 'bleed' || layout.full === true;
};

/** 入场转场（与 FcVideo EnterTransition 同款）：在 beat 起始 trFrames 帧内生效 */
export const transitionStyle = (kind: any, frame: number, trFrames: number): React.CSSProperties => {
  const k = String(kind || 'none');
  if (k === 'none' || !trFrames || frame >= trFrames) return {};
  const raw = clamp01(frame / trFrames);
  const p = raw;
  const e = 1 - Math.pow(1 - raw, 3);
  switch (k) {
    case 'push-left':
      return {transform: `translateX(${(1 - e) * 100}%)`};
    case 'push-right':
      return {transform: `translateX(${-(1 - e) * 100}%)`};
    case 'push-up':
      return {transform: `translateY(${(1 - e) * 100}%)`};
    case 'push-down':
      return {transform: `translateY(${-(1 - e) * 100}%)`};
    case 'zoom':
      return {opacity: p, transform: `scale(${1 + (1 - e) * 0.16})`};
    case 'zoom-out':
      return {opacity: p, transform: `scale(${1 - (1 - e) * 0.32})`};
    case 'whip':
      return {transform: `translateX(${(1 - e) * 100}%) skewX(${(1 - e) * -7}deg)`, filter: `blur(${(1 - e) * 14}px)`};
    case 'whip-left':
      return {transform: `translateX(${-(1 - e) * 100}%) skewX(${(1 - e) * 7}deg)`, filter: `blur(${(1 - e) * 14}px)`};
    case 'wipe':
      return {clipPath: `inset(0 0 0 ${(1 - e) * 100}%)`};
    case 'wipe-up':
      return {clipPath: `inset(${(1 - e) * 100}% 0 0 0)`};
    case 'wipe-down':
      return {clipPath: `inset(0 0 ${(1 - e) * 100}% 0)`};
    case 'split':
      return {clipPath: `inset(${(1 - e) * 50}% 0 ${(1 - e) * 50}% 0)`};
    case 'iris':
      return {clipPath: `circle(${e * 75}% at 50% 42%)`};
    case 'blur':
      return {opacity: p, transform: `scale(${1 + (1 - e) * 0.14})`, filter: `blur(${(1 - e) * 22}px) brightness(${1 + (1 - e) * 0.25})`};
    case 'spin':
      return {opacity: p, transform: `rotate(${(1 - e) * -10}deg) scale(${1 + (1 - e) * 0.4})`};
    case 'flip':
      return {opacity: p, transform: `perspective(1800px) rotateY(${(1 - e) * -70}deg)`, transformOrigin: '0% 50%'};
    case 'fade':
      return {opacity: p};
    default:
      return {opacity: p};
  }
};
// 竖屏手机端安全区（沿用 v2 手机界面规范）：顶部 0–358 平台头图区，内容区 230–1196，
// 字幕带 1196–1432，底部 1432–1920（488px）留给抖音/视频号底部 UI；右侧互动按钮列留 132px。
// 竖屏中间内容区为 16:9 横屏比例面板 panel：左右各留 54（972 宽）× 546.75（=972×9/16），
// 在 y 230–1196 内垂直居中（y 440–986.75），蓝色科技风玻璃卡片（深蓝半透明 + 青边 + 圆角 28），
// 按语义在其上渲染信息（亮字深底 token）；main 是面板内留边后的可绘制内容区（左右 40、上下 20）。
// 横屏保持原版式（无 panel）。
export const CONTENT_PANEL_BG = 'linear-gradient(160deg, rgba(20,56,150,.58) 0%, rgba(8,28,88,.66) 100%)';
export const LAYOUT_AREAS: Record<string, any> = {
  vertical: {
    canvas: {w: 1080, h: 1920},
    panel: {x: 54, y: 440, w: 972, h: 546.75},
    main: {x: 94, y: 460, w: 892, h: 506.75},
  },
  horizontal: {canvas: {w: 1920, h: 1080}, main: {x: 110, y: 90, w: 1700, h: 800}},
};
export const LEGACY_PREFIX = 'legacy.';

export const resolveLayout = (layout: any, boxW: number, boxH: number) => {
  const presetName = typeof layout === 'string' ? layout : layout?.preset;
  const base = (presetName && LAYOUT_PRESETS[presetName]) || LAYOUT_PRESETS.center;
  const l = typeof layout === 'object' && layout ? layout : {};
  const align = l.align ?? base.align ?? 'left';
  const anchor = l.anchor ?? base.anchor ?? 'center';
  const w = (l.w ?? base.w) * boxW;
  const h = (l.h ?? base.h) * boxH;
  return {
    x: (l.x ?? base.x) * boxW,
    y: (l.y ?? base.y) * boxH,
    w,
    h,
    align,
    anchor,
    justify: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
    alignItems: anchor === 'top' ? 'flex-start' : anchor === 'bottom' ? 'flex-end' : 'center',
  };
};

/** 入场/退场动效：返回可直接展开的 style */
export const motionStyle = (motion: any, t: number, dur: number): React.CSSProperties => {
  const m = typeof motion === 'string' ? {in: motion} : motion || {};
  const inName: string = m.in || 'fade-up';
  const outName: string = m.out || 'none';
  const dIn = Math.max(0.05, Number(m.dur ?? 0.45));
  const dOut = Math.max(0.05, Number(m.outDur ?? 0.3));
  const delay = Math.max(0, Number(m.delay ?? 0));
  const p = inName === 'none' ? 1 : clamp01((t - delay) / dIn);
  const e = 1 - Math.pow(1 - p, 3);
  let opacity = 1;
  let tx = 0;
  let ty = 0;
  let scale = 1;
  let clipPath: string | undefined;
  switch (inName) {
    case 'none':
      break;
    case 'fade':
      opacity = e;
      break;
    case 'fade-up':
      opacity = e;
      ty = (1 - e) * 40;
      break;
    case 'slide-up':
      ty = (1 - e) * 90;
      opacity = clamp01(p * 3);
      break;
    case 'slide-left':
      tx = (1 - e) * 140;
      opacity = clamp01(p * 2.5);
      break;
    case 'slide-right':
      tx = -(1 - e) * 140;
      opacity = clamp01(p * 2.5);
      break;
    case 'zoom-in':
      opacity = e;
      scale = 0.86 + 0.14 * e;
      break;
    case 'pop': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const ob = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
      opacity = clamp01(p * 3);
      scale = 0.55 + 0.45 * ob;
      break;
    }
    case 'mask-reveal':
      clipPath = `inset(0 0 ${(1 - e) * 100}% 0)`;
      break;
    case 'wipe':
      clipPath = `inset(0 ${(1 - e) * 100}% 0 0)`;
      break;
    case 'typewriter':
      clipPath = `inset(0 ${(1 - e) * 100}% 0 0)`;
      break;
    default:
      opacity = e;
  }
  if (outName !== 'none') {
    const q = clamp01((t - (dur - dOut)) / dOut);
    if (outName === 'fade') opacity *= 1 - q;
    else if (outName === 'slide-up') {
      ty -= q * 46;
      opacity *= 1 - q;
    } else if (outName === 'slide-down') {
      ty += q * 46;
      opacity *= 1 - q;
    } else if (outName === 'zoom-out') {
      scale *= 1 - 0.08 * q;
      opacity *= 1 - q;
    }
  }
  const style: React.CSSProperties = {opacity, clipPath};
  const tf: string[] = [];
  if (tx || ty) tf.push(`translate(${tx}px, ${ty}px)`);
  if (scale !== 1) tf.push(`scale(${scale})`);
  if (tf.length) style.transform = tf.join(' ');
  return style;
};

const resolveBeatProps = (v: any): any => {
  const props = {...(v.props || {})};
  // timeline 解析出的素材路径（img/v3_x.jpg 等）已由 resolveVisualProps 写入 props.src；这里兜底
  if (props.asset && !props.src && props._assetSrc) props.src = props._assetSrc;
  return props;
};

/** 单个 beat 的画面（在 Sequence 内渲染，useCurrentFrame 为相对帧） */
const BeatView: React.FC<{b: any; D: any; orient: 'vertical' | 'horizontal'; area: any; canvas: any; index: number; count: number; extraComponents?: Record<string, any>}> = ({b, D, orient, area, canvas, index, count, extraComponents}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const dur = Math.max(0.05, (b.end ?? b.start + (b.dur || 0)) - b.start);
  const t = frame / fps;
  const caps = (D.captions || []).filter((c: any) => c.beat === b.id);
  const trOn = D.timing?.trEnabled === true;
  const trStyle = trOn ? transitionStyle(b.transition, frame, Number(b.trFrames) || 0) : {};

  // ---- legacy v2 beat：无 visual（纯 v2 场景）或 visual.component 以 legacy. 开头 ----
  const v = b.visual;
  const legacyName = !v ? b.scene : typeof v.component === 'string' && v.component.startsWith(LEGACY_PREFIX) ? v.component.slice(LEGACY_PREFIX.length) : null;
  if (legacyName) {
    setRenderScope('chrome');
    const a = index === 0 ? clamp01(t / 0.16) : 1;
    const z = index === count - 1 ? clamp01((dur - t) / 0.2) : 1;
    const reg: Record<string, any> = orient === 'horizontal' ? H_SCENE_REGISTRY : SCENE_REGISTRY;
    const Comp = reg[legacyName] || reg[orient === 'horizontal' ? 'HHighlight' : 'HookText'];
    const props = (!v ? b.props : v.props) || {};
    return (
      <AbsoluteFill style={{opacity: Math.min(a, z)}}>
        {Comp ? <Comp b={b} caps={caps} D={D} p={props} /> : null}
      </AbsoluteFill>
    );
  }

  // ---- v3 组件 ----
  const compId = v.component;
  // 全屏镜头组件（broll/fullshot）无论 layout 怎么填都铺满整幅画面
  const SELF_BLEED = compId === 'media.broll' || compId === 'media.fullshot';
  const bleed = isBleedLayout(v.layout) || SELF_BLEED;
  // 竖屏玻璃卡片 → 组件用亮字深底 token；横屏与 bleed 全屏直接用 chrome token
  setRenderScope(orient === 'vertical' && !bleed ? 'content' : 'chrome');
  const Comp = V3_COMPONENTS[compId] || (extraComponents && extraComponents[compId]) || V3Fallback;
  const props = resolveBeatProps(v);
  const boxArea = bleed ? canvas : area;
  const L = resolveLayout(bleed ? {preset: 'bleed'} : v.layout, boxArea.w, boxArea.h);
  const ms = motionStyle(v.motion, t, dur);
  const innerW = L.w;
  const innerH = Math.min(L.h, 100000);
  const beatNode = (
    <div
      style={{
        position: 'absolute',
        left: boxArea.x + L.x,
        top: boxArea.y + L.y,
        width: innerW,
        height: innerH,
        display: 'flex',
        flexDirection: 'column',
        alignItems: L.alignItems,
        justifyContent: L.justify,
        boxSizing: 'border-box',
        ...ms,
      }}
    >
      <div style={{width: '100%', maxHeight: innerH, ...(String(compId || '').startsWith('gen.') ? {height: innerH} : {})}}>
        <Comp p={props} t={t} dur={dur} box={{w: innerW, h: innerH}} beat={b} data={D} />
      </div>
    </div>
  );
  if (!Object.keys(trStyle).length) return beatNode;
  return <AbsoluteFill style={{...trStyle, overflow: 'hidden'}}>{beatNode}</AbsoluteFill>;
};

/* ============================ 主合成 ============================ */
export const Compositor: React.FC<{data?: any; extraComponents?: Record<string, any>}> = ({data, extraComponents}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const D = data;
  applyDocTheme('blue');
  setRenderScope('chrome');
  if (!D) return <AbsoluteFill style={{background: C.bg}} />;
  const meta = D.meta || {};
  const beats: any[] = D.beats || [];
  const total = Math.min(D.totalSec || durationInFrames / fps, durationInFrames / fps);
  const t = frame / fps;

  const W = Number(D.width) || (meta.orientation === 'horizontal' ? 1920 : 1080);
  const H = Number(D.height) || (meta.orientation === 'horizontal' ? 1080 : 1920);
  const orient: 'vertical' | 'horizontal' = W > H ? 'horizontal' : 'vertical';
  const A = LAYOUT_AREAS[orient];
  const area = {
    x: (A.main.x * W) / A.canvas.w,
    y: (A.main.y * H) / A.canvas.h,
    w: (A.main.w * W) / A.canvas.w,
    h: (A.main.h * H) / A.canvas.h,
  };
  const panel = A.panel
    ? {
        x: (A.panel.x * W) / A.canvas.w,
        y: (A.panel.y * H) / A.canvas.h,
        w: (A.panel.w * W) / A.canvas.w,
        h: (A.panel.h * H) / A.canvas.h,
      }
    : null;

  // ---- BGM 包络（与 DocReel / FcVideo 一致） ----
  const bgm = D.bgm && D.bgm.file ? D.bgm : null;
  const bgmVol = (f: number): number => {
    if (!bgm) return 0;
    const s = f / fps;
    let w = 0;
    for (const [a, b] of bgm.vo || []) {
      if (s >= a - 0.45 && s <= b + 0.45) {
        const up = interpolate(s, [a - 0.45, a - 0.05], [0, 1], CLAMP);
        const down = interpolate(s, [b + 0.05, b + 0.45], [1, 0], CLAMP);
        w = Math.max(w, Math.min(up, down));
      }
    }
    const base = bgm.idle + (bgm.speak - bgm.idle) * w;
    const fi = interpolate(f, [0, Math.max(1, (bgm.fadeIn ?? 1) * fps)], [0, 1], CLAMP);
    const fo = interpolate(f, [durationInFrames - (bgm.fadeOut ?? 2.2) * fps, durationInFrames - 4], [1, 0], CLAMP);
    return base * fi * fo;
  };

  // 以“最后开始的 beat”为当前 beat（beat 之间有 GAP 重叠，避免面板/章节切换滞后）
  const activeBeat = [...beats].reverse().find((b) => t >= b.start) || beats[0];
  const bleedNow = isBleedLayout(activeBeat?.visual?.layout);
  const chapters: Record<string, string> = meta.docreel?.chapters && typeof meta.docreel.chapters === 'object' ? meta.docreel.chapters : {};
  const chapter = (activeBeat && !bleedNow && (activeBeat.visual?.chapter || chapters[activeBeat.id])) || '';
  const chapterP = activeBeat ? easeOut(t, activeBeat.start, activeBeat.start + 0.25) : 0;
  const canvas = {x: 0, y: 0, w: W, h: H};

  const audioNodes = (
    <>
      {bgm && <Audio src={staticFile(bgm.file)} volume={bgmVol} loop />}
      {beats.map((b) => (
        <Sequence key={`vo${b.n}`} from={Math.round((b.voStart ?? b.start) * fps)} durationInFrames={Math.ceil((b.dur ?? b.end - b.start) * fps) + 3} name={`vo${b.n}`}>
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

  const cssVars = {'--fc-grad-a': C.gradA, '--fc-grad-b': C.gradB, '--fc-grad-c': C.gradC} as React.CSSProperties;
  return (
    <AbsoluteFill style={{background: C.bg, fontFamily: FONT, ...cssVars}}>
      <Bg />

      {/* 竖屏中间内容区：16:9 玻璃卡片，语义组件渲染在其上 */}
      {panel && !bleedNow && (
        <div
          style={{
            position: 'absolute',
            left: panel.x,
            top: panel.y,
            width: panel.w,
            height: panel.h,
            background: CONTENT_PANEL_BG,
            border: '2px solid rgba(120,200,255,.38)',
            borderRadius: 28,
            boxShadow: '0 24px 60px rgba(0,8,40,.45), inset 0 1px 0 rgba(255,255,255,.18)',
            boxSizing: 'border-box',
          }}
        />
      )}

      {beats.map((raw, i) => {
        // 末 beat 延续到 totalSec（覆盖尾部停留，避免尾帧只剩背景）
        const b = i === beats.length - 1 ? {...raw, end: Math.max(raw.end ?? total, total)} : raw;
        const from = Math.round(b.start * fps);
        const len = Math.max(1, Math.round(((b.end ?? total) - b.start) * fps));
        return (
          <Sequence key={b.id || i} from={from} durationInFrames={len} name={`beat:${b.id || i}`}>
            <BeatView b={b} D={D} orient={orient} area={area} canvas={canvas} index={i} count={beats.length} extraComponents={extraComponents} />
          </Sequence>
        );
      })}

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
