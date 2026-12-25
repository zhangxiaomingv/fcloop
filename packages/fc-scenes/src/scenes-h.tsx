import React from 'react';
import {AbsoluteFill, Easing, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {THEME as T} from './themes/active';
const {C, FONT, TITLE_FONT, MONO, SERIF} = T;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/* ============================ 横屏 16:9 基础层（1920×1080） ============================ */
export const HBackground: React.FC<{f?: number}> = ({f}) => {
  const cf = useCurrentFrame();
  const ff = f ?? cf;
  const pulse = 0.5 + 0.5 * Math.sin((ff / 30) * 1.2);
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

export const HTopBar: React.FC<{meta: any}> = ({meta}) => {
  const brand = meta.brand || {};
  const brandName = brand.name === undefined ? 'FC引擎' : brand.name;
  const d = meta.disclosure || {};
  const labels = [d.marketing && '含营销信息', d.ai && 'AI 生成'].filter(Boolean) as string[];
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
  const lf = (t - c.start) * fps;
  const s = spring({frame: lf, fps, config: {damping: 16, mass: 0.5, stiffness: 280}});
  const sc = 1.07 - 0.07 * s;
  const op = interpolate(lf, [0, 2], [0, 1], clamp);
  const chars = c.chars && c.chars.length ? c.chars : [...c.text].map((ch: string) => ({c: ch}));
  const totalW = chars.reduce((a: number, ch: any) => a + visUnits(ch.c), 0);
  const fontSize = Math.min(42, Math.floor((42 * 34) / Math.max(1, totalW)));
  let prevSpoken = false;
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
  if (!hl || !text.includes(hl)) return <span style={style}>{text}</span>;
  const [a, ...rest] = text.split(hl);
  return (
    <span style={style}>
      {a}
      <span
        style={{
          color: C.yellow,
          backgroundImage: `linear-gradient(transparent 80%, ${C.red} 80%, ${C.red} 94%, transparent 94%)`,
          backgroundRepeat: 'no-repeat',
        }}
      >
        {hl}
      </span>
      {rest.join(hl)}
    </span>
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
  const lines: any[] = p.lines?.length ? p.lines : [{text: p.title || ''}];
  const weight = Math.max(...lines.map((l) => [...String(l.text || '')].reduce((a, ch) => a + visUnits(ch), 0)), 1);
  const size = Math.min(p.size || 150, Math.floor(1380 / weight));
  return (
    <div style={{position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 96px', boxSizing: 'border-box', fontFamily: FONT}}>
      <div style={{position: 'absolute', right: 40, top: 96, fontFamily: SERIF, fontSize: 300, fontWeight: 900, color: C.yellow, opacity: 0.09, lineHeight: 1}}>{p.index || '01'}</div>
      <div style={{position: 'absolute', left: 34, top: 130, width: 6, height: 190, background: C.red, borderRadius: 3}} />
      {(p.tag || p.kicker) && (
        <div style={{...enter(frame, fps, 0), display: 'flex', alignItems: 'center', gap: 12, marginBottom: 34}}>
          <span style={{width: 12, height: 12, background: C.red, display: 'inline-block'}} />
          <span style={{fontSize: 26, fontWeight: 800, color: C.yellow, letterSpacing: '.22em'}}>{p.tag || p.kicker}</span>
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

export const H_SCENE_REGISTRY: Record<string, React.FC<any>> = {
  HTitle,
  HPoints,
  HCode,
  HChart,
  HQuote,
  HCta,
};

export const H_COMPONENTS = {HBackground, HTopBar, HCaptions};
