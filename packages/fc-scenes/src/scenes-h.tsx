import React from 'react';
import {AbsoluteFill, Easing, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {THEME as T} from './themes/active';
const {C, FONT, TITLE_FONT, MONO, SERIF} = T;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/* ============================ 横屏 16:9 基础层（1920×1080） ============================ */
const PAPER_NOISE = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='340' height='340'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.42 0 0 0 0 0.34 0 0 0 0 0.22 0 0 0 0.12 0'/%3E%3C/filter%3E%3Crect width='340' height='340' filter='url(%23n)'/%3E%3C/svg%3E")`;
const PaperBackdrop: React.FC<{f: number}> = ({f}) => {
  const dx = Math.sin(f / 72) * 30;
  const dy = Math.cos(f / 92) * 22;
  const rot = Math.sin(f / 160) * 2.2;
  const gx = Math.cos(f / 58) * 70;
  const gy = Math.sin(f / 66) * 46;
  const sw1 = Math.sin(f / 84) * 26;
  const sw2 = Math.cos(f / 70) * 34;
  return (
    <AbsoluteFill style={{background: '#EFE5CE', overflow: 'hidden'}}>
      <AbsoluteFill
        style={{
          transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg) scale(1.08)`,
          backgroundImage:
            'radial-gradient(520px 380px at 14% 16%, rgba(203,184,150,.30), transparent 68%),' +
            'radial-gradient(460px 340px at 82% 12%, rgba(207,188,154,.28), transparent 70%),' +
            'radial-gradient(560px 420px at 68% 42%, rgba(198,178,142,.22), transparent 72%),' +
            'radial-gradient(500px 360px at 24% 62%, rgba(204,186,152,.26), transparent 70%),' +
            'radial-gradient(600px 420px at 86% 78%, rgba(196,176,140,.24), transparent 72%),' +
            'radial-gradient(420px 320px at 46% 90%, rgba(206,188,154,.22), transparent 70%),' +
            'radial-gradient(380px 300px at 56% 8%, rgba(255,252,242,.55), transparent 72%),' +
            'radial-gradient(420px 320px at 8% 88%, rgba(255,252,242,.45), transparent 72%)',
        }}
      />
      <AbsoluteFill style={{transform: `translate(${gx}px, ${gy}px)`, background: 'radial-gradient(640px 460px at 72% 30%, rgba(214,176,96,.20), transparent 70%)'}} />
      <AbsoluteFill style={{backgroundImage: PAPER_NOISE, backgroundSize: '340px 340px', opacity: 0.55, mixBlendMode: 'multiply'}} />
      {/* 流动的金色细线（参考片的丝带线条） */}
      <svg viewBox="0 0 1920 1080" width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        <g style={{transform: `translate(${sw1}px, ${sw1 * 0.4}px)`}} fill="none" stroke="#C49A4A" strokeLinecap="round">
          <path d="M -160 760 C 300 560, 560 900, 1010 720 S 1620 500, 2080 660" strokeWidth={3} opacity={0.36} />
          <path d="M -160 820 C 360 650, 620 960, 1080 800 S 1700 600, 2080 740" strokeWidth={1.6} opacity={0.22} />
        </g>
        <g style={{transform: `translate(${sw2}px, ${-sw2 * 0.5}px)`}} fill="none" stroke="#C49A4A" strokeLinecap="round">
          <path d="M -120 180 C 380 330, 720 60, 1180 250 S 1750 380, 2060 210" strokeWidth={2.4} opacity={0.28} />
          <path d="M 240 1100 C 520 880, 900 1010, 1200 880 S 1760 760, 2060 900" strokeWidth={2} opacity={0.22} />
        </g>
      </svg>
      <AbsoluteFill style={{background: 'radial-gradient(1200px 760px at 50% 44%, rgba(255,252,243,.5), transparent 70%)'}} />
      <AbsoluteFill style={{boxShadow: 'inset 0 0 240px rgba(146,122,84,.22)'}} />
    </AbsoluteFill>
  );
};
export const HBackground: React.FC<{f?: number}> = ({f}) => {
  const cf = useCurrentFrame();
  const ff = f ?? cf;
  const pulse = 0.5 + 0.5 * Math.sin((ff / 30) * 1.2);
  if (T.kind === 'paper') return <PaperBackdrop f={ff} />;
  return (
    <AbsoluteFill style={{background: C.bg, overflow: 'hidden', zIndex: 0}}>
      <AbsoluteFill style={{backgroundImage: C.glow}} />
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${C.lineSoft} 1px, transparent 1px), linear-gradient(90deg, ${C.lineSoft} 1px, transparent 1px)`,
          backgroundSize: '96px 96px',
          opacity: 0.55,
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 760,
          height: 760,
          left: -230,
          top: -260,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(217,178,95,.14), transparent 68%)',
          opacity: 0.55 + 0.35 * pulse,
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 680,
          height: 680,
          right: -220,
          bottom: -280,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(200,32,46,.16), transparent 68%)',
          opacity: 0.5 + 0.3 * (1 - pulse),
        }}
      />
    </AbsoluteFill>
  );
};

const HBadge: React.FC<{label: string}> = ({label}) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 7,
      fontFamily: FONT,
      fontSize: 19,
      fontWeight: 900,
      lineHeight: 1.2,
      color: C.barText,
      background: C.panel,
      border: `1.5px solid ${C.line}`,
      borderRadius: 999,
      padding: '6px 15px',
      letterSpacing: '.03em',
      whiteSpace: 'nowrap',
    }}
  >
    <span style={{width: 7, height: 7, borderRadius: 99, background: C.yellow, flex: 'none'}} />
    {label}
  </span>
);

export const HTopBar: React.FC<{meta: any; beats?: any[]}> = ({meta, beats}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const brand = meta.brand || {};
  const brandName = brand.name === undefined ? 'fcloop' : brand.name;
  const d = meta.disclosure || {};
  const labels = [d.marketing && '含营销信息', d.ai && 'AI 生成'].filter(Boolean) as string[];
  if (T.kind === 'paper') {
    const t = frame / fps;
    let cur: any = null;
    for (const b of beats || []) if (b.start <= t + 0.001) cur = b;
    const cp = cur?.props || {};
    const chapterNo = cp.chapterNo || '';
    const chapterTitle = cp.chapterTitle || '';
    const hideChapter = !chapterNo || cur?.scene === 'HChapter';
    return (
      <div style={{position: 'absolute', top: 34, left: 80, width: 1760, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontFamily: FONT, zIndex: 60}}>
        <div style={{display: 'flex', alignItems: 'baseline', gap: 14, opacity: hideChapter ? 0 : 1}}>
          <span style={{fontFamily: MONO, fontSize: 30, fontWeight: 900, color: C.orange, letterSpacing: '.02em'}}>{chapterNo}</span>
          <span style={{fontSize: 30, fontWeight: 800, color: C.ink, letterSpacing: '.03em'}}>{chapterTitle}</span>
        </div>
        <div style={{display: 'flex', alignItems: 'center', gap: 14}}>
          {labels.map((l) => (
            <span key={l} style={{fontSize: 17, fontWeight: 700, color: C.inkSoft, border: `1px solid ${C.line}`, background: 'rgba(255,253,246,.55)', borderRadius: 999, padding: '4px 12px', letterSpacing: '.04em'}}>{l}</span>
          ))}
          {brandName !== '' && (
            <span style={{fontFamily: SERIF, fontSize: 42, fontWeight: 900, color: C.ink, letterSpacing: '.14em', opacity: 0.86, lineHeight: 1}}>{brandName}</span>
          )}
        </div>
      </div>
    );
  }
  return (
    <div
      style={{
        position: 'absolute',
        top: 34,
        left: 80,
        width: 1760,
        height: 56,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontFamily: FONT,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
        {brandName !== '' && (
          <>
            <img src={staticFile('fc-mark.png')} style={{width: 42, height: 42, borderRadius: 10, display: 'block'}} />
            <span style={{fontFamily: TITLE_FONT, fontSize: 30, fontWeight: 900, color: C.ink, letterSpacing: '.02em'}}>{brandName}</span>
          </>
        )}
        {brand.tagline && (
          <>
            <span style={{width: 2, height: 20, background: C.divider, marginLeft: 6, marginRight: 4}} />
            <span style={{fontSize: 19, fontWeight: 800, color: C.barText, letterSpacing: '.04em'}}>{brand.tagline}</span>
          </>
        )}
      </div>
      <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
        {meta.category && (
          <span style={{fontSize: 20, fontWeight: 900, color: C.onRed, background: C.red, borderRadius: 999, padding: '6px 16px', letterSpacing: '.04em'}}>{meta.category}</span>
        )}
        {meta.tag && (
          <span style={{fontFamily: MONO, fontSize: 20, fontWeight: 900, color: C.yellow, background: C.chipBg, border: `1px solid ${C.line}`, borderRadius: 999, padding: '5px 14px'}}>{meta.tag}</span>
        )}
        {labels.map((l) => (
          <HBadge key={l} label={l} />
        ))}
        {brand.footer && <span style={{fontSize: 19, fontWeight: 700, color: C.dim, marginLeft: 6, letterSpacing: '.03em'}}>{brand.footer}</span>}
      </div>
    </div>
  );
};

const visUnits = (ch: string): number => {
  if (/\s/.test(ch)) return 0;
  if (/[，。、；：！？,.;:!?—…（）()《》“”"']/.test(ch)) return 0.45;
  if (/[一-鿿　-〿＀-￯]/.test(ch)) return 1;
  return 0.6;
};

export const HCaptions: React.FC<{D: any}> = ({D}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const c = D.captions.find((x: any) => t >= x.start && t < x.end);
  if (!c) return null;
  const paper = T.kind === 'paper';
  const lf = (t - c.start) * fps;
  const s = spring({frame: lf, fps, config: {damping: paper ? 18 : 16, mass: 0.5, stiffness: paper ? 240 : 280}});
  const sc = paper ? 1.05 - 0.05 * s : 1.07 - 0.07 * s;
  const op = interpolate(lf, [0, 2], [0, 1], clamp);
  const chars = c.chars && c.chars.length ? c.chars : [...c.text].map((ch: string) => ({c: ch}));
  const totalW = chars.reduce((a: number, ch: any) => a + visUnits(ch.c), 0);
  const fontSize = paper ? Math.min(46, Math.floor((46 * 36) / Math.max(1, totalW))) : Math.min(42, Math.floor((42 * 34) / Math.max(1, totalW)));
  let prevSpoken = false;
  if (paper) {
    return (
      <div style={{position: 'absolute', top: 930, left: 80, width: 1760, height: 104, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', zIndex: 50}}>
        <div style={{opacity: op, transform: `scale(${sc})`, fontFamily: FONT, fontSize, fontWeight: 900, letterSpacing: '.035em', lineHeight: 1.15, textAlign: 'center', whiteSpace: 'nowrap'}}>
          {chars.map((ch: any, i: number) => {
            const spoken = ch.s != null ? t >= ch.s - 0.03 : prevSpoken;
            prevSpoken = spoken;
            const active = ch.s != null && ch.e != null && t >= ch.s - 0.03 && t < ch.e + 0.05;
            const color = ch.hl ? C.capHl : spoken ? C.ink : 'rgba(22,18,13,.56)';
            return (
              <span
                key={i}
                style={{
                  display: 'inline-block',
                  color,
                  transform: active ? 'translateY(-4px) scale(1.05)' : 'none',
                  WebkitTextStroke: '9px rgba(247,240,224,.95)',
                  paintOrder: 'stroke fill',
                  filter: 'drop-shadow(0 2px 0 rgba(80,60,28,.12))',
                }}
              >
                {ch.c}
              </span>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div
      style={{
        position: 'absolute',
        top: 946,
        left: 80,
        width: 1760,
        height: 104,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 50,
      }}
    >
      <div
        style={{
          opacity: op,
          transform: `scale(${sc})`,
          background: 'rgba(7,7,10,.66)',
          borderRadius: 10,
          padding: '8px 30px',
          border: `1px solid ${C.lineSoft}`,
          fontFamily: FONT,
          fontSize,
          fontWeight: 900,
          letterSpacing: '.04em',
          lineHeight: 1.15,
          textAlign: 'center',
          whiteSpace: 'nowrap',
          filter: 'drop-shadow(0 4px 0 rgba(0,0,0,.4))',
        }}
      >
        {chars.map((ch: any, i: number) => {
          const spoken = ch.s != null ? t >= ch.s - 0.03 : prevSpoken;
          prevSpoken = spoken;
          const active = ch.s != null && ch.e != null && t >= ch.s - 0.03 && t < ch.e + 0.05;
          const color = spoken ? C.capSpoken : ch.hl ? C.capHl : C.capInk;
          return (
            <span
              key={i}
              style={{
                display: 'inline-block',
                color,
                transform: active ? 'translateY(-4px) scale(1.1)' : 'none',
                WebkitTextStroke: `6px ${C.capStroke}`,
                paintOrder: 'stroke fill',
              }}
            >
              {ch.c}
            </span>
          );
        })}
      </div>
    </div>
  );
};

/* ============================ 共用小工具 ============================ */
const HlText: React.FC<{text: string; hl?: string; style?: React.CSSProperties}> = ({text, hl, style}) => {
  const frame = useCurrentFrame();
  if (!hl || !text.includes(hl)) return <span style={style}>{text}</span>;
  const [a, ...rest] = text.split(hl);
  const paper = T.kind === 'paper';
  const sweep = Easing.out(Easing.cubic)(Math.max(0, Math.min(1, (frame - 12) / 16)));
  return (
    <span style={style}>
      {a}
      <span
        style={{
          color: paper ? C.red : C.yellow,
          backgroundImage: paper
            ? 'linear-gradient(transparent 82%, rgba(255,196,0,.72) 82%, rgba(255,196,0,.72) 96%, transparent 96%)'
            : `linear-gradient(transparent 80%, ${C.red} 80%, ${C.red} 94%, transparent 94%)`,
          backgroundRepeat: 'no-repeat',
          backgroundSize: `${sweep * 100}% 100%`,
          backgroundPosition: '0 0',
        }}
      >
        {hl}
      </span>
      {rest.join(hl)}
    </span>
  );
};

/** HCamera：每个节拍内的持续镜头运动（落定 + 慢推 + 漂移） */
export const HCamera: React.FC<{dur: number; seed?: number; children: React.ReactNode}> = ({dur, seed = 0, children}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const settle = spring({frame: f, fps, config: {damping: 200, mass: 1, stiffness: 95}});
  const q = Math.max(0, Math.min(1, f / Math.max(1, dur)));
  const zoom = 1.07 - 0.07 * settle + 0.03 * q;
  const px = Math.sin(f / 55 + seed * 1.7) * 8 + (seed % 2 ? 1 : -1) * q * 12;
  const py = Math.cos(f / 70 + seed * 0.9) * 6 - q * 7;
  return (
    <div style={{position: 'absolute', inset: 0, transform: `translate(${px}px, ${py}px) scale(${zoom})`, transformOrigin: '50% 48%', willChange: 'transform'}}>
      {children}
    </div>
  );
};

const enter = (frame: number, fps: number, delay = 0) => {
  const s = spring({frame: Math.max(0, frame - delay), fps, config: {damping: 18, mass: 0.6, stiffness: 170}});
  return {s, opacity: s, transform: `translateY(${(1 - s) * 42}px)`};
};

/* ============================ HTitle：黑底大字钩子 ============================ */
const HTitle: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const paper = T.kind === 'paper';
  const lines: any[] = p.lines?.length ? p.lines : [{text: p.title || ''}];
  const weight = Math.max(...lines.map((l) => [...String(l.text || '')].reduce((a, ch) => a + visUnits(ch), 0)), 1);
  const size = Math.min(p.size || 150, Math.floor(1380 / weight));
  const barIn = spring({frame: Math.max(0, frame - 2), fps, config: {damping: 14, mass: 0.6, stiffness: 160}});
  return (
    <div style={{position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 96px', boxSizing: 'border-box', fontFamily: FONT}}>
      <div style={{position: 'absolute', right: 40, top: 96, fontFamily: SERIF, fontSize: 300, fontWeight: 900, color: paper ? C.orange : C.yellow, opacity: paper ? 0.14 : 0.09, lineHeight: 1, transform: `translateY(${Math.sin(frame / 55) * 12}px) rotate(${Math.sin(frame / 90) * 2.5}deg) scale(${1 + 0.03 * Math.sin(frame / 42)})`}}>{p.index || '01'}</div>
      <div style={{position: 'absolute', left: 34, top: 130, width: 6, height: 190, background: C.red, borderRadius: 3, transform: `scaleY(${barIn})`, transformOrigin: 'top'}} />
      {(p.tag || p.kicker) && (
        <div style={{...enter(frame, fps, 0), display: 'flex', alignItems: 'center', gap: 12, marginBottom: 34}}>
          <span style={{width: 12, height: 12, background: C.red, display: 'inline-block'}} />
          <span style={{fontSize: 26, fontWeight: 800, color: paper ? C.orange : C.yellow, letterSpacing: '.22em'}}>{p.tag || p.kicker}</span>
          <span style={{flex: 'none', width: 120, height: 1.5, background: C.divider}} />
        </div>
      )}
      {lines.map((l, i) => (
        <div
          key={i}
          style={{
            ...enter(frame, fps, 4 + i * 5),
            fontFamily: FONT,
            fontSize: l.size || size,
            fontWeight: 900,
            lineHeight: 1.14,
            letterSpacing: l.text && /[A-Za-z]/.test(String(l.text)) ? '-.01em' : '.01em',
            color: l.color || C.ink,
            whiteSpace: 'nowrap',
          }}
        >
          <HlText text={String(l.text || '')} hl={l.hl} />
        </div>
      ))}
      {p.sub && <div style={{...enter(frame, fps, 10 + lines.length * 5), fontSize: 34, fontWeight: 700, color: C.inkSoft, marginTop: 34, letterSpacing: '.04em'}}>{p.sub}</div>}
    </div>
  );
};

/* ============================ HPoints：要点卡片 ============================ */
const HPoints: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const items: any[] = p.items || [];
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 84px', boxSizing: 'border-box', fontFamily: FONT}}>
      {(p.kicker || p.title) && (
        <div style={{display: 'flex', alignItems: 'baseline', gap: 22, marginBottom: 40}}>
          {p.kicker && <span style={{fontSize: 24, fontWeight: 900, color: C.yellow, letterSpacing: '.22em'}}>{p.kicker}</span>}
          {p.title && <span style={{fontSize: 50, fontWeight: 900, color: C.ink}}>{p.title}</span>}
        </div>
      )}
      <div style={{display: 'flex', gap: 38, alignItems: 'stretch'}}>
        {items.map((it, i) => {
          const e = enter(frame, fps, 6 + i * 9);
          return (
            <div
              key={i}
              style={{
                ...e,
                flex: 1,
                position: 'relative',
                background: C.panel,
                border: `1.5px solid ${C.line}`,
                borderRadius: 8,
                padding: '46px 48px 42px',
                overflow: 'hidden',
                boxShadow: '0 24px 60px rgba(0,0,0,.35)',
              }}
            >
              <div style={{position: 'absolute', right: 26, bottom: -34, fontFamily: SERIF, fontSize: 220, fontWeight: 900, color: C.yellow, opacity: 0.07, lineHeight: 1}}>{i + 1}</div>
              <div style={{display: 'flex', alignItems: 'center', gap: 14}}>
                <span style={{width: 14, height: 14, background: C.red}} />
                <span style={{fontFamily: MONO, fontSize: 28, fontWeight: 900, color: C.yellow, letterSpacing: '.08em'}}>{it.tag || String(i + 1).padStart(2, '0')}</span>
              </div>
              <div style={{fontSize: 66, fontWeight: 900, color: C.ink, marginTop: 28, lineHeight: 1.2, letterSpacing: '.01em'}}>{it.title}</div>
              {it.desc && <div style={{fontSize: 32, fontWeight: 700, color: C.inkSoft, marginTop: 20, lineHeight: 1.55}}>{it.desc}</div>}
              <div style={{width: 110 * e.s, height: 6, background: i === 0 ? C.red : C.yellow, borderRadius: 3, marginTop: 38}} />
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ============================ HCode：代码窗口（逐行打出） ============================ */
const TOKEN_RE = /(\/\/.*$|"[^"]*"|'[^']*'|`[^`]*`|\b(?:const|let|import|from|export|return|function|if|else|for|new|true|false|null|type|interface|=>)\b|\b\d+(?:\.\d+)?\b)/g;

function colorize(line: string) {
  const out: React.ReactNode[] = [];
  let last = 0;
  let k = 0;
  let m: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(line))) {
    if (m.index > last) out.push(<span key={k++}>{line.slice(last, m.index)}</span>);
    const t = m[0];
    let color: string = C.ink;
    if (t.startsWith('//')) color = C.dim;
    else if (/^["'`]/.test(t)) color = '#E08D6A';
    else if (/^\d/.test(t)) color = '#F0D9A0';
    else color = C.yellow;
    out.push(
      <span key={k++} style={{color, fontStyle: t.startsWith('//') ? 'italic' : 'normal'}}>
        {t}
      </span>,
    );
    last = m.index + t.length;
  }
  if (last < line.length) out.push(<span key={k++}>{line.slice(last)}</span>);
  return out;
}

const HCode: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lines: string[] = p.lines || [];
  const windowIn = spring({frame, fps, config: {damping: 20, mass: 0.7, stiffness: 140}});
  const start = 8;
  const per = Math.max(4, Math.min(9, Math.floor(96 / Math.max(1, lines.length))));
  const visible = Math.max(0, Math.min(lines.length, Math.floor((frame - start) / per) + 1));
  const hl: number[] = Array.isArray(p.highlight) ? p.highlight : [];
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 66px', boxSizing: 'border-box', fontFamily: FONT}}>
      <div
        style={{
          width: '100%',
          maxWidth: 1640,
          borderRadius: 12,
          overflow: 'hidden',
          border: `1.5px solid ${C.line}`,
          background: '#0A0908',
          opacity: windowIn,
          transform: `translateY(${(1 - windowIn) * 30}px)`,
          boxShadow: '0 34px 90px rgba(0,0,0,.55)',
        }}
      >
        <div style={{height: 62, background: C.panel, borderBottom: `1.5px solid ${C.line}`, display: 'flex', alignItems: 'center', gap: 12, padding: '0 26px'}}>
          <span style={{width: 14, height: 14, borderRadius: 99, background: C.red}} />
          <span style={{width: 14, height: 14, borderRadius: 99, background: C.yellow}} />
          <span style={{width: 14, height: 14, borderRadius: 99, background: C.dim}} />
          <span style={{fontFamily: MONO, fontSize: 25, color: C.inkSoft, marginLeft: 14}}>{p.file || 'script.tsx'}</span>
          <span style={{marginLeft: 'auto', fontFamily: MONO, fontSize: 20, fontWeight: 900, color: C.yellow, background: C.chipBg, border: `1px solid ${C.line}`, borderRadius: 6, padding: '3px 12px', letterSpacing: '.08em'}}>{p.lang || 'TSX'}</span>
        </div>
        <div style={{padding: '24px 32px 28px', fontFamily: MONO, fontSize: 30, lineHeight: 1.68, color: C.ink}}>
          {lines.map((ln, i) => {
            if (i >= visible) return null;
            const isHl = hl.length === 2 && i >= hl[0] && i <= hl[1];
            const isActive = i === visible - 1;
            return (
              <div
                key={i}
                style={{
                  display: 'flex',
                  gap: 22,
                  padding: '0 14px',
                  marginLeft: -14,
                  borderRadius: 4,
                  background: isActive ? 'rgba(217,178,95,.10)' : isHl ? 'rgba(217,178,95,.06)' : 'transparent',
                  borderLeft: `4px solid ${isHl ? C.red : 'transparent'}`,
                  whiteSpace: 'pre',
                }}
              >
                <span style={{width: 42, textAlign: 'right', color: C.dim, flex: 'none', userSelect: 'none'}}>{i + 1}</span>
                <span>
                  {colorize(ln)}
                  {isActive && <span style={{display: 'inline-block', width: 14, height: 30, background: C.red, marginLeft: 4, verticalAlign: -4, opacity: 0.9}} />}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================ HChart：柱状图 + 来源/日期 ============================ */
const HChart: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const bars: any[] = p.bars || [];
  const maxVal = p.max ?? Math.max(...bars.map((b) => +b.value || 0), 1) * 1.15;
  const hl = p.highlight ?? bars.length - 1;
  const BAR_H = 400;
  const AREA_H = 540;
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', padding: '104px 90px 0', boxSizing: 'border-box', fontFamily: FONT}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
        <span style={{width: 12, height: 12, background: C.red}} />
        <span style={{fontSize: 24, fontWeight: 900, color: C.yellow, letterSpacing: '.22em'}}>{p.kicker || '数据'}</span>
      </div>
      {p.title && (
        <div style={{...enter(frame, fps, 0), fontSize: 48, fontWeight: 900, color: C.ink, marginTop: 8, lineHeight: 1.25}}>
          <HlText text={String(p.title)} hl={p.hl} />
        </div>
      )}
      <div style={{position: 'relative', height: AREA_H, marginTop: 18}}>
        {[0.25, 0.5, 0.75, 1].map((r) => (
          <div key={r} style={{position: 'absolute', left: 40, right: 40, bottom: `${r * AREA_H}px`, borderTop: `1px dashed ${C.lineSoft}`, pointerEvents: 'none'}} />
        ))}
        <div style={{position: 'absolute', left: 40, right: 40, top: 0, height: AREA_H, display: 'flex', alignItems: 'flex-end', gap: 90, padding: '0 70px', borderBottom: `2px solid ${C.line}`, boxSizing: 'border-box'}}>
          {bars.map((b, i) => {
            const delay = 8 + i * 6;
            const s = spring({frame: Math.max(0, frame - delay), fps, config: {damping: 16, mass: 0.6, stiffness: 150}});
            const grow = clamp01((frame - delay) / 24);
            const h = Math.max(6, (+b.value / maxVal) * BAR_H * s);
            const isHl = i === hl;
            const shown = Math.round((+b.value || 0) * Easing.out(Easing.cubic)(grow));
            return (
              <div key={i} style={{flex: 1, height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 0}}>
                <div style={{fontSize: 56, fontWeight: 900, lineHeight: 1, color: isHl ? '#F0555F' : C.yellow, opacity: s, marginBottom: 12, fontVariantNumeric: 'tabular-nums'}}>
                  {shown}
                  <span style={{fontSize: 26, color: C.inkSoft, fontWeight: 800, marginLeft: 4}}>{b.unit ?? ''}</span>
                </div>
                <div
                  style={{
                    width: '100%',
                    maxWidth: 180,
                    height: h,
                    borderRadius: '8px 8px 0 0',
                    background: isHl ? 'linear-gradient(180deg, #E2424E 0%, #7E111B 100%)' : 'linear-gradient(180deg, #E8C15A 0%, rgba(217,178,95,.22) 100%)',
                    boxShadow: isHl ? '0 0 42px rgba(200,32,46,.35)' : 'none',
                  }}
                />
                <div style={{position: 'absolute', bottom: -46, left: 0, right: 0, textAlign: 'center', fontSize: 30, fontWeight: 800, color: isHl ? C.ink : C.inkSoft, letterSpacing: '.02em'}}>{b.label}</div>
              </div>
            );
          })}
        </div>
      </div>
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 46}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 10, fontSize: 24, fontWeight: 700, color: C.inkSoft, opacity: clamp01((frame - 14) / 12)}}>
          <span style={{width: 8, height: 8, borderRadius: 99, background: C.yellow}} />
          来源：{p.source || '未取得'}
          {p.date && <span style={{color: C.dim}}>· {p.date}</span>}
        </div>
        {p.note && <div style={{fontSize: 22, fontWeight: 700, color: C.dim, opacity: clamp01((frame - 14) / 12)}}>{p.note}</div>}
      </div>
    </div>
  );
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/* ============================ HQuote：观点金句 ============================ */
const HQuote: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lines: any[] = p.lines?.length ? p.lines : [{text: p.text || ''}];
  const weight = Math.max(...lines.map((l) => [...String(l.text || '')].reduce((a, ch) => a + visUnits(ch), 0)), 1);
  const size = Math.min(p.size || 118, Math.floor(1320 / weight));
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 120px', boxSizing: 'border-box', fontFamily: FONT, position: 'relative'}}>
      <div style={{position: 'absolute', left: 96, top: 44, fontFamily: SERIF, fontSize: 240, fontWeight: 900, color: C.yellow, opacity: 0.16, lineHeight: 1}}>“</div>
      {lines.map((l, i) => (
        <div key={i} style={{...enter(frame, fps, 4 + i * 6), fontSize: l.size || size, fontWeight: 900, lineHeight: 1.28, color: C.ink, letterSpacing: '.01em', whiteSpace: 'nowrap'}}>
          <HlText text={String(l.text || '')} hl={l.hl} />
        </div>
      ))}
      <div style={{width: 150, height: 5, background: C.red, marginTop: 42, opacity: clamp01(frame / 14)}} />
      {p.by && <div style={{fontSize: 30, fontWeight: 700, color: C.inkSoft, marginTop: 22, letterSpacing: '.06em'}}>— {p.by}</div>}
    </div>
  );
};

/* ============================ HCta：行动号召 ============================ */
const HCta: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lines: any[] = p.lines?.length ? p.lines : [{text: p.title || ''}];
  const btn = spring({frame: Math.max(0, frame - 14), fps, config: {damping: 12, mass: 0.5, stiffness: 220}});
  const mark = spring({frame: Math.max(0, frame - 6), fps, config: {damping: 16, mass: 0.7, stiffness: 140}});
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 110px', boxSizing: 'border-box', fontFamily: FONT}}>
      <div style={{maxWidth: 1180}}>
        {p.kicker && <div style={{...enter(frame, fps, 0), fontSize: 25, fontWeight: 900, color: C.yellow, letterSpacing: '.22em', marginBottom: 26}}>{p.kicker}</div>}
        {lines.map((l, i) => (
          <div key={i} style={{...enter(frame, fps, 3 + i * 5), fontSize: l.size || 114, fontWeight: 900, lineHeight: 1.18, color: l.color || C.ink, letterSpacing: '.01em', whiteSpace: 'nowrap'}}>
            <HlText text={String(l.text || '')} hl={l.hl} />
          </div>
        ))}
        {(p.button || p.pill) && (
          <div style={{display: 'inline-flex', alignItems: 'center', gap: 14, marginTop: 44, transform: `scale(${0.85 + 0.15 * btn})`, opacity: btn, background: 'linear-gradient(135deg, #E8C15A 0%, #D9B25F 60%, #C8202E 140%)', color: C.onAccent, fontSize: 40, fontWeight: 900, padding: '16px 50px', borderRadius: 999, boxShadow: '0 16px 46px rgba(217,178,95,.32)', letterSpacing: '.04em'}}>
            <span style={{width: 26, height: 26, borderRadius: 99, border: `5px solid ${C.onAccent}`, position: 'relative'}}>
              <span style={{position: 'absolute', right: -10, bottom: -8, width: 14, height: 4, background: C.onAccent, borderRadius: 2, transform: 'rotate(45deg)'}} />
            </span>
            {p.button || p.pill}
          </div>
        )}
        {p.sub && <div style={{...enter(frame, fps, 12), fontSize: 30, fontWeight: 700, color: C.inkSoft, marginTop: 26, letterSpacing: '.03em'}}>{p.sub}</div>}
      </div>
      <div style={{position: 'relative', width: 320, height: 320, opacity: mark, transform: `scale(${0.86 + 0.14 * mark}) rotate(${(1 - mark) * -8}deg)`}}>
        <div style={{position: 'absolute', inset: -34, borderRadius: '50%', border: `1.5px solid ${C.line}`, opacity: 0.7}} />
        <div style={{position: 'absolute', inset: -10, borderRadius: 64, background: 'radial-gradient(circle, rgba(217,178,95,.28), transparent 70%)'}} />
        <img src={staticFile('fc-mark.png')} style={{width: 320, height: 320, borderRadius: 76, display: 'block', position: 'relative', boxShadow: '0 30px 80px rgba(0,0,0,.6)'}} />
      </div>
    </div>
  );
};

/* ============================ HSaveCard：横屏收藏终卡 ============================ */
const HSaveCard: React.FC<any> = ({p, D}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const meta = D?.meta || {};
  const keyword = p.keyword || meta.search?.keyword || '';
  const series = p.series || meta.series || {};
  const reason = p.reason || meta.save?.reason || '';
  const sources: any[] = p.sources || [];
  const sourcesText = sources.map((s) => (typeof s === 'string' ? s : `${s.text || ''}${s.source ? `｜${s.source}` : ''}`)).filter(Boolean);
  const mark = spring({frame: Math.max(0, frame - 6), fps, config: {damping: 16, mass: 0.7, stiffness: 140}});
  const starIn = spring({frame: Math.max(0, frame - 2), fps, config: {damping: 10, mass: 0.5, stiffness: 200}});
  if (T.kind === 'paper') {
    return (
      <div style={{position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 120px', boxSizing: 'border-box', fontFamily: FONT}}>
        <div style={{maxWidth: 1280}}>
          <div style={{...enter(frame, fps, 0), display: 'flex', alignItems: 'center', gap: 14, marginBottom: 28}}>
            <span style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 48, height: 48, borderRadius: 12, background: C.red, color: '#FFFDF6', fontSize: 28, fontWeight: 900, transform: `scale(${0.4 + 0.6 * starIn}) rotate(${starIn * 360}deg)`}}>★</span>
            <span style={{fontSize: 34, fontWeight: 900, color: C.red, letterSpacing: '.14em'}}>{p.heading || '先收藏 · 慢慢看'}</span>
          </div>
          {reason && (
            <div style={{...enter(frame, fps, 4), fontFamily: FONT, fontSize: 84, fontWeight: 900, lineHeight: 1.18, color: C.ink}}>
              <HlText text={reason} hl={keyword} />
            </div>
          )}
          <div style={{...enter(frame, fps, 10), display: 'flex', alignItems: 'center', gap: 16, marginTop: 36, flexWrap: 'wrap'}}>
            {keyword && (
              <span style={{display: 'inline-flex', alignItems: 'center', gap: 10, background: C.ink, color: '#FBF6E7', fontSize: 36, fontWeight: 900, padding: '12px 32px', borderRadius: 999, transform: `scale(${1 + 0.03 * Math.sin(frame / 9)})`, boxShadow: `0 0 ${18 + 12 * Math.sin(frame / 11)}px rgba(226,66,78,${0.3 + 0.15 * Math.sin(frame / 11)})`}}>
                搜索：{keyword}
              </span>
            )}
            {(series.episode || series.name) && (
              <span style={{fontSize: 30, fontWeight: 900, color: C.inkSoft}}>{[series.episode, series.name, series.collection].filter(Boolean).join(' · ')}</span>
            )}
            {series.next && <span style={{fontSize: 30, fontWeight: 900, color: C.red}}>{`下集预告：${series.next}`}</span>}
          </div>
          {sourcesText.length > 0 && (
            <div style={{...enter(frame, fps, 16), marginTop: 28, fontSize: 24, fontWeight: 700, color: C.muted, lineHeight: 1.5}}>
              {sourcesText.slice(0, 3).map((s, i) => (
                <div key={i}>{`依据：${s}`}</div>
              ))}
            </div>
          )}
          {p.note && <div style={{...enter(frame, fps, 18), marginTop: 20, fontSize: 30, fontWeight: 800, color: C.ink, letterSpacing: '.02em'}}>{p.note}</div>}
        </div>
        <div style={{position: 'relative', width: 280, height: 280, opacity: mark, transform: `translateY(${Math.sin(frame / 30) * 9}px) scale(${0.86 + 0.14 * mark}) rotate(${(1 - mark) * -8 + Math.sin(frame / 60) * 2.5}deg)`}}>
          {[0, 1].map((k) => {
            const ph = ((frame + k * 36) % 72) / 72;
            return <div key={k} style={{position: 'absolute', inset: -30, borderRadius: '50%', border: `2px solid ${C.red}`, opacity: (1 - ph) * 0.4, transform: `scale(${0.9 + ph * 0.45})`}} />;
          })}
          <div style={{position: 'absolute', inset: -30, borderRadius: '50%', border: `1.5px solid ${C.line}`, opacity: 0.8}} />
          <img src={staticFile('fc-mark.png')} style={{width: 280, height: 280, borderRadius: 66, display: 'block', position: 'relative', boxShadow: '0 24px 60px rgba(120,96,56,.28)'}} />
        </div>
      </div>
    );
  }
  return (
    <div style={{position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 110px', boxSizing: 'border-box', fontFamily: FONT}}>
      <div style={{maxWidth: 1280}}>
        <div style={{...enter(frame, fps, 0), display: 'flex', alignItems: 'center', gap: 14, marginBottom: 30}}>
          <span style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 52, height: 52, borderRadius: 14, background: C.yellow, color: C.onAccent, fontSize: 30, fontWeight: 900}}>★</span>
          <span style={{fontSize: 30, fontWeight: 900, color: C.yellow, letterSpacing: '.14em'}}>{p.heading || '先收藏 · 照着做'}</span>
        </div>
        {reason && (
          <div style={{...enter(frame, fps, 4), fontFamily: FONT, fontSize: 88, fontWeight: 900, lineHeight: 1.16, color: C.ink}}>
            <HlText text={reason} hl={keyword} />
          </div>
        )}
        <div style={{...enter(frame, fps, 10), display: 'flex', alignItems: 'center', gap: 16, marginTop: 38, flexWrap: 'wrap'}}>
          {keyword && (
            <span style={{display: 'inline-flex', alignItems: 'center', gap: 10, background: 'linear-gradient(135deg, #E8C15A 0%, #D9B25F 60%, #C8202E 140%)', color: C.onAccent, fontSize: 38, fontWeight: 900, padding: '12px 34px', borderRadius: 999}}>
              🔍 {keyword}
            </span>
          )}
          {(series.episode || series.name) && (
            <span style={{fontSize: 30, fontWeight: 900, color: C.inkSoft}}>{[series.episode, series.name, series.collection].filter(Boolean).join(' · ')}</span>
          )}
          {series.next && <span style={{fontSize: 30, fontWeight: 900, color: C.yellow}}>{`下集预告：${series.next}`}</span>}
        </div>
        {sourcesText.length > 0 && (
          <div style={{...enter(frame, fps, 16), marginTop: 30, fontSize: 24, fontWeight: 700, color: C.muted, lineHeight: 1.5}}>
            {sourcesText.slice(0, 3).map((s, i) => (
              <div key={i}>{`依据：${s}`}</div>
            ))}
          </div>
        )}
        {p.note && <div style={{...enter(frame, fps, 18), marginTop: 22, fontSize: 26, fontWeight: 700, color: C.inkSoft}}>{p.note}</div>}
      </div>
      <div style={{position: 'relative', width: 280, height: 280, opacity: mark, transform: `scale(${0.86 + 0.14 * mark}) rotate(${(1 - mark) * -8}deg)`}}>
        <div style={{position: 'absolute', inset: -30, borderRadius: '50%', border: `1.5px solid ${C.line}`, opacity: 0.7}} />
        <img src={staticFile('fc-mark.png')} style={{width: 280, height: 280, borderRadius: 66, display: 'block', position: 'relative', boxShadow: '0 30px 80px rgba(0,0,0,.6)'}} />
      </div>
    </div>
  );
};

/* ============================ 纸感横屏场景（paper 主题） ============================ */
const HPanel: React.FC<{style?: React.CSSProperties; children?: React.ReactNode}> = ({style, children}) => (
  <div style={{background: C.panel, border: `1.5px solid ${C.line}`, borderRadius: 16, boxShadow: '0 18px 44px rgba(110,88,52,.13)', ...style}}>{children}</div>
);

const SceneHeader: React.FC<{kicker?: string; title?: string; hl?: string; sub?: string; frame: number; fps: number; paper?: boolean}> = ({kicker, title, hl, sub, frame, fps, paper}) => (
  <div style={{marginBottom: 34}}>
    {kicker && (
      <div style={{...enter(frame, fps, 0), display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14}}>
        <span style={{width: 12, height: 12, background: C.red, display: 'inline-block'}} />
        <span style={{fontSize: 24, fontWeight: 900, color: paper ? C.red : C.yellow, letterSpacing: '.24em'}}>{kicker}</span>
      </div>
    )}
    {title && (
      <div style={{...enter(frame, fps, 2), fontSize: 58, fontWeight: 900, color: C.ink, lineHeight: 1.22, letterSpacing: '.01em'}}>
        <HlText text={title} hl={hl} />
      </div>
    )}
    {sub && <div style={{...enter(frame, fps, 6), fontSize: 32, fontWeight: 700, color: C.inkSoft, marginTop: 14, lineHeight: 1.5}}>{sub}</div>}
  </div>
);

/** HChapter：章节卡（大号章节号 + 标题） */
const HChapter: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const paper = T.kind === 'paper';
  const title = String(p.title || '');
  const tw = Math.max(1, [...title].reduce((a, ch) => a + visUnits(ch), 0));
  const size = Math.min(p.size || 108, Math.floor((p.no ? 900 : 1120) / tw));
  const e0 = enter(frame, fps, 0);
  const nIn = spring({frame: Math.max(0, frame - 3), fps, config: {damping: 11, mass: 0.55, stiffness: 190}});
  const tIn = spring({frame: Math.max(0, frame - 7), fps, config: {damping: 12, mass: 0.6, stiffness: 170}});
  const e2 = spring({frame: Math.max(0, frame - 12), fps, config: {damping: 16, mass: 0.6, stiffness: 150}});
  const lineW = spring({frame: Math.max(0, frame - 10), fps, config: {damping: 14, mass: 0.6, stiffness: 150}});
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 100px 70px', boxSizing: 'border-box', fontFamily: FONT}}>
      {p.kicker && <div style={{...e0, fontSize: 28, fontWeight: 900, color: paper ? C.red : C.yellow, letterSpacing: '.34em', marginBottom: 26}}>{p.kicker}</div>}
      <div style={{display: 'flex', alignItems: 'baseline', gap: 32, whiteSpace: 'nowrap'}}>
        {p.no && <span style={{fontFamily: MONO, fontSize: 150, fontWeight: 900, color: C.orange, lineHeight: 1, letterSpacing: '-.02em', display: 'inline-block', opacity: nIn, transform: `translateX(${(1 - nIn) * -80}px) translateY(${Math.sin(frame / 40) * 5}px) rotate(${(1 - nIn) * -7}deg) scale(${0.75 + 0.25 * nIn})`}}>{p.no}</span>}
        <span style={{fontSize: size, fontWeight: 900, color: C.ink, lineHeight: 1.1, letterSpacing: '.01em', display: 'inline-block', opacity: tIn, transform: `translateX(${(1 - tIn) * 90}px) scale(${0.9 + 0.1 * tIn})`}}>{title}</span>
      </div>
      <div style={{width: 160 * lineW, height: 6, background: C.red, borderRadius: 3, marginTop: 46}} />
      {p.sub && <div style={{opacity: e2, transform: `translateY(${(1 - e2) * 26}px)`, fontSize: 36, fontWeight: 700, color: C.inkSoft, marginTop: 28, letterSpacing: '.08em'}}>{p.sub}</div>}
    </div>
  );
};

/** HCards：3 张要点卡片 + 底部结论条 */
const HCards: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const paper = T.kind === 'paper';
  const cards: any[] = p.cards || [];
  const tones = [C.orange, C.red, paper ? C.blue : C.yellow, C.green];
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '120px 130px 60px', boxSizing: 'border-box', fontFamily: FONT}}>
      <SceneHeader kicker={p.kicker} title={p.title} hl={p.hl} sub={p.sub} frame={frame} fps={fps} paper={paper} />
      <div style={{display: 'flex', gap: 34, alignItems: 'stretch'}}>
        {cards.map((c, i) => {
          const e = enter(frame, fps, 6 + i * 8);
          const tone = c.color || tones[i % tones.length];
          const floatY = Math.sin((frame + i * 22) / 26) * 5;
          const sw = Math.max(0, Math.min(1, (frame - 30 - i * 12) / 24));
          return (
            <HPanel key={i} style={{...e, transform: `translateY(${(1 - e.s) * 42 + floatY}px)`, flex: 1, position: 'relative', padding: '40px 42px 38px', overflow: 'hidden'}}>
              <div style={{position: 'absolute', top: -60, bottom: -60, left: 0, width: 110, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.6), transparent)', transform: `rotate(18deg) translateX(${-260 + sw * 900}px)`, opacity: sw > 0 && sw < 1 ? 0.85 : 0, pointerEvents: 'none'}} />
              <div style={{position: 'absolute', right: 22, top: 10, fontFamily: SERIF, fontSize: 170, fontWeight: 900, color: tone, opacity: 0.12, lineHeight: 1, transform: `translateY(${Math.sin((frame + i * 18) / 50) * 8}px)`}}>{i + 1}</div>
              {c.tag && (
                <div style={{display: 'inline-flex', alignItems: 'center', gap: 10, fontFamily: MONO, fontSize: 24, fontWeight: 900, color: tone, letterSpacing: '.12em'}}>
                  <span style={{width: 12, height: 12, background: tone}} />
                  {c.tag}
                </div>
              )}
              <div style={{fontSize: 56, fontWeight: 900, color: C.ink, marginTop: 24, lineHeight: 1.22, whiteSpace: 'nowrap'}}>{c.title}</div>
              {c.desc && <div style={{fontSize: 29, fontWeight: 700, color: C.inkSoft, marginTop: 18, lineHeight: 1.55}}>{c.desc}</div>}
              <div style={{width: 90 * e.s, height: 6, background: tone, borderRadius: 3, marginTop: 32}} />
            </HPanel>
          );
        })}
      </div>
      {p.footer && (
        <div style={{...enter(frame, fps, 8 + cards.length * 8), marginTop: 36, alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 16, background: C.ink, color: '#FBF6E7', fontSize: 38, fontWeight: 900, padding: '18px 40px', borderRadius: 10, letterSpacing: '.03em'}}>
          <span style={{width: 14, height: 14, background: C.orange, display: 'inline-block'}} />
          {p.footer}
        </div>
      )}
    </div>
  );
};

/** HGoods：好卖 vs 砸手里（售价/进价/毛利） */
const HGoods: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const paper = T.kind === 'paper';
  const items: any[] = p.items || [];
  const hot = items.filter((x) => x.hot);
  const dead = items.filter((x) => !x.hot);
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '110px 120px 40px', boxSizing: 'border-box', fontFamily: FONT}}>
      <SceneHeader kicker={p.kicker} title={p.title} hl={p.hl} frame={frame} fps={fps} paper={paper} />
      <div style={{display: 'flex', gap: 34, alignItems: 'stretch'}}>
        {hot.map((it, i) => {
          const e = enter(frame, fps, 6 + i * 8);
          const price = +it.price || 0;
          const cost = +it.cost || 0;
          const margin = price ? Math.round(((price - cost) / price) * 100) : 0;
          const cnt = Easing.out(Easing.cubic)(clamp01((frame - 8 - i * 8) / 26));
          const badge = spring({frame: Math.max(0, frame - 18 - i * 8), fps, config: {damping: 10, mass: 0.5, stiffness: 210}});
          const floatY = Math.sin((frame + i * 24) / 28) * 5;
          return (
            <HPanel key={i} style={{...e, transform: `translateY(${(1 - e.s) * 42 + floatY}px)`, width: 500, padding: '34px 38px 32px', position: 'relative'}}>
              <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
                <span style={{fontSize: 52, fontWeight: 900, color: C.ink}}>{it.name}</span>
                <span style={{fontSize: 24, fontWeight: 900, color: '#0E7A3C', background: 'rgba(14,159,78,.14)', border: '1px solid rgba(14,159,78,.45)', borderRadius: 999, padding: '6px 16px', display: 'inline-block', opacity: badge, transform: `scale(${0.5 + 0.5 * badge}) rotate(${(1 - badge) * -12}deg)`}}>好卖</span>
              </div>
              <div style={{display: 'flex', alignItems: 'baseline', gap: 26, marginTop: 26}}>
                <div>
                  <div style={{fontSize: 22, fontWeight: 700, color: C.muted}}>售价</div>
                  <div style={{fontSize: 48, fontWeight: 900, color: C.ink, fontVariantNumeric: 'tabular-nums'}}>¥{Math.round(price * cnt)}</div>
                </div>
                <div style={{fontSize: 40, color: C.dim, fontWeight: 900}}>→</div>
                <div>
                  <div style={{fontSize: 22, fontWeight: 700, color: C.muted}}>进价</div>
                  <div style={{fontSize: 48, fontWeight: 900, color: C.inkSoft, fontVariantNumeric: 'tabular-nums'}}>¥{Math.round(cost * cnt)}</div>
                </div>
                <div style={{marginLeft: 'auto', textAlign: 'right'}}>
                  <div style={{fontSize: 22, fontWeight: 700, color: C.muted}}>毛利</div>
                  <div style={{fontSize: 56, fontWeight: 900, color: C.red, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums'}}>{Math.round(margin * cnt)}%</div>
                </div>
              </div>
              <div style={{display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', marginTop: 26, background: 'rgba(22,18,13,.10)'}}>
                <div style={{width: `${100 - margin * cnt}%`, background: 'rgba(22,18,13,.34)'}} />
                <div style={{width: `${margin * cnt}%`, background: paper ? `linear-gradient(90deg, ${C.orange}, ${C.red})` : C.yellow}} />
              </div>
              <div style={{display: 'flex', justifyContent: 'space-between', fontSize: 20, fontWeight: 700, color: C.muted, marginTop: 8}}>
                <span>成本</span>
                <span>毛利</span>
              </div>
            </HPanel>
          );
        })}
        <div style={{display: 'flex', flexDirection: 'column', gap: 18, flex: 1}}>
          {dead.map((it, i) => {
            const e = enter(frame, fps, 22 + i * 6);
            const st = spring({frame: Math.max(0, frame - 34 - i * 9), fps, config: {damping: 10, mass: 0.5, stiffness: 220}});
            const floatY = Math.sin((frame + i * 20) / 30) * 4;
            return (
              <div key={i} style={{...e, transform: `translateY(${(1 - e.s) * 42 + floatY}px)`, flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(22,18,13,.055)', border: `1.5px dashed ${C.line}`, borderRadius: 14, padding: '0 32px'}}>
                <span style={{fontSize: 38, fontWeight: 800, color: C.muted}}>{it.name}</span>
                <span style={{fontSize: 26, fontWeight: 900, color: C.red, border: `2.5px solid ${C.red}`, borderRadius: 8, padding: '4px 16px', letterSpacing: '.1em', display: 'inline-block', opacity: st, transform: `rotate(${-5 + (1 - st) * -14}deg) scale(${1.8 - 0.8 * st})`}}>砸在手里</span>
              </div>
            );
          })}
        </div>
      </div>
      {p.note && <div style={{...enter(frame, fps, 34), marginTop: 30, fontSize: 30, fontWeight: 700, color: C.inkSoft, letterSpacing: '.02em'}}>{p.note}</div>}
    </div>
  );
};

/** HBars：柱状图对比 + 印章 */
const HBars: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const paper = T.kind === 'paper';
  const bars: any[] = p.bars || [];
  const maxVal = p.max ?? Math.max(...bars.map((b) => +b.value || 0), 1) * 1.18;
  const hlIdx = p.highlight ?? bars.length - 1;
  const AREA_H = 330;
  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
  const stampIn = spring({frame: Math.max(0, frame - 20), fps, config: {damping: 12, mass: 0.5, stiffness: 180}});
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '110px 130px 40px', boxSizing: 'border-box', fontFamily: FONT}}>
      <SceneHeader kicker={p.kicker} title={p.title} hl={p.hl} frame={frame} fps={fps} paper={paper} />
      <div style={{display: 'flex', alignItems: 'flex-end', gap: 150, height: AREA_H + 96, padding: '0 120px', borderBottom: `2px solid ${C.line}`, position: 'relative'}}>
        {[0.33, 0.66, 1].map((r) => (
          <div key={r} style={{position: 'absolute', left: 0, right: 0, bottom: 96 + r * AREA_H, borderTop: `1.5px dashed ${C.lineSoft}`}} />
        ))}
        {bars.map((b, i) => {
          const delay = 8 + i * 8;
          const grow = clamp01((frame - delay) / 22);
          const e = Easing.out(Easing.cubic)(grow);
          const isHl = i === hlIdx;
          const h = Math.max(8, ((+b.value || 0) / maxVal) * AREA_H * e);
          return (
            <div key={i} style={{flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', position: 'relative'}}>
              <div style={{fontSize: 60, fontWeight: 900, lineHeight: 1, color: isHl ? C.red : C.ink, marginBottom: 14, opacity: grow, fontVariantNumeric: 'tabular-nums'}}>
                {Math.round((+b.value || 0) * e)}
                <span style={{fontSize: 28, color: C.inkSoft, marginLeft: 4}}>{b.unit ?? ''}</span>
              </div>
              <div style={{width: 170, height: h, borderRadius: '10px 10px 0 0', background: isHl ? `linear-gradient(180deg, ${C.orange}, ${C.red})` : 'rgba(22,18,13,.22)', boxShadow: isHl ? `0 0 ${34 + 16 * Math.sin(frame / 11)}px rgba(226,66,78,${0.34 + 0.16 * Math.sin(frame / 11)})` : 'none'}} />
              <div style={{position: 'absolute', bottom: -50, fontSize: 32, fontWeight: 800, color: isHl ? C.ink : C.inkSoft, whiteSpace: 'nowrap'}}>{b.label}</div>
            </div>
          );
        })}
        {p.stamp && (
          <div style={{position: 'absolute', right: 40, top: 10, transform: `rotate(-8deg) scale(${0.8 + 0.2 * stampIn})`, opacity: clamp01((frame - 20) / 8), border: `5px solid ${C.red}`, color: C.red, borderRadius: 14, padding: '10px 28px', fontSize: 64, fontWeight: 900, letterSpacing: '.12em'}}>{p.stamp}</div>
        )}
      </div>
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 62}}>
        {p.note && <div style={{...enter(frame, fps, 24), fontSize: 34, fontWeight: 800, color: C.ink}}>{p.note}</div>}
        {p.source && (
          <div style={{fontSize: 24, fontWeight: 700, color: C.muted}}>
            来源：{p.source}
            {p.date ? ` · ${p.date}` : ''}
          </div>
        )}
      </div>
    </div>
  );
};

/** HErosion：毛利被库存侵蚀 + 服装店案例 */
const HErosion: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const paper = T.kind === 'paper';
  const bar = p.bar || {};
  const cs = p.case || {};
  const total = +bar.total || 100;
  const loss = Math.min(+bar.loss || 0, total);
  const rest = total - loss;
  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
  const grow = Easing.out(Easing.cubic)(clamp01((frame - 8) / 26));
  const eat = Easing.out(Easing.cubic)(clamp01((frame - 34) / 22));
  const mGrow = Easing.out(Easing.cubic)(clamp01((frame - 30) / 20));
  const resIn = clamp01((frame - 46) / 10);
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '110px 130px 40px', boxSizing: 'border-box', fontFamily: FONT}}>
      <SceneHeader kicker={p.kicker} title={p.title} hl={p.hl} frame={frame} fps={fps} paper={paper} />
      <HPanel style={{...enter(frame, fps, 4), padding: '34px 40px 30px'}}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'baseline'}}>
          <span style={{fontSize: 30, fontWeight: 900, color: C.ink}}>{bar.label || '毛利'}</span>
          <span style={{fontSize: 28, fontWeight: 800, color: C.muted}}>100%</span>
        </div>
        <div style={{position: 'relative', height: 88, borderRadius: 12, overflow: 'hidden', background: 'rgba(22,18,13,.08)', marginTop: 18}}>
          <div style={{position: 'absolute', left: 0, top: 0, bottom: 0, width: `${total * grow}%`, background: paper ? `linear-gradient(90deg, ${C.orange}, ${C.red})` : C.yellow}} />
          <div style={{position: 'absolute', top: 0, bottom: 0, right: 0, width: `${((loss * eat) / total) * 100}%`, background: 'repeating-linear-gradient(-45deg, rgba(22,18,13,.78) 0 10px, rgba(22,18,13,.52) 10px 20px)', backgroundSize: '40px 40px', backgroundPosition: `${frame * 1.6}px 0px`}} />
        </div>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18}}>
          <span style={{display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 30, fontWeight: 800, color: C.ink}}>
            <span style={{width: 16, height: 16, background: C.red, display: 'inline-block'}} />
            {bar.restLabel || '剩下的毛利'} {total - Math.round(loss * eat)}%
          </span>
          <span style={{display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 30, fontWeight: 800, color: C.inkSoft}}>
            <span style={{width: 16, height: 16, background: 'rgba(22,18,13,.68)', display: 'inline-block'}} />
            {bar.lossLabel || '卖不掉的货'} −{Math.round(loss * eat)}%
          </span>
        </div>
        {bar.note && <div style={{fontSize: 26, fontWeight: 700, color: C.muted, marginTop: 14}}>{bar.note}</div>}
      </HPanel>
      <HPanel style={{...enter(frame, fps, 22), marginTop: 28, padding: '28px 40px'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 26}}>
          <span style={{fontSize: 42, fontWeight: 900, color: C.ink, whiteSpace: 'nowrap'}}>{cs.label}</span>
          <div style={{flex: 1, height: 28, borderRadius: 14, background: 'rgba(22,18,13,.08)', overflow: 'hidden'}}>
            <div style={{width: `${(+cs.margin || 0) * mGrow}%`, height: '100%', background: C.red, borderRadius: 14}} />
          </div>
          <span style={{fontSize: 40, fontWeight: 900, color: C.red, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums'}}>{Math.round((+cs.margin || 0) * mGrow)}% 毛利</span>
          <span style={{fontSize: 44, fontWeight: 900, color: C.red, whiteSpace: 'nowrap', paddingLeft: 26, borderLeft: '3px solid rgba(22,18,13,.18)', opacity: resIn, transform: `scale(${0.9 + 0.1 * resIn})`}}>{cs.result}</span>
        </div>
        {cs.items?.length > 0 && (
          <div style={{display: 'flex', alignItems: 'center', gap: 14, marginTop: 18}}>
            <span style={{fontSize: 26, fontWeight: 700, color: C.muted}}>永远有：</span>
            {cs.items.map((t: string, i: number) => (
              <span key={i} style={{fontSize: 24, fontWeight: 800, color: C.inkSoft, background: 'rgba(22,18,13,.07)', border: `1px solid ${C.line}`, borderRadius: 999, padding: '7px 16px', whiteSpace: 'nowrap', opacity: clamp01((frame - 34 - i * 5) / 8)}}>{t}</span>
            ))}
          </div>
        )}
      </HPanel>
    </div>
  );
};

/** HGrid：3×2 商品网格 */
const HGrid: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const paper = T.kind === 'paper';
  const items: any[] = p.items || [];
  const tones = [C.red, C.blue, C.orange, C.green, C.ink, C.red];
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '120px 130px 50px', boxSizing: 'border-box', fontFamily: FONT}}>
      <SceneHeader kicker={p.kicker} title={p.title} hl={p.hl} frame={frame} fps={fps} paper={paper} />
      <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 26}}>
        {items.map((it, i) => {
          const e = enter(frame, fps, 6 + i * 5);
          const tone = it.color || tones[i % tones.length];
          const ch = String(it.name || '').trim()[0] || '·';
          const floatY = Math.sin((frame + i * 18) / 24) * 5;
          const mon = spring({frame: Math.max(0, frame - 8 - i * 5), fps, config: {damping: 11, mass: 0.5, stiffness: 210}});
          return (
            <HPanel key={i} style={{...e, transform: `translateY(${(1 - e.s) * 42 + floatY}px)`, display: 'flex', alignItems: 'center', gap: 22, padding: '24px 28px'}}>
              <span style={{width: 84, height: 84, borderRadius: 20, background: tone, color: '#FFFDF6', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 40, fontWeight: 900, flex: 'none', transform: `scale(${0.55 + 0.45 * mon}) rotate(${(1 - mon) * -18}deg)`}}>{ch}</span>
              <div style={{minWidth: 0}}>
                <div style={{fontSize: 40, fontWeight: 900, color: C.ink, whiteSpace: 'nowrap'}}>{it.name}</div>
                {it.tag && <div style={{fontSize: 24, fontWeight: 700, color: C.muted, marginTop: 4}}>{it.tag}</div>}
              </div>
            </HPanel>
          );
        })}
      </div>
      {p.footer && (
        <div style={{...enter(frame, fps, 8 + items.length * 5), marginTop: 30, fontSize: 34, fontWeight: 800, color: C.inkSoft, display: 'flex', alignItems: 'center', gap: 12}}>
          <span style={{width: 14, height: 14, background: C.red, display: 'inline-block'}} />
          {p.footer}
        </div>
      )}
    </div>
  );
};

/** HFlow：流量向头部集中 */
const HFlow: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const paper = T.kind === 'paper';
  const left: any[] = p.left || [];
  const right = p.right || {};
  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
  const nodeIn = spring({frame: Math.max(0, frame - 18), fps, config: {damping: 15, mass: 0.7, stiffness: 140}});
  const W = 1660;
  const H = 430;
  const lx = 250;
  const rx = 1300;
  const cy = 215;
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '120px 130px 50px', boxSizing: 'border-box', fontFamily: FONT}}>
      <SceneHeader kicker={p.kicker} title={p.title} hl={p.hl} frame={frame} fps={fps} paper={paper} />
      <div style={{position: 'relative', width: W, height: H}}>
        <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
          {left.map((_, i) => {
            const y = left.length === 1 ? cy : 30 + (i * (H - 100)) / Math.max(1, left.length - 1);
            const d = `M ${lx + 210} ${y} C ${lx + 480} ${y}, ${rx - 320} ${cy}, ${rx - 150} ${cy}`;
            return <path key={i} d={d} fill="none" stroke={paper ? 'rgba(22,18,13,.32)' : C.line} strokeWidth={3} strokeDasharray="10 12" strokeDashoffset={-frame * 2.2} opacity={clamp01((frame - 6 - i * 4) / 12)} />;
          })}
        </svg>
        {left.map((it, i) => {
          const y = left.length === 1 ? cy : 30 + (i * (H - 100)) / Math.max(1, left.length - 1);
          const e = enter(frame, fps, 4 + i * 4);
          const floatY = Math.sin((frame + i * 14) / 26) * 4;
          return (
            <div key={i} style={{...e, transform: `translateY(${(1 - e.s) * 42 + floatY}px)`, position: 'absolute', left: 30, top: y - 34, width: 400, height: 68, display: 'flex', alignItems: 'center', gap: 14, background: C.panel, border: `1.5px solid ${C.line}`, borderRadius: 12, padding: '0 22px', boxSizing: 'border-box', boxShadow: '0 10px 26px rgba(110,88,52,.10)'}}>
              <span style={{width: 32, height: 32, borderRadius: 9, background: 'rgba(22,18,13,.10)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 900, color: C.inkSoft, flex: 'none'}}>{i + 1}</span>
              <span style={{fontSize: 32, fontWeight: 800, color: C.ink, whiteSpace: 'nowrap'}}>{it.name}</span>
            </div>
          );
        })}
        <div style={{position: 'absolute', left: rx - 150, top: cy - 160, width: 320, height: 320, opacity: nodeIn, transform: `translateY(${Math.sin(frame / 32) * 6}px) scale(${0.85 + 0.15 * nodeIn})`}}>
          {[0, 1].map((k) => {
            const ph = ((frame + k * 24) % 48) / 48;
            return <div key={k} style={{position: 'absolute', inset: 0, borderRadius: '50%', border: `3px solid ${C.orange}`, opacity: (1 - ph) * 0.55, transform: `scale(${1 + ph * 0.4})`}} />;
          })}
          <div style={{position: 'absolute', inset: 0, borderRadius: '50%', background: paper ? `radial-gradient(circle at 35% 30%, ${C.panel}, #F5E7CC 70%)` : C.panel, border: `3px solid ${C.orange}`, boxShadow: '0 24px 60px rgba(140,96,40,.26)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10}}>
            <span style={{fontSize: 52, fontWeight: 900, color: C.ink, whiteSpace: 'nowrap'}}>{right.name || '头部'}</span>
            {right.tag && <span style={{fontSize: 24, fontWeight: 800, color: C.red, letterSpacing: '.06em'}}>{right.tag}</span>}
          </div>
        </div>
      </div>
      {p.note && (
        <div style={{...enter(frame, fps, 28), marginTop: 26, display: 'inline-flex', alignItems: 'center', gap: 14, alignSelf: 'flex-start', background: C.ink, color: '#FBF6E7', fontSize: 38, fontWeight: 900, padding: '18px 38px', borderRadius: 10}}>
          <span style={{width: 14, height: 14, background: C.orange, display: 'inline-block'}} />
          {p.note}
        </div>
      )}
    </div>
  );
};

/** HRecap：两条要点回顾 */
const HRecap: React.FC<any> = ({p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const paper = T.kind === 'paper';
  const items: any[] = p.items || [];
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '120px 140px 50px', boxSizing: 'border-box', fontFamily: FONT}}>
      <SceneHeader kicker={p.kicker} title={p.title} hl={p.hl} frame={frame} fps={fps} paper={paper} />
      <div style={{display: 'flex', flexDirection: 'column'}}>
        {items.map((it, i) => {
          const e = enter(frame, fps, 6 + i * 10);
          const s = spring({frame: Math.max(0, frame - 6 - i * 12), fps, config: {damping: 12, mass: 0.6, stiffness: 170}});
          const numIn = spring({frame: Math.max(0, frame - 8 - i * 12), fps, config: {damping: 10, mass: 0.5, stiffness: 210}});
          return (
            <div key={i} style={{...e, opacity: s, transform: `translateX(${(1 - s) * -80}px)`, display: 'flex', alignItems: 'center', gap: 36, padding: '34px 10px', borderTop: `2px solid ${C.line}`}}>
              <span style={{fontFamily: MONO, fontSize: 82, fontWeight: 900, color: C.orange, lineHeight: 1, width: 130, flex: 'none', display: 'inline-block', transform: `scale(${0.6 + 0.4 * numIn}) rotate(${(1 - numIn) * -10}deg)`, transformOrigin: 'left center'}}>{it.no || String(i + 1).padStart(2, '0')}</span>
              <div style={{minWidth: 0}}>
                <div style={{fontSize: 60, fontWeight: 900, color: C.ink, lineHeight: 1.2, whiteSpace: 'nowrap'}}>
                  <HlText text={String(it.title || '')} hl={it.hl} />
                </div>
                {it.desc && <div style={{fontSize: 30, fontWeight: 700, color: C.inkSoft, marginTop: 10, lineHeight: 1.5}}>{it.desc}</div>}
              </div>
            </div>
          );
        })}
        <div style={{borderTop: `2px solid ${C.line}`}} />
      </div>
      {p.footer && (
        <div style={{...enter(frame, fps, 6 + items.length * 10), marginTop: 30, alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 14, background: C.ink, color: '#FBF6E7', fontSize: 36, fontWeight: 900, padding: '16px 36px', borderRadius: 10}}>
          <span style={{width: 14, height: 14, background: C.orange, display: 'inline-block'}} />
          {p.footer}
        </div>
      )}
    </div>
  );
};

export const H_SCENE_REGISTRY: Record<string, React.FC<any>> = {
  HTitle,
  HPoints,
  HCode,
  HChart,
  HQuote,
  HCta,
  HSaveCard,
  HChapter,
  HCards,
  HGoods,
  HBars,
  HErosion,
  HGrid,
  HFlow,
  HRecap,
};

export const H_COMPONENTS = {HBackground, HTopBar, HCaptions};
