import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import type {Beat, Caption} from './types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/** 窗口透明度（帧） */
export const win = (f: number, a: number, b: number, fade = 5) =>
  interpolate(f, [a, a + fade, b - fade, b], [0, 1, 1, 0], clamp);

/** 入场：带一点回弹的上浮 */
export const pop = (f: number, at: number, fps: number, dist = 30): React.CSSProperties => {
  const p = Math.max(0, f - at);
  const s = spring({frame: p, fps, config: {damping: 13, mass: 0.6, stiffness: 170}});
  return {opacity: interpolate(p, [0, 4], [0, 1], clamp), transform: `translateY(${(1 - s) * dist}px)`};
};

/** 入场：缩放回弹 */
export const popS = (f: number, at: number, fps: number, from = 0.55): React.CSSProperties => {
  const p = Math.max(0, f - at);
  const s = spring({frame: p, fps, config: {damping: 12, mass: 0.55, stiffness: 190}});
  return {opacity: interpolate(p, [0, 3], [0, 1], clamp), transform: `scale(${from + (1 - from) * s})`};
};

/** 砸入：从大缩到 1，快而狠 */
export const slam = (f: number, at: number, fps: number, from = 1.9): React.CSSProperties => {
  const p = Math.max(0, f - at);
  const s = spring({frame: p, fps, config: {damping: 16, mass: 0.5, stiffness: 240}});
  return {opacity: interpolate(p, [0, 2], [0, 1], clamp), transform: `scale(${from + (1 - from) * s})`};
};

/** 落地震动 */
export const shake = (f: number, at: number, amp = 14, dur = 9) => {
  const p = f - at;
  if (p < 0 || p > dur) return 'translate(0px, 0px)';
  const k = 1 - p / dur;
  return `translate(${Math.sin(p * 2.6) * amp * k}px, ${Math.cos(p * 3.1) * amp * k * 0.7}px)`;
};

/** 节拍时间：at(sec) 把「口播相对秒」换成节拍内帧 */
export const useBeat = (b: Beat) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const at = (s: number) => Math.round((b.voStart + s - b.start) * fps);
  const total = Math.round((b.end - b.start) * fps);
  return {f, fps, at, total};
};

/** 第 i 条字幕的开始帧（节拍内帧） */
export const cueAt = (b: Beat, caps: Caption[], i: number, fps = 30) => {
  const c = caps[Math.min(i, Math.max(0, caps.length - 1))];
  return c ? Math.round((c.start - b.start) * fps) : 0;
};

/**
 * 按主题模块生成 UI 组件。主题模块（./theme）需导出 C、FONT、GOLD、kind（'paper' | 'dark'），
 * 以及可选的 FC_BRAND（来自 kit 的主题已内置）。
 */
export const makeUI = (T: any) => {
  const {C, FONT, GOLD} = T;
  const isDark = () => T.kind === 'dark';
  const FB = T.FC_BRAND ?? {yellow: C.yellow, ink: C.ink};

  /** 背景：纸面=奶油底+黄/红柔光+点阵纸纹；深色=纯底色+右上角极淡青色光晕 */
  const Backdrop: React.FC<{f: number}> = ({f}) => {
    if (isDark()) {
      return (
        <AbsoluteFill style={{background: C.bg}}>
          <AbsoluteFill style={{background: C.glow}} />
        </AbsoluteFill>
      );
    }
    const drift = Math.sin(f / 70) * 22;
    return (
      <AbsoluteFill style={{background: C.bg}}>
        <AbsoluteFill
          style={{
            background: `radial-gradient(980px 700px at ${86 + drift / 14}% 0%, rgba(255,212,0,.50), transparent 62%), radial-gradient(820px 640px at ${2 - drift / 14}% 100%, rgba(224,43,32,.16), transparent 64%), radial-gradient(700px 520px at 50% 110%, rgba(28,92,255,.10), transparent 66%)`,
          }}
        />
        <AbsoluteFill
          style={{
            backgroundImage: 'radial-gradient(rgba(22,18,13,.13) 1.5px, transparent 1.5px)',
            backgroundSize: '42px 42px',
            maskImage: 'linear-gradient(180deg, rgba(0,0,0,.75), rgba(0,0,0,.35) 60%, rgba(0,0,0,.6))',
            WebkitMaskImage: 'linear-gradient(180deg, rgba(0,0,0,.75), rgba(0,0,0,.35) 60%, rgba(0,0,0,.6))',
          }}
        />
      </AbsoluteFill>
    );
  };

  /** FC 标：黄底黑框，品牌资产，不随主题换色 */
  const FCMark: React.FC<{size?: number; radius?: number; fontSize?: number}> = ({size = 64, radius = 16, fontSize = 26}) => (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        display: 'grid',
        placeItems: 'center',
        background: FB.yellow,
        border: `${Math.max(3, size * 0.05)}px solid ${FB.ink}`,
        boxShadow: `${Math.max(3, size * 0.07)}px ${Math.max(3, size * 0.07)}px 0 ${FB.ink}`,
        color: FB.ink,
        fontWeight: 900,
        fontSize,
        letterSpacing: '-.02em',
        flex: 'none',
        fontFamily: FONT,
      }}
    >
      FC
    </div>
  );

  const BrandRow: React.FC<{title: string; right?: React.ReactNode; size?: number}> = ({title, right, size = 30}) => (
    <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 64}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 16, fontWeight: 900, fontSize: size, fontFamily: FONT, color: C.ink}}>
        <FCMark size={size * 1.55} radius={size * 0.36} fontSize={size * 0.62} />
        <span>{title}</span>
      </div>
      <div style={{display: 'flex', alignItems: 'center', gap: 14}}>{right}</div>
    </div>
  );

  const Pill: React.FC<{children: React.ReactNode; color?: string; size?: number; bg?: string}> = ({
    children,
    color = isDark() ? C.onAccent : C.ink,
    size = 24,
    bg = C.yellow,
  }) => (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        fontFamily: FONT,
        fontSize: size,
        fontWeight: 900,
        letterSpacing: '.03em',
        color,
        background: bg,
        border: isDark() ? `1.5px solid ${C.line}` : `3px solid ${C.ink}`,
        borderRadius: 999,
        padding: `${size * 0.3}px ${size * 0.78}px`,
        whiteSpace: 'nowrap',
        lineHeight: 1.2,
        boxShadow: isDark() ? '0 10px 28px rgba(0,0,0,.35)' : `4px 4px 0 ${C.ink}`,
      }}
    >
      {children}
    </div>
  );

  /** 硬切色闪 */
  const Flash: React.FC<{f: number; at: number; color?: string; dur?: number}> = ({f, at, color = C.yellow, dur = 5}) => {
    if (f < at || f > at + dur) return null;
    const o = interpolate(f, [at, at + dur], [0.92, 0], clamp);
    return <AbsoluteFill style={{background: color, opacity: o, pointerEvents: 'none'}} />;
  };

  /** 卡拉OK 字幕：白字描边，已念到的字变色并弹起 */
  const Captions: React.FC<{captions: Caption[]}> = ({captions}) => {
    const f = useCurrentFrame();
    const {fps} = useVideoConfig();
    const t = f / fps;
    const c = captions.find((x) => t >= x.start && t < x.end);
    if (!c) return null;
    const lf = (t - c.start) * fps;
    const s = spring({frame: lf, fps, config: {damping: 15, mass: 0.5, stiffness: 260}});
    const sc = 1.22 - 0.22 * s;
    const op = interpolate(lf, [0, 2], [0, 1], clamp);
    const chars = c.chars && c.chars.length ? c.chars : [...c.text].map((ch) => ({c: ch}));
    let prevSpoken = false;
    const nodes = chars.map((ch, i) => {
      const spoken = ch.s != null ? t >= ch.s - 0.03 : prevSpoken;
      prevSpoken = spoken;
      const active = ch.s != null && ch.e != null && t >= ch.s - 0.03 && t < ch.e + 0.05;
      return (
        <span
          key={i}
          style={{
            display: 'inline-block',
            color: spoken ? C.capSpoken : C.capInk,
            transform: active ? 'translateY(-8px) scale(1.16)' : 'none',
            WebkitTextStroke: `9px ${C.capStroke}`,
            paintOrder: 'stroke fill',
          }}
        >
          {ch.c}
        </span>
      );
    });
    return (
      <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 30, pointerEvents: 'none', zIndex: 50}}>
        <div
          style={{
            opacity: op,
            transform: `scale(${sc})`,
            fontFamily: FONT,
            fontSize: 66,
            fontWeight: 900,
            letterSpacing: '.02em',
            lineHeight: 1.12,
            whiteSpace: 'nowrap',
            filter: 'drop-shadow(0 7px 0 rgba(0,0,0,.32))',
          }}
        >
          {nodes}
        </div>
      </AbsoluteFill>
    );
  };

  const GoldText: React.FC<{children: React.ReactNode; style?: React.CSSProperties}> = ({children, style}) => (
    <span style={{...GOLD, ...style}}>{children}</span>
  );

  /** 场景壳：首尾淡入淡出 */
  const Shell: React.FC<{b: Beat; children: React.ReactNode}> = ({b, children}) => {
    const f = useCurrentFrame();
    const {fps} = useVideoConfig();
    const total = Math.round((b.end - b.start) * fps);
    const op = interpolate(f, [0, 4, total - 4, total], [0, 1, 1, 0], clamp);
    return <AbsoluteFill style={{opacity: op}}>{children}</AbsoluteFill>;
  };

  return {Backdrop, FCMark, BrandRow, Pill, Flash, Captions, GoldText, Shell};
};
