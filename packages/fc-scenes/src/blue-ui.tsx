import React from 'react';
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
// 深蓝黑星空（V2 纯深空·极简黑）：深蓝黑底 + 银河斜带 + 闪烁星点 / 十字星芒
const STAR_FIELD = (() => {
  let s = 21 % 2147483647;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({length: 420}, (_, i) => {
    const big = i % 44 === 43;
    const x = rand() * 1080;
    const y = rand() * 1920;
    const r = big ? 1.7 + rand() * 1.5 : 0.5 + rand() * 1.4;
    const o = big ? 0.85 + rand() * 0.15 : 0.22 + rand() * 0.62;
    const q = rand();
    const c = q < 0.14 ? '#9fc4ff' : q < 0.48 ? '#d9e8ff' : '#ffffff';
    const tw = 0.5 + rand() * 1.7;
    const ph = rand() * 6.283;
    return {x, y, r, o, c, tw, ph, big};
  });
})();

export const BlueBackground: React.FC<{f: number; fps: number}> = ({f, fps}) => {
  const t = f / fps;
  const drift = 3;
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: 'linear-gradient(180deg,#050D26 0%,#030817 40%,#01030B 75%,#000106 100%)'}}>
      {/* 银河斜带 */}
      <div
        style={{
          position: 'absolute',
          left: '-40%',
          top: '28%',
          width: '180%',
          height: 420,
          transform: 'rotate(-30deg)',
          background: 'linear-gradient(180deg, rgba(120,160,255,0) 0%, rgba(110,150,255,0.07) 28%, rgba(190,205,255,0.14) 50%, rgba(110,150,255,0.07) 72%, rgba(120,160,255,0) 100%)',
          filter: 'blur(46px)',
        }}
      />
      {/* 星星 */}
      {STAR_FIELD.map((s, i) => {
        const y = ((s.y - t * drift) % 1920 + 1920) % 1920;
        const o = s.o * (0.62 + 0.38 * Math.abs(Math.sin(t * s.tw + s.ph)));
        if (s.big) {
          const len = s.r * 7;
          return (
            <div key={i} style={{position: 'absolute', left: s.x - len / 2, top: y - len / 2, width: len, height: len, opacity: o}}>
              <div style={{position: 'absolute', left: 0, top: len / 2 - 0.5, width: len, height: 1, background: `linear-gradient(90deg, rgba(255,255,255,0) 0%, ${s.c} 50%, rgba(255,255,255,0) 100%)`}} />
              <div style={{position: 'absolute', top: 0, left: len / 2 - 0.5, width: 1, height: len, background: `linear-gradient(180deg, rgba(255,255,255,0) 0%, ${s.c} 50%, rgba(255,255,255,0) 100%)`}} />
              <div style={{position: 'absolute', left: len / 2 - s.r, top: len / 2 - s.r, width: s.r * 2, height: s.r * 2, borderRadius: '50%', background: 'radial-gradient(circle, #ffffff 0%, rgba(200,225,255,0.85) 45%, rgba(140,190,255,0) 100%)'}} />
            </div>
          );
        }
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: s.x - s.r,
              top: y - s.r,
              width: s.r * 2,
              height: s.r * 2,
              borderRadius: '50%',
              background: s.c,
              opacity: o,
              boxShadow: s.r > 1.5 ? `0 0 ${s.r * 2.4}px ${s.c}` : undefined,
            }}
          />
        );
      })}
      <div style={{position: 'absolute', inset: 0, background: 'radial-gradient(120% 60% at 50% 0%, rgba(60,110,220,0.16) 0%, rgba(20,40,120,0) 70%)'}} />
      {/* 暗角 */}
      <div style={{position: 'absolute', inset: 0, background: 'radial-gradient(110% 82% at 50% 44%, rgba(0,0,0,0) 50%, rgba(1,4,14,0.52) 100%)'}} />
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
