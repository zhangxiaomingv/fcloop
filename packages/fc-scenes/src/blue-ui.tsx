import React, {useMemo} from 'react';
import {interpolate, spring} from 'remotion';

/**
 * 蓝色科技风（blue 主题）通用图元：
 * 深蓝径向光晕 + 光束 + 漂浮粒子背景、玻璃胶囊、发光脉冲环、3D 质感图标、白字黄高亮标题。
 * 供 DocReel / Compositor / FcCover 与 gen.* 动态组件复用（gen 组件可 `import {…} from 'fc-scenes'`）。
 */
export const BLUE_FONT = '"Noto Sans CJK SC","Noto Sans SC","Microsoft YaHei","PingFang SC",system-ui,sans-serif';
export const BLUE_MONO = '"DejaVu Sans Mono","Noto Sans Mono",monospace';

export const BLUE_C = {
  yellow: '#FFE23A',
  yellowDeep: '#FFC61A',
  cyan: '#37D5FF',
  blue: '#2563EB',
  navy: '#08184A',
  ink: '#0B1B3F',
  red: '#FF3B4E',
  green: '#10B981',
  white: '#FFFFFF',
};

export const clamp = {extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const};

/** 0→1 线性进度 */
export const prog = (t: number, at: number, dur = 0.45) => interpolate(t, [at, at + dur], [0, 1], clamp);

/** 弹入 spring（0→1，可超出 1） */
export const pop = (t: number, at: number, fps = 30, cfg: Record<string, number> = {}) =>
  spring({frame: Math.max(0, (t - at) * fps), fps, config: {damping: 13, mass: 0.55, stiffness: 150, ...cfg}});

export const rise = (t: number, at: number, dur = 0.45, dist = 40): React.CSSProperties => {
  const k = prog(t, at, dur);
  return {opacity: k, transform: `translateY(${(1 - k) * dist}px)`};
};

export const popStyle = (t: number, at: number, from = 0.6, fps = 30): React.CSSProperties => {
  const s = pop(t, at, fps);
  return {opacity: Math.min(1, Math.max(0, s * 1.6)), transform: `scale(${from + (1 - from) * s})`};
};

/** 白字描边大字样式 */
export const BLUE_OUTLINE = {
  WebkitTextStroke: '9px #06143F',
  paintOrder: 'stroke fill',
  textShadow: '0 8px 26px rgba(0,0,0,0.55)',
} as React.CSSProperties;

// ───────────────────────────── 3D 风格图标（通用，可按需复用） ─────────────────────────────

const tileShell = (size: number, grad: string, glow: string): React.CSSProperties => ({
  width: size,
  height: size,
  borderRadius: size * 0.26,
  background: grad,
  boxShadow: `inset 0 ${size * 0.035}px ${size * 0.08}px rgba(255,255,255,0.5), inset 0 -${size * 0.05}px ${size * 0.1}px rgba(0,0,0,0.28), 0 ${size * 0.1}px ${size * 0.3}px ${glow}`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  position: 'relative',
  overflow: 'hidden',
  flexShrink: 0,
});

/** 通用玻璃质感方块：内放自定义 SVG/图标 */
export const IconTile: React.FC<{size: number; children?: React.ReactNode; from?: string; mid?: string; to?: string; glow?: string; style?: React.CSSProperties}> = ({
  size,
  children,
  from = '#7DB7FF',
  mid = '#3D6EFF',
  to = '#6C3DF4',
  glow = 'rgba(30,90,255,0.5)',
  style,
}) => (
  <div style={{...tileShell(size, `linear-gradient(150deg,${from} 0%,${mid} 46%,${to} 100%)`, glow), ...style}}>
    <div style={{position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(255,255,255,0.4) 0%, rgba(255,255,255,0) 46%)'}} />
    <div style={{position: 'relative'}}>{children}</div>
  </div>
);

/** 对话气泡绿块 */
export const ChatTile: React.FC<{size: number; style?: React.CSSProperties}> = ({size, style}) => (
  <IconTile size={size} from="#45EDB0" mid="#12B886" to="#08916B" glow="rgba(0,0,0,0.45)" style={style}>
    <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 100 100">
      <rect x="12" y="16" width="76" height="56" rx="18" fill="#ffffff" />
      <path d="M34 72 L25 90 L47 75 Z" fill="#ffffff" />
      <circle cx="36" cy="44" r="6.5" fill="#0E9E76" />
      <circle cx="64" cy="44" r="6.5" fill="#0E9E76" />
    </svg>
  </IconTile>
);

/** 眼睛蓝紫块（"给 AI 装上眼睛" 主题图标） */
export const EyeTile: React.FC<{size: number; style?: React.CSSProperties}> = ({size, style}) => (
  <IconTile size={size} style={style}>
    <svg width={size * 0.68} height={size * 0.68} viewBox="0 0 100 100">
      <path d="M8 50 Q50 14 92 50 Q50 86 8 50 Z" fill="#ffffff" />
      <circle cx="50" cy="50" r="21" fill="#19B5FF" />
      <circle cx="50" cy="50" r="11" fill="#06143F" />
      <circle cx="59" cy="41" r="6" fill="#ffffff" opacity="0.92" />
    </svg>
  </IconTile>
);

export const EyeGlyph: React.FC<{size: number}> = ({size}) => (
  <svg width={size} height={size * 0.7} viewBox="0 0 100 70">
    <path d="M4 35 Q50 4 96 35 Q50 66 4 35 Z" fill="#ffffff" />
    <circle cx="50" cy="35" r="17" fill="#19B5FF" />
    <circle cx="50" cy="35" r="9" fill="#06143F" />
    <circle cx="57" cy="28" r="4.5" fill="#ffffff" />
  </svg>
);

export const CheckGlyph: React.FC<{size: number; color?: string}> = ({size, color = '#10B981'}) => (
  <svg width={size} height={size} viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="46" fill={color} />
    <path d="M28 52 L44 68 L74 34" stroke="#ffffff" strokeWidth="11" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const PlayGlyph: React.FC<{size: number; color?: string}> = ({size, color = '#ffffff'}) => (
  <svg width={size} height={size} viewBox="0 0 100 100">
    <path d="M30 16 L84 50 L30 84 Z" fill={color} />
  </svg>
);

// ───────────────────────────── 背景 ─────────────────────────────

const PARTICLES = Array.from({length: 34}, (_, i) => ({
  x: (i * 137.5 + 40) % 1080,
  baseY: (i * 233.7 + 90) % 1920,
  size: 4 + (i % 4) * 2.4,
  speed: 12 + (i % 5) * 7,
  phase: i * 1.37,
}));

/** 蓝色科技风背景：深蓝渐变 + 顶部光晕 + 光束 + 粒子 + 地平线辉光 + 暗角 */
export const BlueBackground: React.FC<{f: number; fps: number}> = ({f, fps}) => {
  const t = f / fps;
  const sway = Math.sin(t * 0.4) * 36;
  const parts = useMemo(() => PARTICLES, []);
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: 'linear-gradient(180deg,#07227E 0%,#051A5E 32%,#041549 62%,#020B2B 100%)'}}>
      <div style={{position: 'absolute', left: '-20%', top: '-14%', width: '140%', height: '62%', background: 'radial-gradient(closest-side, rgba(70,150,255,0.62) 0%, rgba(40,110,255,0.32) 45%, rgba(20,70,200,0) 100%)'}} />
      <div
        style={{
          position: 'absolute',
          left: '-15%',
          top: '-10%',
          width: '130%',
          height: '100%',
          background: 'repeating-conic-gradient(from 194deg at 50% -8%, rgba(120,200,255,0) 0deg 5.2deg, rgba(120,200,255,0.11) 5.2deg 6.8deg, rgba(120,200,255,0) 6.8deg 12deg)',
          transform: `translateX(${sway}px)`,
          WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.55) 40%, rgba(0,0,0,0) 76%)',
          maskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.55) 40%, rgba(0,0,0,0) 76%)',
        }}
      />
      {parts.map((p, i) => {
        const y = ((p.baseY - t * p.speed) % 1920 + 1920) % 1920;
        const x = p.x + Math.sin(t * 0.5 + p.phase) * 16;
        const o = 0.18 + 0.34 * Math.abs(Math.sin(t * 0.9 + p.phase));
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: p.size,
              height: p.size,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(180,230,255,0.95) 0%, rgba(90,170,255,0.5) 55%, rgba(90,170,255,0) 100%)',
              opacity: o,
              filter: 'blur(0.4px)',
            }}
          />
        );
      })}
      <div style={{position: 'absolute', left: '-10%', top: '54%', width: '120%', height: '36%', background: 'radial-gradient(closest-side, rgba(60,150,255,0.30) 0%, rgba(40,110,255,0) 100%)'}} />
      <div style={{position: 'absolute', inset: 0, background: 'radial-gradient(110% 82% at 50% 44%, rgba(0,0,0,0) 52%, rgba(1,6,24,0.62) 100%)'}} />
    </div>
  );
};

// ───────────────────────────── 通用小件 ─────────────────────────────

export const GlassPill: React.FC<{children: React.ReactNode; style?: React.CSSProperties; fontSize?: number}> = ({children, style, fontSize = 44}) => (
  <div
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 14,
      background: 'rgba(255,255,255,0.14)',
      border: '2px solid rgba(255,255,255,0.42)',
      color: '#ffffff',
      fontFamily: BLUE_FONT,
      fontWeight: 800,
      fontSize,
      padding: `${fontSize * 0.42}px ${fontSize * 0.9}px`,
      borderRadius: 999,
      boxShadow: '0 10px 30px rgba(0,10,50,0.35)',
      backdropFilter: 'blur(6px)',
      whiteSpace: 'nowrap',
      ...style,
    }}
  >
    {children}
  </div>
);

/** 发光脉冲环（配合 EyeTile 等图标用） */
export const GlowRings: React.FC<{size: number; t: number}> = ({size, t}) => {
  const p1 = (t * 0.55) % 1;
  const p2 = (t * 0.55 + 0.5) % 1;
  return (
    <>
      {[p1, p2].map((p, i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: size * (1.2 + p * 0.85),
            height: size * (1.2 + p * 0.85),
            marginLeft: -size * (1.2 + p * 0.85) * 0.5,
            marginTop: -size * (1.2 + p * 0.85) * 0.5,
            borderRadius: '50%',
            border: '3px solid rgba(110,200,255,0.55)',
            opacity: 0.55 * (1 - p),
          }}
        />
      ))}
    </>
  );
};

export const splitHl = (text: string, hl?: string): Array<{s: string; hl: boolean}> => {
  if (!hl) return [{s: text, hl: false}];
  const idx = text.indexOf(hl);
  if (idx < 0) return [{s: text, hl: false}];
  const out: Array<{s: string; hl: boolean}> = [];
  if (idx > 0) out.push({s: text.slice(0, idx), hl: false});
  out.push({s: hl, hl: true});
  if (idx + hl.length < text.length) out.push({s: text.slice(idx + hl.length), hl: false});
  return out;
};

/** 标题：白字 + 黄关键字（按 hl 字符串分段），pop/rise 入场 */
export const BlueTitle: React.FC<{
  lines: Array<{text: string; hl?: string; style?: React.CSSProperties}>;
  t: number;
  at?: number;
  top?: number;
  stagger?: number;
  align?: 'center' | 'left';
  fontSize?: number;
}> = ({lines, t, at = 0.05, top = 280, stagger = 0.3, align = 'center', fontSize = 76}) => (
  <div style={{position: 'absolute', left: 40, right: 40, top, display: 'flex', flexDirection: 'column', alignItems: align === 'center' ? 'center' : 'flex-start', gap: 6}}>
    {lines.map((ln, i) => {
      const k = pop(t, at + i * stagger);
      const o = prog(t, at + i * stagger, 0.35);
      const parts = splitHl(ln.text, ln.hl);
      return (
        <div
          key={i}
          style={{
            fontFamily: BLUE_FONT,
            fontWeight: 900,
            fontSize,
            lineHeight: 1.16,
            letterSpacing: 2,
            color: '#ffffff',
            textAlign: align,
            opacity: o,
            transform: `translateY(${(1 - Math.min(1, k)) * 44}px) scale(${0.92 + 0.08 * Math.min(1.05, k)})`,
            ...BLUE_OUTLINE,
            ...ln.style,
          }}
        >
          {parts.map((p, j) =>
            p.hl ? (
              <span key={j} style={{color: BLUE_C.yellow}}>
                {p.s}
              </span>
            ) : (
              <span key={j}>{p.s}</span>
            ),
          )}
        </div>
      );
    })}
  </div>
);
