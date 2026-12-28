import React from 'react';
import {AbsoluteFill, Audio, Easing, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {THEME as T, activateTheme} from './themes/active';
import {makeUI, pop} from './ui';
import {SCENE_REGISTRY} from './scenes';
import {H_SCENE_REGISTRY, HBackground, HTopBar, HCaptions, HCamera} from './scenes-h';
import {DocReel} from './DocReel';
import {Compositor} from './Compositor';
import {FCLoopVideo} from './fcloop/FCLoopVideo';

const {C, FONT, TITLE_FONT, MONO} = T;
const ui = makeUI(T);
const {Backdrop} = ui;

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/* ============================ 布局常量（竖屏 1080×1920） ============================ */
const TOP = 200;
const BAR_H = 118;
const PAD = 54;
const CONTENT_TOP = 348;
const CONTENT_H = 860;
const CAP_TOP = 1230;
const FOOT_TOP = 1434;

const FCMarkImg: React.FC<{size?: number; radius?: number}> = ({size = 68, radius = 17}) => (
  <img src={staticFile('fc-mark.png')} style={{width: size, height: size, borderRadius: radius, display: 'block', flex: 'none'}} />
);

/** 合规标识（常驻）：meta.disclosure = {marketing, ai} → 「含营销信息」「AI 生成」 */
export const DisclosureBadge: React.FC<{meta: any; style?: React.CSSProperties; fontSize?: number}> = ({meta, style, fontSize = 26}) => {
  const d = meta?.disclosure || {};
  const labels: string[] = [];
  if (d.marketing) labels.push('含营销信息');
  if (d.ai) labels.push('AI 生成');
  if (!labels.length) return null;
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: 10, ...style}}>
      {labels.map((l) => (
        <span
          key={l}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontFamily: FONT,
            fontSize,
            fontWeight: 900,
            lineHeight: 1.2,
            color: C.barText,
            background: C.panel,
            border: `1.5px solid ${C.line}`,
            borderRadius: 999,
            padding: `${Math.round(fontSize * 0.28)}px ${Math.round(fontSize * 0.7)}px`,
            letterSpacing: '.03em',
            whiteSpace: 'nowrap',
          }}
        >
          <span style={{width: 10, height: 10, borderRadius: 99, background: C.yellow, flex: 'none'}} />
          {l}
        </span>
      ))}
    </div>
  );
};

/* ============================ 顶部 / 底部品牌条 ============================ */
const TopBar: React.FC<{meta: any}> = ({meta}) => {
  const brand = meta.brand || {};
  const brandName = brand.name === undefined ? 'fcloop' : brand.name;
  const red = meta.category || '观点';
  const mono = meta.tag || '';
  return (
    <div
      style={{
        position: 'absolute',
        top: TOP,
        left: PAD,
        width: 972,
        height: BAR_H,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: C.panel,
        border: `1.5px solid ${C.line}`,
        borderRadius: 24,
        padding: '0 26px',
        fontFamily: FONT,
        boxSizing: 'border-box',
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: 14, minWidth: 0}}>
        {brandName !== '' && (
          <>
            <FCMarkImg size={68} radius={17} />
            <span style={{fontFamily: TITLE_FONT, fontSize: 46, fontWeight: 900, color: C.yellow, letterSpacing: '.01em', whiteSpace: 'nowrap'}}>{brandName}</span>
          </>
        )}
        {brand.tagline && (
          <>
            <span style={{width: 3, height: 30, background: C.divider, borderRadius: 2, flex: 'none'}} />
            <span style={{fontSize: 25, fontWeight: 800, color: C.barText, whiteSpace: 'nowrap'}}>{brand.tagline}</span>
          </>
        )}
      </div>
      <div style={{display: 'flex', alignItems: 'center', gap: 12, flex: 'none'}}>
        <span style={{fontSize: 27, fontWeight: 900, color: C.onRed, background: C.red, borderRadius: 999, padding: '7px 18px', whiteSpace: 'nowrap'}}>{red}</span>
        {mono && (
          <span style={{fontFamily: MONO, fontSize: 27, fontWeight: 900, color: C.yellow, background: C.chipBg, borderRadius: 999, padding: '7px 16px', whiteSpace: 'nowrap'}}>{mono}</span>
        )}
      </div>
    </div>
  );
};

const BottomBar: React.FC<{meta: any}> = ({meta}) => {
  const footer = meta.brand?.footer;
  if (!footer) return null;
  return (
    <div
      style={{
        position: 'absolute',
        top: FOOT_TOP,
        left: PAD,
        width: 830,
        height: 96,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        background: C.grad,
        border: `1.5px solid ${C.divider}`,
        borderRadius: 999,
        fontFamily: FONT,
        fontSize: 34,
        fontWeight: 900,
        color: C.onAccent,
        letterSpacing: '.02em',
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{width: 34, height: 34, borderRadius: 99, border: `5px solid ${C.onAccent}`, position: 'relative', flex: 'none'}}>
        <span style={{position: 'absolute', right: -12, bottom: -10, width: 18, height: 5, background: C.onAccent, borderRadius: 3, transform: 'rotate(45deg)'}} />
      </span>
      {footer}
    </div>
  );
};

/* ============================ 卡拉OK字幕（支持折行 + 强调色） ============================ */
const visUnits = (ch: string): number => {
  if (/\s/.test(ch)) return 0;
  if (/[，。、；：！？,.;:!?—…（）()《》“”"']/.test(ch)) return 0.45;
  if (/[一-鿿　-〿＀-￯]/.test(ch)) return 1;
  return 0.6;
};

const VCaptions: React.FC<{D: any}> = ({D}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const c = D.captions.find((x: any) => t >= x.start && t < x.end);
  if (!c) return null;
  const lf = (t - c.start) * fps;
  const s = spring({frame: lf, fps, config: {damping: 15, mass: 0.5, stiffness: 260}});
  const sc = 1.14 - 0.14 * s;
  const op = interpolate(lf, [0, 2], [0, 1], clamp);
  const chars = c.chars && c.chars.length ? c.chars : [...c.text].map((ch: string) => ({c: ch}));
  const breaks: number[] = c.breakAt || [];
  // 每行视觉宽度 → 自动缩字号（单行基准 66px 容得下约 12.4 字）
  const lines: any[][] = [];
  let acc: any[] = [];
  chars.forEach((ch: any, i: number) => {
    if (breaks.includes(i) && acc.length) {
      lines.push(acc);
      acc = [];
    }
    acc.push(ch);
  });
  if (acc.length) lines.push(acc);
  const maxW = Math.max(1, ...lines.map((ln) => ln.reduce((a, ch) => a + visUnits(ch.c), 0)));
  const MAX_UNITS = 12.4;
  const fontSize = Math.min(66, Math.floor((66 * MAX_UNITS) / maxW));
  const hlColor = C.capHl;
  let prevSpoken = false;
  return (
    <div style={{position: 'absolute', top: CAP_TOP, left: PAD, width: 860, height: 184, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', zIndex: 50}}>
      <div
        style={{
          opacity: op,
          transform: `scale(${sc})`,
          fontFamily: FONT,
          fontSize,
          fontWeight: 900,
          letterSpacing: '.02em',
          lineHeight: 1.12,
          textAlign: 'center',
          filter: 'drop-shadow(0 7px 0 rgba(0,0,0,.32))',
        }}
      >
        {lines.map((ln, li) => (
          <div key={li} style={{whiteSpace: 'nowrap'}}>
            {ln.map((ch, i) => {
              const spoken = ch.s != null ? t >= ch.s - 0.03 : prevSpoken;
              prevSpoken = spoken;
              const active = ch.s != null && ch.e != null && t >= ch.s - 0.03 && t < ch.e + 0.05;
              const color = spoken ? C.capSpoken : ch.hl ? hlColor : C.capInk;
              return (
                <span
                  key={i}
                  style={{
                    display: 'inline-block',
                    color,
                    transform: active ? 'translateY(-8px) scale(1.16)' : 'none',
                    WebkitTextStroke: `9px ${C.capStroke}`,
                    paintOrder: 'stroke fill',
                  }}
                >
                  {ch.c}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};

/* ============================ 转场 ============================ */
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);

const EnterTransition: React.FC<{kind: string; frames: number; children: React.ReactNode; bg?: string}> = ({kind, frames, children, bg}) => {
  const bgc = bg || C.paper;
  const f = useCurrentFrame();
  if (!kind || kind === 'none' || frames <= 0) return <AbsoluteFill style={{background: bgc}}>{children}</AbsoluteFill>;
  const raw = interpolate(f, [0, frames], [0, 1], clamp);
  const e = kind === 'wipe' || kind === 'fade' ? raw : EASE_OUT(raw);
  let style: React.CSSProperties = {background: bgc, overflow: 'hidden'};
  if (kind === 'push-left') style = {...style, transform: `translateX(${(1 - e) * 100}%)`, boxShadow: '-18px 0 48px rgba(0,0,0,.5)'};
  else if (kind === 'push-right') style = {...style, transform: `translateX(${-(1 - e) * 100}%)`, boxShadow: '18px 0 48px rgba(0,0,0,.5)'};
  else if (kind === 'push-up') style = {...style, transform: `translateY(${(1 - e) * 100}%)`, boxShadow: '0 -18px 48px rgba(0,0,0,.5)'};
  else if (kind === 'zoom') style = {...style, opacity: raw, transform: `scale(${1 + (1 - e) * 0.16})`};
  else if (kind === 'whip') style = {...style, transform: `translateX(${(1 - e) * 100}%) skewX(${(1 - e) * -7}deg)`, filter: `blur(${(1 - e) * 14}px)`};
  else if (kind === 'wipe') style = {...style, clipPath: `inset(0 0 0 ${(1 - e) * 100}%)`};
  else if (kind === 'fade') style = {...style, opacity: raw};
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
};

/* ============================ 主合成（卡片流） ============================ */
export const FcCard: React.FC<{data?: any}> = ({data}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const D = data;
  if (!D) return <AbsoluteFill style={{background: C.bg}} />;
  const meta = D.meta || {};
  activateTheme(meta.theme);
  const beats: any[] = D.beats || [];
  const capsBy = (id: string) => D.captions.filter((c: any) => c.beat === id);

  // ---- BGM：平滑压低/回升包络 ----
  const bgm = D.bgm && D.bgm.file ? D.bgm : null;
  const bgmVol = (f: number): number => {
    if (!bgm) return 0;
    const t = f / fps;
    let w = 0;
    for (const [s, e] of bgm.vo || []) {
      if (t >= s - 0.45 && t <= e + 0.45) {
        const up = interpolate(t, [s - 0.45, s - 0.05], [0, 1], clamp);
        const down = interpolate(t, [e + 0.05, e + 0.45], [1, 0], clamp);
        w = Math.max(w, Math.min(up, down));
      }
    }
    const base = bgm.idle + (bgm.speak - bgm.idle) * w;
    const fi = interpolate(f, [0, Math.max(1, (bgm.fadeIn ?? 1) * fps)], [0, 1], clamp);
    const fo = interpolate(f, [durationInFrames - (bgm.fadeOut ?? 2.2) * fps, durationInFrames - 4], [1, 0], clamp);
    return base * fi * fo;
  };

  const isH = (D.width || 1080) > (D.height || 1920);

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

  if (isH) {
    return (
      <AbsoluteFill style={{background: C.bg, fontFamily: FONT}}>
        {beats.map((raw, i) => {
          const Comp = H_SCENE_REGISTRY[raw.scene] || H_SCENE_REGISTRY.HTitle;
          const isLast = i === beats.length - 1;
          const b = isLast ? {...raw, end: D.totalSec} : raw;
          const from = Math.round(b.start * fps);
          const baseDur = Math.round((b.end - b.start) * fps);
          const nextTr = !isLast ? beats[i + 1].trFrames || 0 : 0;
          const dur = baseDur + nextTr;
          return (
            <Sequence key={b.id} from={from} durationInFrames={dur} name={b.id}>
              <BeatShell dur={baseDur} fadeOut={nextTr === 0} first={i === 0}>
                <EnterTransition kind={b.transition} frames={b.trFrames || 0} bg={C.bg}>
                  <HBackground f={frame} />
                  <div style={{position: 'absolute', inset: 0, zIndex: 2}}>
                    <HCamera dur={baseDur} seed={i}>
                      <Comp b={b} caps={capsBy(b.id)} D={D} p={b.props || {}} />
                    </HCamera>
                  </div>
                </EnterTransition>
              </BeatShell>
            </Sequence>
          );
        })}
        <HTopBar meta={meta} beats={beats} />
        <HCaptions D={D} />
        {audioNodes}
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{background: C.bg, fontFamily: FONT}}>
      <Backdrop f={frame} />

      <div
        style={{
          position: 'absolute',
          top: CONTENT_TOP,
          left: PAD,
          width: 972,
          height: CONTENT_H,
          borderRadius: 34,
          overflow: 'hidden',
          border: `1.5px solid ${C.line}`,
          background: C.paper,
        }}
      >
        {beats.map((raw, i) => {
          const Comp = SCENE_REGISTRY[raw.scene] || SCENE_REGISTRY.HookText;
          const isLast = i === beats.length - 1;
          const b = isLast ? {...raw, end: D.totalSec} : raw;
          const from = Math.round(b.start * fps);
          const baseDur = Math.round((b.end - b.start) * fps);
          const nextTr = !isLast ? beats[i + 1].trFrames || 0 : 0;
          const dur = baseDur + nextTr;
          return (
            <Sequence key={b.id} from={from} durationInFrames={dur} name={b.id}>
              <BeatShell dur={baseDur} fadeOut={nextTr === 0} first={i === 0}>
                <EnterTransition kind={b.transition} frames={b.trFrames || 0}>
                  <Comp b={b} caps={capsBy(b.id)} D={D} p={b.props || {}} />
                </EnterTransition>
              </BeatShell>
            </Sequence>
          );
        })}
      </div>

      <DisclosureBadge meta={meta} style={{position: 'absolute', top: 126, left: PAD, zIndex: 60}} />
      <TopBar meta={meta} />
      <VCaptions D={D} />
      <BottomBar meta={meta} />

      {audioNodes}
    </AbsoluteFill>
  );
};

/** 节拍外壳：首个节拍淡入；最后一个节拍淡出；有转场时保持不透明垫在下一幕下面 */
const BeatShell: React.FC<{dur: number; fadeOut: boolean; first: boolean; children: React.ReactNode}> = ({dur, fadeOut, first, children}) => {
  const f = useCurrentFrame();
  const fadeIn = first ? interpolate(f, [0, 4], [0, 1], clamp) : 1;
  const fadeOutOp = fadeOut ? interpolate(f, [dur - 4, dur], [1, 0], clamp) : 1;
  return <AbsoluteFill style={{opacity: Math.min(fadeIn, fadeOutOp)}}>{children}</AbsoluteFill>;
};

/* ============================ 主合成入口：meta.docreel.shots 存在 → 文档流 DocReel；否则卡片流 FcCard ============================ */
export const FcVideo: React.FC<{data?: any; extraComponents?: Record<string, any>}> = ({data, extraComponents}) => {
  // Pipeline v3/v4：specVersion 3 / 任一 beat 带 visual → 组件化 Compositor（v4 编译产物即 v3；主题由 Compositor 统一暖米）
  const isV3 = data?.specVersion === 3 || data?.v3 === true || (Array.isArray(data?.beats) && data.beats.some((b: any) => b && b.visual));
  if (isV3) return <Compositor data={data} extraComponents={extraComponents} />;
  // fcloop 旧视觉系统：meta.theme === 'fcloop' 或使用 FCLoop 场景（竖屏）→ 三段式 FCLoopVideo
  const isFCLoop = data?.meta?.theme === 'fcloop' || (Array.isArray(data?.beats) && data.beats.some((b: any) => b && b.scene === 'FCLoop'));
  const isWide = (data?.width || 1080) > (data?.height || 1920);
  if (isFCLoop && !isWide) return <FCLoopVideo data={data} />;
  const shots = data?.meta?.docreel?.shots;
  return Array.isArray(shots) && shots.length ? <DocReel data={data} /> : <FcCard data={data} />;
};
