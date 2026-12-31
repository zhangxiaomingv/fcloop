// Pipeline v3 原生组件库：纯数据驱动（props 由 director 规划、spec 按 registry.json 校验）
// 每个组件签名 {p: 解析后的 props, t: 相对 beat 开始的秒数, dur: beat 时长, box: {w,h} 布局区像素, beat, data}
import React from 'react';
import {Img, Sequence, Video, staticFile, useVideoConfig} from 'remotion';
import {C, FONT, TITLE, SERIF, MONO, GRAD, gradText} from './DocReel';
import {cameraState, cameraTransform, secToFrames, type CamState} from './camera';

export type V3CompProps = {p: any; t: number; dur: number; box: {w: number; h: number}; beat?: any; data?: any};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number, a: number, b: number) => {
  if (b <= a) return t >= b ? 1 : 0;
  const p = clamp01((t - a) / (b - a));
  return 1 - Math.pow(1 - p, 3);
};
const popE = (t: number, a: number, d = 0.34) => {
  const p = clamp01((t - a) / d);
  // out-back 近似
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
};
/** 按布局区尺寸缩放字号（竖屏全幅=1） */
const sc = (box: {w: number; h: number}) => Math.max(0.46, Math.min(box.w / 972, (box.h / 1240) * 1.35));
const asset = (s: any): string => {
  const v = String(s ?? '');
  return /^(https?:|data:|\/)/.test(v) ? v : staticFile(v);
};
const TONES = (): Record<string, string> => ({cyan: C.cyan, blue: C.blue, pink: C.pink, green: C.green, yellow: C.yellow, red: C.red});
const tone = (v: any) => TONES()[v] || C.cyan;

/** 把 text 中出现的 hl 片段染色/渐变 */
const mark = (text: any, hl: any, style: React.CSSProperties = {color: C.yellow, fontWeight: 900}): React.ReactNode => {
  const s = String(text ?? '');
  const h = hl ? String(hl) : '';
  if (!h || !s.includes(h)) return s;
  const parts = s.split(h);
  return parts.map((pt, i) => (
    <React.Fragment key={i}>
      {pt}
      {i < parts.length - 1 ? <span style={style}>{h}</span> : null}
    </React.Fragment>
  ));
};

/* ============================ text.* ============================ */
const Headline: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const len = String(p.text || '').length;
  const base = p.size === 'lg' ? 132 : p.size === 'md' ? 96 : p.size === 'sm' ? 72 : len <= 10 ? 128 : len <= 16 ? 102 : len <= 26 ? 82 : 66;
  const fs = base * s;
  const ap = ease(t, 0, 0.42);
  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: p.align === 'center' ? 'center' : 'flex-start', textAlign: p.align === 'center' ? 'center' : 'left', gap: 26 * s, opacity: ap, transform: `translateY(${(1 - ap) * 26 * s}px)`}}>
      {p.eyebrow ? (
        <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 28 * s, letterSpacing: 5 * s, color: C.cyan, padding: `${10 * s}px ${24 * s}px`, border: `1.5px solid ${C.accentBorder}`, borderRadius: 999, background: C.accentSoft}}>
          {p.eyebrow}
        </div>
      ) : null}
      <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: fs, lineHeight: 1.12, color: C.ink, letterSpacing: 1}}>
        {mark(p.text, p.highlight, {...gradText, fontWeight: 900})}
      </div>
      {p.sub ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 38 * s, lineHeight: 1.5, color: C.inkSoft, maxWidth: '94%'}}>{p.sub}</div> : null}
    </div>
  );
};

const Quote: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const len = String(p.text || '').length;
  const fs = (len <= 18 ? 92 : len <= 34 ? 76 : len <= 56 ? 62 : 52) * s;
  const ap = ease(t, 0, 0.5);
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 24 * s, opacity: ap}}>
      <div style={{fontFamily: SERIF, fontWeight: 900, fontSize: 150 * s, lineHeight: 0.7, color: C.cyan, opacity: 0.85}}>“</div>
      <div style={{fontFamily: SERIF, fontWeight: 700, fontSize: fs, lineHeight: 1.42, color: C.ink, letterSpacing: 1}}>
        {mark(p.text, p.hl, {color: C.yellow, fontWeight: 900})}
      </div>
      {p.cite || p.source ? (
        <div style={{display: 'flex', alignItems: 'center', gap: 16 * s, fontFamily: FONT, fontSize: 32 * s, fontWeight: 700, color: C.muted, marginTop: 10 * s}}>
          <span style={{width: 46 * s, height: 3, background: GRAD, borderRadius: 2}} />
          {p.cite ? <span style={{color: C.inkSoft}}>{p.cite}</span> : null}
          {p.source ? <span style={{color: C.dim}}>{p.source}</span> : null}
        </div>
      ) : null}
    </div>
  );
};

const Keyword: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const len = String(p.word || '').length;
  const fs = (len <= 4 ? 220 : len <= 7 ? 160 : len <= 11 ? 124 : 96) * s;
  const pp = popE(t, 0.02, 0.42);
  const accent = p.color ? (TONES()[p.color] || p.color) : null;
  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 34 * s}}>
      <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: fs, lineHeight: 1.05, transform: `scale(${pp})`, ...(accent ? {color: accent} : {...gradText, fontWeight: 900})}}>
        {p.word}
      </div>
      <div style={{width: 120 * s, height: 6 * s, borderRadius: 4, background: GRAD, transform: `scaleX(${ease(t, 0.2, 0.7)})`}} />
      {p.sub ? <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 40 * s, lineHeight: 1.45, color: C.inkSoft, maxWidth: 880 * s, opacity: ease(t, 0.25, 0.7)}}>{p.sub}</div> : null}
    </div>
  );
};

/* ============================ card.points ============================ */
const Points: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const items: any[] = p.items || [];
  const st = Math.min(0.5, Math.max(0.12, (Math.min(2.6, Math.max(0.8, t)) / Math.max(1, items.length + 1))));
  const startAt = (i: number) => 0.22 + i * st;
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 24 * s}}>
      {p.title ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 58 * s, color: C.ink, marginBottom: 8 * s}}>{p.title}</div> : null}
      {p.intro ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 34 * s, color: C.muted, marginBottom: 6 * s}}>{p.intro}</div> : null}
      {items.map((it, i) => {
        const a = ease(t, startAt(i), startAt(i) + 0.38);
        const tc = tone(it.tone);
        return (
          <div
            key={i}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 26 * s,
              padding: `${30 * s}px ${32 * s}px`,
              borderRadius: 28 * s,
              background: C.panel,
              border: `1.5px solid ${C.line}`,
              borderLeft: `${7 * s}px solid ${tc}`,
              opacity: a,
              transform: `translateX(${(1 - a) * 40 * s}px)`,
            }}
          >
            {p.numbered !== false ? (
              <div style={{flex: 'none', width: 66 * s, height: 66 * s, borderRadius: 99, background: tc, color: C.onAccent, fontFamily: TITLE, fontWeight: 900, fontSize: 40 * s, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                {i + 1}
              </div>
            ) : null}
            <div style={{flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 * s}}>
              <div style={{fontFamily: FONT, fontWeight: 900, fontSize: 42 * s, lineHeight: 1.3, color: C.ink}}>
                {it.title ? <span style={{color: tc}}>{it.title}{'  '}</span> : null}
                {it.kw ? <span style={{color: C.yellow}}>{it.kw}</span> : null}
                {!it.title && !it.kw ? null : null}
                <span style={{fontWeight: it.title ? 600 : 800, color: it.title ? C.inkSoft : C.ink, fontSize: it.title ? 36 * s : 42 * s}}>{it.text}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ============================ card.stat ============================ */
const fmtNum = (v: number, target: string) => {
  const dec = (target.split('.')[1] || '').length;
  const n = dec > 0 ? v.toFixed(dec) : Math.round(v).toLocaleString('en-US');
  return n;
};
const Stat: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const raw = p.value;
  const target = typeof raw === 'string' ? raw : String(raw);
  const asNum = typeof raw === 'number' ? raw : /^-?[\d,]+(\.\d+)?$/.test(target) ? Number(target.replace(/,/g, '')) : null;
  const ap = ease(t, 0, 0.4);
  const cp = ease(t, 0.12, 0.95);
  const shown = asNum !== null ? fmtNum(asNum * cp, target) : target;
  const bars: any[] = p.bars || [];
  const maxV = Math.max(1, ...bars.map((b) => Math.abs(Number(b.value) || 0)));
  const valueLen = String(shown).length + String(p.unit || '').length;
  const fs = (valueLen <= 4 ? 230 : valueLen <= 7 ? 170 : valueLen <= 10 ? 128 : 98) * s;
  const appear = ease(t, 0.42, 0.8);
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 18 * s, opacity: ap}}>
      {p.label ? <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 38 * s, color: C.inkSoft, letterSpacing: 2}}>{p.label}</div> : null}
      <div style={{display: 'flex', alignItems: 'baseline', gap: 10 * s, flexWrap: 'wrap'}}>
        {p.prefix ? <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: fs * 0.56, color: C.cyan}}>{p.prefix}</span> : null}
        <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: fs, lineHeight: 1, ...gradText, fontWeight: 900}}>{shown}</span>
        {p.unit ? <span style={{fontFamily: FONT, fontWeight: 900, fontSize: fs * 0.42, color: C.ink}}>{p.unit}</span> : null}
      </div>
      {p.delta ? (
        <div style={{display: 'inline-flex', alignSelf: 'flex-start', alignItems: 'center', gap: 10, padding: `${8 * s}px ${22 * s}px`, borderRadius: 999, background: C.statDeltaBg, border: `1.5px solid ${C.statDeltaBorder}`, fontFamily: FONT, fontWeight: 800, fontSize: 32 * s, color: C.green}}>
          <svg width={26 * s} height={26 * s} viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke={C.green} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {p.delta}
        </div>
      ) : null}
      {bars.length ? (
        <div style={{display: 'flex', flexDirection: 'column', gap: 20 * s, marginTop: 14 * s, opacity: appear}}>
          {bars.map((b, i) => {
            const bp = ease(t, 0.5 + i * 0.14, 0.5 + i * 0.14 + 0.5);
            const w = (Math.abs(Number(b.value) || 0) / maxV) * 100 * bp;
            return (
              <div key={i} style={{display: 'flex', alignItems: 'center', gap: 20 * s}}>
                <div style={{width: 220 * s, fontFamily: FONT, fontWeight: 700, fontSize: 32 * s, color: C.inkSoft, flex: 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{b.label}</div>
                <div style={{flex: 1, height: 30 * s, borderRadius: 99, background: C.panel2, overflow: 'hidden'}}>
                  <div style={{width: `${w}%`, height: '100%', borderRadius: 99, background: b.grow ? GRAD : C.blue}} />
                </div>
                <div style={{width: 100 * s, textAlign: 'right', fontFamily: FONT, fontWeight: 800, fontSize: 28 * s, color: C.ink, flex: 'none'}}>{b.value}</div>
              </div>
            );
          })}
        </div>
      ) : null}
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 32 * s, color: C.muted, lineHeight: 1.5, marginTop: 8 * s, opacity: appear}}>{p.note}</div> : null}
    </div>
  );
};

/* ============================ card.compare ============================ */
const Compare: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const col = (side: any, isRight: boolean, delay: number) => {
    const a = ease(t, delay, delay + 0.45);
    const tc = isRight ? C.green : C.red;
    return (
      <div style={{flex: 1, minWidth: 0, padding: `${30 * s}px ${28 * s}px`, borderRadius: 28 * s, background: C.panel, border: `1.5px solid ${tc}55`, borderTop: `${7 * s}px solid ${tc}`, opacity: a, transform: `translateY(${(1 - a) * 34 * s}px)`}}>
        <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 46 * s, color: tc, marginBottom: 20 * s}}>{side.label}</div>
        <div style={{display: 'flex', flexDirection: 'column', gap: 16 * s}}>
          {(side.items || []).map((it: string, i: number) => (
            <div key={i} style={{display: 'flex', gap: 14 * s, fontFamily: FONT, fontWeight: 700, fontSize: 34 * s, lineHeight: 1.4, color: C.ink}}>
              <span style={{color: tc, fontWeight: 900, flex: 'none'}}>{isRight ? '✓' : '✕'}</span>
              <span>{it}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };
  const vp = ease(t, 0.7, 1.05);
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 24 * s}}>
      {p.title ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 54 * s, color: C.ink}}>{p.title}</div> : null}
      <div style={{display: 'flex', gap: 22 * s, alignItems: 'stretch'}}>
        {col(p.left, false, 0.12)}
        {col(p.right, true, 0.32)}
      </div>
      {p.verdict ? (
        <div style={{alignSelf: 'center', marginTop: 10 * s, padding: `${16 * s}px ${36 * s}px`, borderRadius: 999, background: C.accentSoft, border: `1.5px solid ${C.accentBorder}`, fontFamily: FONT, fontWeight: 900, fontSize: 36 * s, color: C.accentText, opacity: vp, transform: `scale(${0.92 + 0.08 * vp})`}}>
          {p.verdict}
        </div>
      ) : null}
    </div>
  );
};

/* ============================ chart.bar ============================ */
const ChartBar: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const series: any[] = p.series || [];
  const maxV = p.max && p.max > 0 ? p.max : Math.max(1, ...series.map((x) => Number(x.value) || 0));
  const fmt = (v: number) => (Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(1)}万` : String(v));
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 26 * s}}>
      {p.title ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 54 * s, color: C.ink}}>{p.title}{p.unit ? <span style={{fontFamily: FONT, fontSize: 30 * s, color: C.muted, fontWeight: 700, marginLeft: 14 * s}}>单位：{p.unit}</span> : null}</div> : null}
      <div style={{display: 'flex', flexDirection: 'column', gap: 26 * s}}>
        {series.map((it, i) => {
          const a = ease(t, 0.16 + i * 0.1, 0.86 + i * 0.1);
          const w = ((Number(it.value) || 0) / maxV) * 100 * a;
          return (
            <div key={i} style={{display: 'flex', alignItems: 'center', gap: 22 * s, opacity: ease(t, 0.05 + i * 0.08, 0.35 + i * 0.08)}}>
              <div style={{width: 210 * s, flex: 'none', fontFamily: FONT, fontWeight: 800, fontSize: 34 * s, color: it.hl ? C.ink : C.inkSoft, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{it.label}</div>
              <div style={{flex: 1, height: 64 * s, borderRadius: 16 * s, background: C.panel2, overflow: 'hidden', position: 'relative'}}>
                <div style={{width: `${w}%`, height: '100%', borderRadius: 16 * s, background: it.hl ? GRAD : C.chartBarBg}} />
              </div>
              <div style={{width: 170 * s, flex: 'none', textAlign: 'right', fontFamily: TITLE, fontWeight: 900, fontSize: 46 * s, color: it.hl ? C.cyan : C.ink}}>{fmt(Number(it.value) || 0)}{p.unit ? <span style={{fontSize: 26 * s, color: C.muted, marginLeft: 4}}>{p.unit}</span> : null}</div>
            </div>
          );
        })}
      </div>
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 30 * s, color: C.muted, opacity: ease(t, 0.8, 1.2)}}>{p.note}</div> : null}
    </div>
  );
};

/* ============================ chart.line ============================ */
const ChartLine: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const labels: string[] = (p.labels || []).slice(0, 8).map(String);
  const series: any[] = (p.series || []).filter((x: any) => x && Array.isArray(x.values)).slice(0, 2);
  const allVals = series.flatMap((x) => x.values.map(Number)).filter((v: number) => Number.isFinite(v));
  const rawMax = p.max && p.max > 0 ? Number(p.max) : Math.max(1, ...allVals);
  const rawMin = Math.min(0, ...allVals);
  const span = Math.max(1e-6, rawMax - rawMin);
  const W = 920;
  const H = 470;
  const PL = 40;
  const PR = 40;
  const PT = 46;
  const PB = 66;
  const iw = W - PL - PR;
  const ih = H - PT - PB;
  const n = Math.max(2, labels.length);
  const xAt = (i: number) => PL + (iw * i) / (n - 1);
  const yAt = (v: number) => PT + ih - ((v - rawMin) / span) * ih;
  const pDraw = ease(t, 0.25, 1.35);
  const fmt = (v: number) => (Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(1)}万` : String(Math.round(v * 100) / 100));
  const palette = [C.cyan, C.pink];
  const DASH = 2600;
  const single = series.length === 1;
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 20 * s}}>
      {p.title ? (
        <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 54 * s, color: C.ink}}>
          {p.title}
          {p.unit ? <span style={{fontFamily: FONT, fontWeight: 700, fontSize: 30 * s, color: C.muted, marginLeft: 14 * s}}>（{p.unit}）</span> : null}
        </div>
      ) : null}
      <svg viewBox={`0 0 ${W} ${H}`} style={{width: '100%', height: 'auto', overflow: 'visible'}}>
        <defs>
          {series.map((se, i) => (
            <linearGradient key={i} id={`${uid}g${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={se.tone ? tone(se.tone) : palette[i % 2]} stopOpacity={0.34} />
              <stop offset="100%" stopColor={se.tone ? tone(se.tone) : palette[i % 2]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((g) => (
          <line key={g} x1={PL} x2={W - PR} y1={PT + ih * g} y2={PT + ih * g} stroke={C.line} strokeWidth={2} strokeDasharray={g === 1 ? undefined : '6 10'} />
        ))}
        {series.map((se, i) => {
          const color = se.tone ? tone(se.tone) : palette[i % 2];
          const vals = labels.map((_, k) => Number(se.values[k] ?? se.values[se.values.length - 1]) || 0);
          const pts = vals.map((v, k) => [xAt(k), yAt(v)] as [number, number]);
          const d = pts.map((pt, k) => `${k ? 'L' : 'M'}${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`).join(' ');
          const areaD = `${d} L${pts[pts.length - 1][0].toFixed(1)} ${PT + ih} L${pts[0][0].toFixed(1)} ${PT + ih} Z`;
          return (
            <g key={i}>
              {p.area !== false && i === 0 ? <path d={areaD} fill={`url(#${uid}g${i})`} opacity={pDraw} /> : null}
              <path d={d} fill="none" stroke={color} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={DASH} strokeDashoffset={DASH * (1 - pDraw)} />
              {pts.map((pt, k) => {
                const a = ease(t, 0.85 + k * 0.07, 1.2 + k * 0.07);
                return (
                  <g key={k} opacity={a}>
                    <circle cx={pt[0]} cy={pt[1]} r={11} fill={C.bg} stroke={color} strokeWidth={6} />
                    {single ? (
                      <text x={pt[0]} y={pt[1] - 22} textAnchor="middle" fontFamily={FONT} fontWeight={800} fontSize={30} fill={C.inkSoft}>
                        {fmt(vals[k])}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </g>
          );
        })}
        {labels.map((lb, k) => (
          <text key={k} x={xAt(k)} y={H - 16} textAnchor="middle" fontFamily={FONT} fontWeight={700} fontSize={28} fill={C.muted}>
            {lb}
          </text>
        ))}
      </svg>
      {series.some((se) => se.name) ? (
        <div style={{display: 'flex', gap: 30 * s, justifyContent: 'center', flexWrap: 'wrap'}}>
          {series.map((se, i) => (
            <div key={i} style={{display: 'flex', alignItems: 'center', gap: 12 * s, fontFamily: FONT, fontWeight: 700, fontSize: 30 * s, color: C.inkSoft}}>
              <span style={{width: 34 * s, height: 10 * s, borderRadius: 99, background: se.tone ? tone(se.tone) : palette[i % 2]}} />
              {se.name || `系列${i + 1}`}
            </div>
          ))}
        </div>
      ) : null}
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 30 * s, color: C.muted, opacity: ease(t, 0.8, 1.2)}}>{p.note}</div> : null}
    </div>
  );
};

/* ============================ chart.pie ============================ */
const ChartPie: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const palette = [C.cyan, C.blue, C.pink, C.green, C.yellow, C.red];
  const slices = (p.slices || [])
    .slice(0, 6)
    .map((x: any) => ({...x, v: Math.max(0, Number(x.value) || 0)}))
    .filter((x: any) => x.v > 0);
  const total = slices.reduce((a: number, b: any) => a + b.v, 0) || 1;
  const R = 215;
  const r0 = p.donut !== false ? 118 : 0;
  const cx = 250;
  const cy = 250;
  const pt = (a: number, rad: number): [number, number] => [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
  const arc = (a0: number, a1: number) => {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = pt(a0, R);
    const [x1, y1] = pt(a1, R);
    if (r0 > 0) {
      const [x2, y2] = pt(a1, r0);
      const [x3, y3] = pt(a0, r0);
      return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} A${r0} ${r0} 0 ${large} 0 ${x3.toFixed(1)} ${y3.toFixed(1)} Z`;
    }
    return `M${cx} ${cy} L${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
  };
  const grow = ease(t, 0.2, 1.35);
  const sweepEnd = -Math.PI / 2 + grow * Math.PI * 2;
  let acc = 0;
  const segs = slices.map((sl: any, i: number) => {
    const frac = sl.v / total;
    const a0 = -Math.PI / 2 + acc * Math.PI * 2;
    acc += frac;
    const a1 = -Math.PI / 2 + acc * Math.PI * 2;
    const end = Math.min(a1, sweepEnd);
    const color = sl.tone ? tone(sl.tone) : palette[i % palette.length];
    return {sl, i, frac, color, d: end > a0 + 0.002 ? arc(a0, end) : null};
  });
  const fmt = (v: number) => (Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(1)}万` : String(Math.round(v * 100) / 100));
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 20 * s}}>
      {p.title ? (
        <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 54 * s, color: C.ink}}>
          {p.title}
          {p.unit ? <span style={{fontFamily: FONT, fontWeight: 700, fontSize: 30 * s, color: C.muted, marginLeft: 14 * s}}>（{p.unit}）</span> : null}
        </div>
      ) : null}
      <div style={{display: 'flex', alignItems: 'center', gap: 30 * s}}>
        <svg viewBox="0 0 500 500" style={{width: '46%', height: 'auto', flex: 'none', overflow: 'visible'}}>
          {segs.map((sg) => (sg.d ? <path key={sg.i} d={sg.d} fill={sg.color} stroke={C.bg} strokeWidth={4} /> : null))}
          {r0 > 0 ? (
            <text x={cx} y={cy + 16} textAnchor="middle" fontFamily={TITLE} fontWeight={900} fontSize={58} fill={C.ink}>
              {grow > 0.55 ? fmt(total) : ''}
            </text>
          ) : null}
        </svg>
        <div style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 22 * s}}>
          {segs.map((sg) => {
            const a = ease(t, 0.5 + sg.i * 0.12, 0.85 + sg.i * 0.12);
            return (
              <div key={sg.i} style={{display: 'flex', alignItems: 'center', gap: 16 * s, opacity: a, transform: `translateX(${(1 - a) * 26}px)`}}>
                <span style={{width: 22 * s, height: 22 * s, borderRadius: 6 * s, background: sg.color, flex: 'none'}} />
                <span style={{flex: 1, fontFamily: FONT, fontWeight: 800, fontSize: 34 * s, color: sg.sl.hl ? C.ink : C.inkSoft, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{sg.sl.label}</span>
                <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: 40 * s, color: sg.sl.hl ? C.cyan : C.ink}}>
                  {p.showValue ? `${fmt(sg.sl.v)}${p.unit || ''}` : `${Math.round(sg.frac * 100)}%`}
                </span>
                {p.showValue ? <span style={{fontFamily: FONT, fontWeight: 800, fontSize: 28 * s, color: C.muted, width: 90 * s, textAlign: 'right'}}>{Math.round(sg.frac * 100)}%</span> : null}
              </div>
            );
          })}
        </div>
      </div>
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 30 * s, color: C.muted, opacity: ease(t, 0.9, 1.3)}}>{p.note}</div> : null}
    </div>
  );
};

/* ============================ code.block / code.terminal ============================ */
const WindowBar: React.FC<{s: number; title?: string; chip?: string}> = ({s, title, chip}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 12 * s, padding: `${18 * s}px ${24 * s}px`, background: C.panel2, borderBottom: `1.5px solid ${C.line}`}}>
    {[C.red, C.yellow, C.green].map((c) => (
      <span key={c} style={{width: 16 * s, height: 16 * s, borderRadius: 99, background: c, opacity: 0.9}} />
    ))}
    <span style={{flex: 1, textAlign: 'center', fontFamily: MONO, fontWeight: 700, fontSize: 26 * s, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{title || ''}</span>
    {chip ? <span style={{fontFamily: MONO, fontWeight: 800, fontSize: 22 * s, color: C.cyan, border: `1.5px solid ${C.cyan}66`, borderRadius: 8, padding: `${4 * s}px ${12 * s}px`}}>{chip}</span> : null}
  </div>
);
const CodeBlock: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const lines: string[] = String(p.code || '').replace(/\t/g, '  ').split('\n').slice(0, 24);
  const hl = new Set<number>((p.hl || []).map((n: number) => n - 1));
  const fs = Math.min(34, Math.max(20, 580 / Math.max(1, lines.length))) * s;
  const a = ease(t, 0, 0.35);
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 22 * s, opacity: a, transform: `translateY(${(1 - a) * 24 * s}px)`}}>
      <div style={{borderRadius: 26 * s, overflow: 'hidden', background: C.codeBg, border: `1.5px solid ${C.line}`, boxShadow: C.shadowCard}}>
        <WindowBar s={s} title={p.filename || 'code'} chip={p.lang || 'js'} />
        <div style={{padding: `${22 * s}px 0`, fontFamily: MONO, fontWeight: 600, fontSize: fs, lineHeight: 1.55, color: C.codeText}}>
          {lines.map((ln, i) => (
            <div key={i} style={{display: 'flex', gap: 18 * s, padding: `0 ${24 * s}px`, background: hl.has(i) ? C.codeHlBg : 'transparent', borderLeft: `${5 * s}px solid ${hl.has(i) ? C.cyan : 'transparent'}`}}>
              <span style={{width: 34 * s, textAlign: 'right', color: C.dim, flex: 'none', userSelect: 'none'}}>{i + 1}</span>
              <span style={{whiteSpace: 'pre', overflow: 'hidden', textOverflow: 'ellipsis'}}>{ln || ' '}</span>
            </div>
          ))}
        </div>
      </div>
      {p.caption ? <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 34 * s, color: C.inkSoft, textAlign: 'center'}}>{p.caption}</div> : null}
    </div>
  );
};

const Terminal: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const cmd = String(p.cmd || '');
  const typed = cmd.slice(0, Math.floor(ease(t, 0.12, 0.12 + Math.max(0.35, cmd.length * 0.035)) * cmd.length));
  const lines: any[] = p.lines || [];
  const cmdDone = 0.12 + Math.max(0.35, cmd.length * 0.035) + 0.1;
  const toneCol: Record<string, string> = {ok: C.green, warn: C.yellow, dim: C.muted, info: C.cyan};
  const stages: any[] = p.stages || [];
  const a = ease(t, 0, 0.3);
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 24 * s, opacity: a}}>
      {stages.length ? (
        <div style={{display: 'flex', flexWrap: 'wrap', gap: 12 * s}}>
          {stages.map((st, i) => {
            const on = ease(t, (cmdDone * 0.3) + i * 0.18, (cmdDone * 0.3) + i * 0.18 + 0.25);
            const hot = st.hot;
            return (
              <span key={i} style={{fontFamily: FONT, fontWeight: 800, fontSize: 28 * s, padding: `${10 * s}px ${20 * s}px`, borderRadius: 999, color: hot ? C.onAccent : C.inkSoft, background: hot ? `rgba(${C.accentRgb},${0.25 + 0.75 * on})` : C.panel, border: `1.5px solid ${hot ? C.cyan : C.line}`, opacity: 0.45 + 0.55 * on}}>
                {st.label}
              </span>
            );
          })}
        </div>
      ) : null}
      <div style={{borderRadius: 26 * s, overflow: 'hidden', background: C.terminalBg, border: `1.5px solid ${C.line}`, boxShadow: C.shadowCard}}>
        <WindowBar s={s} title={p.title || 'terminal'} />
        <div style={{padding: `${28 * s}px ${28 * s}px`, fontFamily: MONO, fontWeight: 600, fontSize: 34 * s, lineHeight: 1.6, color: C.terminalText, minHeight: 200 * s}}>
          <div style={{display: 'flex', gap: 14 * s}}>
            <span style={{color: C.green, fontWeight: 900}}>$</span>
            <span style={{whiteSpace: 'pre-wrap', wordBreak: 'break-all'}}>{typed}<span style={{opacity: typed.length < cmd.length ? 0.9 : 0.0}}>▌</span></span>
          </div>
          {lines.map((ln, i) => {
            const at = cmdDone + i * 0.16;
            const lp = ease(t, at, at + 0.22);
            return (
              <div key={i} style={{whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: toneCol[ln.tone] || C.inkSoft, opacity: lp, transform: `translateX(${(1 - lp) * 12 * s}px)`}}>
                {ln.text}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================ flow.steps ============================ */
const Flow: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const steps: any[] = p.steps || [];
  const horizontal = p.direction === 'horizontal' || (p.direction === 'auto' && box.w > box.h * 1.5);
  const lineCol = C.line;
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 26 * s}}>
      {p.title ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 54 * s, color: C.ink}}>{p.title}</div> : null}
      <div style={{display: 'flex', flexDirection: horizontal ? 'row' : 'column', alignItems: horizontal ? 'stretch' : 'stretch', gap: 0}}>
        {steps.map((st, i) => {
          const a = ease(t, 0.15 + i * 0.22, 0.15 + i * 0.22 + 0.4);
          const last = i === steps.length - 1;
          const node = (
            <div style={{flex: 'none', display: 'flex', flexDirection: horizontal ? 'column' : 'row', alignItems: 'center', gap: 0}}>
              <div style={{width: 64 * s, height: 64 * s, borderRadius: 99, background: i === 0 ? GRAD : C.panel2, border: `2px solid ${i === 0 ? 'transparent' : C.cyan}`, color: i === 0 ? C.onAccent : C.cyan, fontFamily: TITLE, fontWeight: 900, fontSize: 36 * s, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none'}}>
                {i + 1}
              </div>
              {!last ? (
                <div
                  style={{
                    background: `linear-gradient(${horizontal ? '90deg' : '180deg'}, ${C.cyan}, ${C.blue})`,
                    width: horizontal ? '100%' : 4 * s,
                    height: horizontal ? 4 * s : 46 * s,
                    minWidth: horizontal ? 40 * s : 4 * s,
                    minHeight: horizontal ? 4 * s : 36 * s,
                    flex: horizontal ? 1 : 'none',
                    opacity: ease(t, 0.3 + i * 0.22, 0.55 + i * 0.22),
                  }}
                />
              ) : null}
            </div>
          );
          const card = (
            <div style={{flex: horizontal ? 1 : undefined, minWidth: 0, padding: horizontal ? `${18 * s}px ${10 * s}px 0` : `${6 * s}px 0 ${i < steps.length - 1 ? 34 * s : 0}px ${26 * s}px`, opacity: a, transform: `translateY(${(1 - a) * 22 * s}px)`}}>
              <div style={{fontFamily: FONT, fontWeight: 900, fontSize: 42 * s, color: C.ink}}>{st.title}</div>
              {st.text ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 32 * s, lineHeight: 1.42, color: C.muted, marginTop: 6 * s}}>{st.text}</div> : null}
            </div>
          );
          return horizontal ? (
            <div key={i} style={{flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'stretch'}}>
              {node}
              {card}
            </div>
          ) : (
            <div key={i} style={{display: 'flex', gap: 0, alignItems: 'flex-start'}}>
              <div style={{width: 64 * s, flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
                <div style={{width: 64 * s, height: 64 * s, borderRadius: 99, background: i === 0 ? GRAD : C.panel2, border: `2px solid ${i === 0 ? 'transparent' : C.cyan}`, color: i === 0 ? C.onAccent : C.cyan, fontFamily: TITLE, fontWeight: 900, fontSize: 36 * s, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{i + 1}</div>
                {!last ? <div style={{width: 4 * s, flex: 1, minHeight: 58 * s, background: `linear-gradient(180deg, ${C.cyan}, ${C.blue})`, opacity: ease(t, 0.3 + i * 0.22, 0.55 + i * 0.22)}} /> : null}
              </div>
              <div style={{flex: 1, minWidth: 0, padding: `${2 * s}px 0 ${34 * s}px ${26 * s}px`, opacity: a, transform: `translateY(${(1 - a) * 22 * s}px)`}}>
                <div style={{fontFamily: FONT, fontWeight: 900, fontSize: 44 * s, color: C.ink}}>{st.title}</div>
                {st.text ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 33 * s, lineHeight: 1.45, color: C.muted, marginTop: 6 * s}}>{st.text}</div> : null}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{display: 'none', color: lineCol}} />
    </div>
  );
};

/* ============================ icon.svg ============================ */
const ICON_PATHS: Record<string, string> = {
  check: 'M4 12.5l5.2 5.2L20 6.8',
  spark: 'M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z',
  bulb: 'M9 18h6M10 21h4M12 3a6.5 6.5 0 00-3.8 11.8c.5.4.8 1 .8 1.7V17h6v-.5c0-.7.3-1.3.8-1.7A6.5 6.5 0 0012 3z',
  alert: 'M12 3l10 18H2L12 3zM12 10v5M12 18v.5',
  target: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 16.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM12 13.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  rocket: 'M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M14 4c3 0 6 3 6 6 0 3-3 6-8 8l-4-4c2-5 3-10 6-10zM9 11l4 4M15 9h.01',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.5 2',
  shield: 'M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6l8-3zM9 12l2 2 4-4',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3.5 3.5 0 100-7M18 21c0-2.5-.8-4.4-2.3-5.6 3.3-.2 6.3 1.6 6.3 5.6',
  code: 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16',
  ai: 'M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 15l.9 2.6L22.5 18.5l-2.6.9L19 22l-.9-2.6-2.6-.9 2.6-.9z',
  book: 'M4 4h7a2 2 0 012 2v14a2 2 0 00-2-2H4V4zM20 4h-7a2 2 0 00-2 2v14a2 2 0 012-2h7V4z',
  flag: 'M5 21V4M5 4h13l-3 4.5L18 13H5',
  tool: 'M14.5 6.5a4 4 0 01-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 015.2-5.2l-2.3 2.3 1.5 1.5 2.3-2.3a4 4 0 01-4.5-4.5z',
  heart: 'M12 20.5S3.5 15.5 3.5 9.5a4.7 4.7 0 018.5-2.6 4.7 4.7 0 018.5 2.6c0 6-8.5 11-8.5 11z',
};
const IconSvg: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const tc = tone(p.tone);
  const pp = popE(t, 0.02, 0.42);
  const path = ICON_PATHS[p.icon] || ICON_PATHS.spark;
  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 30 * s}}>
      <div style={{width: 250 * s, height: 250 * s, borderRadius: 99, display: 'flex', alignItems: 'center', justifyContent: 'center', background: `radial-gradient(circle at 50% 40%, ${tc}33, ${C.panel} 72%)`, border: `3px solid ${tc}88`, boxShadow: `0 0 90px ${tc}44`, transform: `scale(${pp})`}}>
        <svg width={136 * s} height={136 * s} viewBox="0 0 24 24" fill="none" stroke={tc} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d={path} />
        </svg>
      </div>
      {p.label ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 70 * s, color: C.ink, opacity: ease(t, 0.2, 0.55)}}>{p.label}</div> : null}
      {p.sub ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 36 * s, lineHeight: 1.45, color: C.muted, maxWidth: 860 * s, opacity: ease(t, 0.3, 0.65)}}>{p.sub}</div> : null}
    </div>
  );
};

/* ============================ media.* ============================ */
/** 图片/视频左上角场景标签（如「真实场景」「示意图」） */
const MediaTag: React.FC<{tag?: string; tone?: string; s: number}> = ({tag, tone: tn, s}) => {
  if (!tag) return null;
  const tc = tone(tn || 'pink');
  return (
    <div style={{position: 'absolute', left: 18 * s, top: 18 * s, display: 'inline-flex', alignItems: 'center', gap: 8 * s, padding: `${8 * s}px ${18 * s}px`, borderRadius: 999, background: tc, color: C.onAccent, fontFamily: FONT, fontWeight: 900, fontSize: 26 * s, lineHeight: 1.2, letterSpacing: 1, boxShadow: C.shadowCard}}>
      <span style={{width: 10 * s, height: 10 * s, borderRadius: 99, background: C.onAccent, opacity: 0.75}} />
      {tag}
    </div>
  );
};

const MediaImage: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const ap = ease(t, 0, 0.45);
  const zoom = 1.045 - 0.045 * ease(t, 0, 1.1);
  const focus = Array.isArray(p.focus) ? `${(Number(p.focus[0]) || 0.5) * 100}% ${(Number(p.focus[1]) || 0.5) * 100}%` : '50% 50%';
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 20 * s, opacity: ap}}>
      {p.frame === 'browser' ? (
        <div style={{borderRadius: 24 * s, overflow: 'hidden', border: `1.5px solid ${C.line}`, background: C.mediaBg, boxShadow: C.shadowCard}}>
          <WindowBar s={s} title={p.caption || 'image'} />
          <div style={{height: 700 * s, overflow: 'hidden', position: 'relative'}}>
            <Img src={asset(p.src)} style={{width: '100%', height: '100%', objectFit: p.fit || 'cover', objectPosition: focus, transform: `scale(${zoom})`}} />
            <MediaTag tag={p.tag} tone={p.tone} s={s} />
          </div>
        </div>
      ) : (
        <div style={{borderRadius: p.frame === 'none' ? 0 : 28 * s, overflow: 'hidden', border: p.frame === 'none' ? 'none' : `1.5px solid ${C.line}`, height: 720 * s, boxShadow: C.shadowCard, position: 'relative'}}>
          <Img src={asset(p.src)} style={{width: '100%', height: '100%', objectFit: p.fit || 'cover', objectPosition: focus, transform: `scale(${zoom})`}} />
          <MediaTag tag={p.tag} tone={p.tone} s={s} />
        </div>
      )}
      {p.caption && p.frame !== 'browser' ? <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 34 * s, color: C.inkSoft, textAlign: 'center'}}>{p.caption}</div> : null}
    </div>
  );
};

const MediaScreenshot: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const ap = ease(t, 0, 0.45);
  const f = p.focus && typeof p.focus === 'object' ? p.focus : null;
  // 运镜关键帧：camera = [{at, x, y, zoom}]（x/y/zoom 均已按真实元素坐标归一化）
  const keys = (Array.isArray(p.camera) ? p.camera : [])
    .filter((k: any) => k && typeof k === 'object')
    .map((k: any) => ({
      at: Math.max(0, Number(k.at) || 0),
      x: clamp01(Number.isFinite(Number(k.x)) ? Number(k.x) : 0.5),
      y: clamp01(Number.isFinite(Number(k.y)) ? Number(k.y) : 0.5),
      zoom: Math.max(1, Math.min(4, Number(k.zoom) || 1.04)),
    }))
    .sort((a: any, b: any) => a.at - b.at);
  let cx = 0.5;
  let cy = 0.5;
  let zoom = 1;
  if (keys.length) {
    const tt = Math.max(0, t);
    if (tt <= keys[0].at) {
      cx = keys[0].x;
      cy = keys[0].y;
      zoom = keys[0].zoom;
    } else if (tt >= keys[keys.length - 1].at) {
      const k = keys[keys.length - 1];
      cx = k.x;
      cy = k.y;
      zoom = k.zoom;
    } else {
      let i = 0;
      while (i < keys.length - 2 && tt >= keys[i + 1].at) i++;
      const a = keys[i];
      const b = keys[i + 1];
      const u = b.at > a.at ? clamp01((tt - a.at) / (b.at - a.at)) : 1;
      const e = u * u * (3 - 2 * u);
      cx = a.x + (b.x - a.x) * e;
      cy = a.y + (b.y - a.y) * e;
      zoom = a.zoom + (b.zoom - a.zoom) * e;
    }
  } else {
    zoom = f?.zoom ? 1 + (Number(f.zoom) - 1) * ease(t, 0.3, 1.1) : 1;
    if (f) {
      cx = clamp01(Number.isFinite(Number(f.x)) ? Number(f.x) : 0.5);
      cy = clamp01(Number.isFinite(Number(f.y)) ? Number(f.y) : 0.5);
    }
  }
  // translate 以画面尺寸百分比计：把焦点移动到画面中心，并夹紧到不露黑边
  const maxShift = (zoom - 1) * 50;
  const tx = Math.max(-maxShift, Math.min(maxShift, -zoom * (cx - 0.5) * 100));
  const ty = Math.max(-maxShift, Math.min(maxShift, -zoom * (cy - 0.5) * 100));
  const iz = 1 / Math.max(0.5, zoom);
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 20 * s, opacity: ap}}>
      <div style={{borderRadius: 26 * s, overflow: 'hidden', border: `1.5px solid ${C.line}`, background: C.mediaBg, boxShadow: C.shadowMedia}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 12 * s, padding: `${18 * s}px ${22 * s}px`, background: C.panel2, borderBottom: `1.5px solid ${C.line}`}}>
          {[C.red, C.yellow, C.green].map((c) => (
            <span key={c} style={{width: 16 * s, height: 16 * s, borderRadius: 99, background: c}} />
          ))}
          <div style={{flex: 1, marginLeft: 10 * s, height: 42 * s, borderRadius: 12 * s, background: C.barBg, display: 'flex', alignItems: 'center', padding: `0 ${20 * s}px`, fontFamily: MONO, fontSize: 24 * s, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
            {p.url || 'screenshot'}
          </div>
        </div>
        <div style={{height: 720 * s, overflow: 'hidden', position: 'relative'}}>
          {/* 镜头：图片与标注框同一坐标系，一起缩放/平移，标注随镜头移动不跑位 */}
          <div style={{position: 'absolute', inset: 0, transform: `translate(${tx}%, ${ty}%) scale(${zoom})`, transformOrigin: 'center center'}}>
            <Img src={asset(p.src || p.img)} style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block'}} />
            {Array.isArray(p.annotations) && p.annotations.length ? (
              <div style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
                {p.annotations.slice(0, 4).map((an: any, i: number) => {
                  const t0 = an.at != null && Number.isFinite(Number(an.at)) ? Math.max(0, Number(an.at)) : 0.55 + i * 0.22;
                  const a = ease(t, t0, t0 + 0.4);
                  const col = an.tone ? tone(an.tone) : C.cyan;
                  const x = clamp01(Number(an.x) || 0);
                  const y = clamp01(Number(an.y) || 0);
                  const w = Math.max(0.02, Math.min(1 - x, Number(an.w) || 0.1));
                  const h = Math.max(0.02, Math.min(1 - y, Number(an.h) || 0.1));
                  return (
                    <div
                      key={i}
                      style={{
                        position: 'absolute',
                        left: `${x * 100}%`,
                        top: `${y * 100}%`,
                        width: `${w * 100}%`,
                        height: `${h * 100}%`,
                        border: `${4 * s * iz}px solid ${col}`,
                        borderRadius: 12 * s * iz,
                        boxShadow: p.dim === false ? `0 0 0 ${3 * s * iz}px ${col}33` : `0 0 0 ${3 * s * iz}px ${col}33, 0 0 0 ${4000 * iz}px ${C.annotationShade}`,
                        opacity: a,
                        transform: `scale(${1.12 - 0.12 * a})`,
                      }}
                    >
                      {an.label ? (
                        <span style={{position: 'absolute', left: -4 * s * iz, top: '100%', marginTop: 8 * s * iz, background: col, color: C.annotationLabelInk, fontFamily: FONT, fontWeight: 800, fontSize: 26 * s * iz, lineHeight: 1.2, padding: `${4 * s * iz}px ${14 * s * iz}px`, borderRadius: 99, whiteSpace: 'nowrap'}}>{an.label}</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {p.caption ? <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 34 * s, color: C.inkSoft, textAlign: 'center'}}>{p.caption}</div> : null}
    </div>
  );
};

/* ============================ media.fullshot（全屏截图运镜，配合 bleed 布局铺满整幅画面） ============================ */
const MediaFullShot: React.FC<V3CompProps> = ({p, t, box}) => {
  const bw = Math.max(1, box.w);
  const bh = Math.max(1, box.h);
  // 字号随画布缩放（竖屏 1080 宽 = 1；横屏按高度折算）
  const k = Math.max(0.55, Math.min(bw / 1080, bh / 1920 * 1.2));
  const ap = ease(t, 0, 0.35);
  const f = p.focus && typeof p.focus === 'object' ? p.focus : null;
  // 运镜关键帧：camera = [{at, x, y, zoom}]（x/y 为原图归一化焦点，zoom 相对 cover 铺满基准）
  const keys = (Array.isArray(p.camera) ? p.camera : [])
    .filter((key: any) => key && typeof key === 'object')
    .map((key: any) => ({
      at: Math.max(0, Number(key.at) || 0),
      x: clamp01(Number.isFinite(Number(key.x)) ? Number(key.x) : 0.5),
      y: clamp01(Number.isFinite(Number(key.y)) ? Number(key.y) : 0.5),
      zoom: Math.max(1, Math.min(4, Number(key.zoom) || 1.04)),
    }))
    .sort((a: any, b: any) => a.at - b.at);
  let cx = 0.5;
  let cy = 0.5;
  let zoom = 1;
  if (keys.length) {
    const tt = Math.max(0, t);
    if (tt <= keys[0].at) {
      cx = keys[0].x;
      cy = keys[0].y;
      zoom = keys[0].zoom;
    } else if (tt >= keys[keys.length - 1].at) {
      const key = keys[keys.length - 1];
      cx = key.x;
      cy = key.y;
      zoom = key.zoom;
    } else {
      let i = 0;
      while (i < keys.length - 2 && tt >= keys[i + 1].at) i++;
      const a = keys[i];
      const b = keys[i + 1];
      const u = b.at > a.at ? clamp01((tt - a.at) / (b.at - a.at)) : 1;
      const e = u * u * (3 - 2 * u);
      cx = a.x + (b.x - a.x) * e;
      cy = a.y + (b.y - a.y) * e;
      zoom = a.zoom + (b.zoom - a.zoom) * e;
    }
  } else {
    zoom = f?.zoom ? 1 + (Number(f.zoom) - 1) * ease(t, 0.3, 1.1) : 1;
    if (f) {
      cx = clamp01(Number.isFinite(Number(f.x)) ? Number(f.x) : 0.5);
      cy = clamp01(Number.isFinite(Number(f.y)) ? Number(f.y) : 0.5);
    }
  }
  // cover 铺满：按原图尺寸算出放大后的实际像素尺寸，在多余部分内平移（不露边）
  const iw = Math.max(1, Number(p.iw) || 1620);
  const ih = Math.max(1, Number(p.ih) || 1200);
  const cover = Math.max(bw / iw, bh / ih);
  const rw = iw * cover * zoom;
  const rh = ih * cover * zoom;
  const slackX = Math.max(0, (rw - bw) / 2);
  const slackY = Math.max(0, (rh - bh) / 2);
  const tx = Math.max(-slackX, Math.min(slackX, -(cx - 0.5) * rw));
  const ty = Math.max(-slackY, Math.min(slackY, -(cy - 0.5) * rh));
  const accent = typeof p.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.accent) ? p.accent : '#FFE23A';
  const idx = Number(p.index) > 0 ? Math.round(Number(p.index)) : 0;
  const total = Number(p.total) > 0 ? Math.round(Number(p.total)) : 0;
  const headIn = ease(t, 0.1, 0.52);
  const barIn = ease(t, 0.24, 0.66);
  const titleSize = p.size === 'sm' ? 56 : p.size === 'lg' ? 78 : 66;
  return (
    <div style={{position: 'absolute', left: 0, top: 0, width: bw, height: bh, overflow: 'hidden', background: '#040A1E'}}>
      <Img
        src={asset(p.src || p.img)}
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: rw,
          height: rh,
          maxWidth: 'none',
          transform: `translate(-50%, -50%) translate(${tx}px, ${ty}px)`,
          opacity: ap,
          display: 'block',
        }}
      />
      {/* 顶部压暗：给序号/标题留可读底 */}
      <div style={{position: 'absolute', left: 0, top: 0, right: 0, height: bh * 0.3, background: 'linear-gradient(180deg, rgba(3,8,26,.94) 0%, rgba(3,8,26,.76) 44%, rgba(3,8,26,0) 100%)'}} />
      {/* 底部压暗：衔接字幕带 */}
      <div style={{position: 'absolute', left: 0, bottom: 0, right: 0, height: bh * 0.24, background: 'linear-gradient(0deg, rgba(3,8,26,.92) 0%, rgba(3,8,26,.48) 58%, rgba(3,8,26,0) 100%)'}} />
      <div style={{position: 'absolute', left: 54 * k, top: 128 * k, right: 54 * k, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 16 * k, opacity: headIn, transform: `translateY(${(1 - headIn) * 26}px)`}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 14 * k, maxWidth: '100%'}}>
          {idx ? (
            <span style={{flex: 'none', fontFamily: MONO, fontWeight: 700, fontSize: 30 * k, letterSpacing: 1, lineHeight: 1.1, color: accent, background: 'rgba(3,8,26,.74)', border: `1.5px solid ${accent}99`, borderRadius: 10 * k, padding: `${7 * k}px ${15 * k}px`}}>
              {String(idx).padStart(2, '0')}{total ? ` / ${String(total).padStart(2, '0')}` : ''}
            </span>
          ) : null}
          {p.chip ? (
            <span style={{fontFamily: FONT, fontWeight: 800, fontSize: 27 * k, lineHeight: 1.2, color: '#EAF4FF', background: 'rgba(3,8,26,.74)', border: '1.5px solid rgba(120,200,255,.42)', borderRadius: 999, padding: `${8 * k}px ${20 * k}px`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
              {p.chip}
            </span>
          ) : null}
        </div>
        {p.title ? (
          <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: titleSize * k, lineHeight: 1.16, color: '#FFFFFF', textShadow: '0 4px 26px rgba(0,0,0,.7)', maxWidth: '100%', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>
            {mark(p.title, p.highlight, {color: accent})}
          </div>
        ) : null}
        {p.sub ? (
          <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 31 * k, lineHeight: 1.35, color: 'rgba(234,244,255,.92)', textShadow: '0 2px 14px rgba(0,0,0,.65)', maxWidth: '100%', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>
            {p.sub}
          </div>
        ) : null}
        <div style={{height: 6 * k, width: 120 * k * barIn, background: accent, borderRadius: 6 * k, boxShadow: `0 0 18px ${accent}88`}} />
      </div>
    </div>
  );
};

/* ============================ 镜头层：运镜基础件（视频/图片 + 运镜变换） ============================ */
const videoRate = (speed: any) => {
  const r = Number(speed);
  return Number.isFinite(r) && r > 0 ? Math.max(0.1, Math.min(8, r)) : 1;
};
const trimFrames = (trim: any, fps: number): {before?: number; dur?: number} => {
  const o = trim && typeof trim === 'object' ? trim : {};
  const a = secToFrames(o.start, fps);
  const b = secToFrames(o.end, fps);
  const out: {before?: number; dur?: number} = {};
  if (a !== undefined) out.before = a;
  if (b !== undefined) {
    const d = b - (a || 0);
    if (d > 0) out.dur = d;
  }
  return out;
};

/** 视频：铺满父容器（object-fit: cover），叠加运镜 transform、trim 裁剪与倍速 */
const CamVideo: React.FC<{src: any; cs: CamState; bw: number; bh: number; muted: boolean; loop: boolean; fps: number; trim?: any; speed?: any}> = ({src, cs, bw, bh, muted, loop, fps, trim, speed}) => {
  const {before, dur} = trimFrames(trim, fps);
  const vp: any = {
    src: asset(src),
    muted,
    loop,
    style: {width: '100%', height: '100%', objectFit: 'cover', transform: cameraTransform(cs, bw, bh), transformOrigin: 'center center', display: 'block'},
  };
  if (before !== undefined) vp.trimBefore = before;
  if (dur !== undefined) vp.durationInFrames = dur;
  const rate = videoRate(speed);
  if (rate !== 1) vp.playbackRate = rate;
  return <Video {...vp} />;
};

const CamImg: React.FC<{src: any; cs: CamState; bw: number; bh: number}> = ({src, cs, bw, bh}) => (
  <Img
    src={asset(src)}
    style={{width: '100%', height: '100%', objectFit: 'cover', transform: cameraTransform(cs, bw, bh), transformOrigin: 'center center', display: 'block'}}
  />
);

/** 全屏镜头叠字：序号/来源条/大标题/副题/强调条 + 上下压暗（给字幕带让底） */
const BrollOverlay: React.FC<{p: any; t: number; bw: number; bh: number}> = ({p, t, bw, bh}) => {
  const k = Math.max(0.55, Math.min(bw / 1080, (bh / 1920) * 1.2));
  const accent = typeof p.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.accent) ? p.accent : '#FFE23A';
  const idx = Number(p.index) > 0 ? Math.round(Number(p.index)) : 0;
  const total = Number(p.total) > 0 ? Math.round(Number(p.total)) : 0;
  const headIn = ease(t, 0.1, 0.52);
  const barIn = ease(t, 0.24, 0.66);
  const titleSize = p.size === 'sm' ? 56 : p.size === 'lg' ? 78 : 66;
  const hasHead = !!(p.chip || p.title || p.sub || idx);
  return (
    <>
      <div style={{position: 'absolute', left: 0, top: 0, right: 0, height: bh * 0.3, background: 'linear-gradient(180deg, rgba(3,8,26,.94) 0%, rgba(3,8,26,.76) 44%, rgba(3,8,26,0) 100%)', pointerEvents: 'none'}} />
      <div style={{position: 'absolute', left: 0, bottom: 0, right: 0, height: bh * 0.42, background: 'linear-gradient(0deg, rgba(3,8,26,.94) 0%, rgba(3,8,26,.72) 40%, rgba(3,8,26,.3) 72%, rgba(3,8,26,0) 100%)', pointerEvents: 'none'}} />
      {p.tag ? <MediaTag tag={p.tag} tone={p.tone} s={k} /> : null}
      {hasHead ? (
        <div style={{position: 'absolute', left: 54 * k, top: p.tag ? 176 * k : 128 * k, right: 54 * k, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 16 * k, opacity: headIn, transform: `translateY(${(1 - headIn) * 26}px)`}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 14 * k, maxWidth: '100%'}}>
            {idx ? (
              <span style={{flex: 'none', fontFamily: MONO, fontWeight: 700, fontSize: 30 * k, letterSpacing: 1, lineHeight: 1.1, color: accent, background: 'rgba(3,8,26,.74)', border: `1.5px solid ${accent}99`, borderRadius: 10 * k, padding: `${7 * k}px ${15 * k}px`}}>
                {String(idx).padStart(2, '0')}{total ? ` / ${String(total).padStart(2, '0')}` : ''}
              </span>
            ) : null}
            {p.chip ? (
              <span style={{fontFamily: FONT, fontWeight: 800, fontSize: 27 * k, lineHeight: 1.2, color: '#EAF4FF', background: 'rgba(3,8,26,.74)', border: '1.5px solid rgba(120,200,255,.42)', borderRadius: 999, padding: `${8 * k}px ${20 * k}px`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
                {p.chip}
              </span>
            ) : null}
          </div>
          {p.title ? (
            <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: titleSize * k, lineHeight: 1.16, color: '#FFFFFF', textShadow: '0 4px 26px rgba(0,0,0,.7)', maxWidth: '100%', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>
              {mark(p.title, p.highlight, {color: accent})}
            </div>
          ) : null}
          {p.sub ? (
            <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 31 * k, lineHeight: 1.35, color: 'rgba(234,244,255,.92)', textShadow: '0 2px 14px rgba(0,0,0,.65)', maxWidth: '100%', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>
              {p.sub}
            </div>
          ) : null}
          <div style={{height: 6 * k, width: 120 * k * barIn, background: accent, borderRadius: 6 * k, boxShadow: `0 0 18px ${accent}88`}} />
        </div>
      ) : null}
      {p.caption ? (
        <div style={{position: 'absolute', left: 54 * k, right: 54 * k, bottom: bh * 0.405, fontFamily: FONT, fontWeight: 800, fontSize: 34 * k, lineHeight: 1.35, color: '#FFFFFF', textAlign: 'center', textShadow: '0 2px 16px rgba(0,0,0,.85)', maxWidth: '100%', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>
          {p.caption}
        </div>
      ) : null}
    </>
  );
};

const MediaVideo: React.FC<V3CompProps> = ({p, t, dur, box}) => {
  const {fps} = useVideoConfig();
  const bw = Math.max(1, box.w);
  const bh = Math.max(1, box.h);
  const full = p.fit === 'full';
  const ap = ease(t, 0, full ? 0.35 : 0.45);
  const cs = cameraState(p, t, dur);
  const muted = p.muted !== false;
  const loop = p.loop !== false;
  if (full) {
    return (
      <div style={{position: 'absolute', left: 0, top: 0, width: bw, height: bh, overflow: 'hidden', background: '#040A1E', opacity: ap}}>
        <div style={{position: 'absolute', inset: 0, overflow: 'hidden'}}>
          <CamVideo src={p.src} cs={cs} bw={bw} bh={bh} muted={muted} loop={loop} fps={fps} trim={p.trim} speed={p.speed} />
        </div>
        <BrollOverlay p={p} t={t} bw={bw} bh={bh} />
      </div>
    );
  }
  const s = sc(box);
  const ch = 760 * s;
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 20 * s, opacity: ap}}>
      <div style={{position: 'relative', borderRadius: 28 * s, overflow: 'hidden', border: `1.5px solid ${C.line}`, height: ch, background: '#000', boxShadow: C.shadowCard}}>
        <div style={{position: 'absolute', inset: 0, overflow: 'hidden'}}>
          <CamVideo src={p.src} cs={cs} bw={bw} bh={ch} muted={muted} loop={loop} fps={fps} trim={p.trim} speed={p.speed} />
        </div>
        <MediaTag tag={p.tag} tone={p.tone} s={s} />
        {p.caption ? (
          <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, padding: `${40 * s}px ${28 * s}px ${24 * s}px`, background: 'linear-gradient(180deg, transparent, rgba(0,0,0,.78))', fontFamily: FONT, fontWeight: 800, fontSize: 34 * s, color: '#fff', textAlign: 'center'}}>
            {p.caption}
          </div>
        ) : null}
      </div>
    </div>
  );
};

/* ============================ media.broll（全屏素材镜头：运镜 + 叠字 + 多镜头切换） ============================ */
const BrollShotView: React.FC<{shot: any; t: number; start: number; dur: number; fade: number; bw: number; bh: number; muted: boolean; loop: boolean; fps: number}> = ({shot, t, start, dur, fade, bw, bh, muted, loop, fps}) => {
  const localT = Math.max(0, t - start);
  const cs = cameraState(shot, localT, dur);
  const op = fade > 0 ? Math.min(1, localT / fade) : 1;
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', opacity: op}}>
      <CamVideo src={shot.src} cs={cs} bw={bw} bh={bh} muted={muted} loop={loop} fps={fps} trim={shot.trim} speed={shot.speed} />
    </div>
  );
};

const MediaBroll: React.FC<V3CompProps> = ({p, t, dur, box}) => {
  const {fps} = useVideoConfig();
  const bw = Math.max(1, box.w);
  const bh = Math.max(1, box.h);
  const ap = ease(t, 0, 0.35);
  const muted = p.muted !== false;
  const loop = p.loop !== false;
  const raw: any[] = Array.isArray(p.shots) ? p.shots.filter((s: any) => s && typeof s === 'object' && (s.src || s.asset)) : [];
  const baseMove = p.move !== undefined ? p.move : (Array.isArray(p.camera) && p.camera.length ? '' : 'push-in');
  const shots = (raw.length ? raw : [{}]).map((s: any) => ({
    src: s.src || p.src,
    camera: s.camera !== undefined ? s.camera : raw.length ? undefined : p.camera,
    move: s.move !== undefined ? s.move : baseMove,
    focus: s.focus !== undefined ? s.focus : raw.length ? undefined : p.focus,
    trim: s.trim !== undefined ? s.trim : raw.length ? undefined : p.trim,
    speed: s.speed !== undefined ? s.speed : p.speed,
    duration: Number(s.duration) > 0 ? Number(s.duration) : 0,
  }));
  const totalDur = Math.max(0.2, Number(dur) || 0.2);
  const each = totalDur / shots.length;
  const explicit = shots.map((s: any) => (s.duration > 0 ? s.duration : 0));
  const nExplicit = explicit.filter((d: number) => d > 0).length;
  // 镜头时长只是权重：显式 duration 按比例缩放到配音时长，未写的按显式平均值补，保证所有镜头铺满整幕（否则短镜头后留黑）
  const avgExplicit = nExplicit ? explicit.reduce((a: number, d: number) => a + d, 0) / nExplicit : 1;
  const weights = explicit.map((d: number) => (d > 0 ? d : avgExplicit));
  const wSum = weights.reduce((a: number, d: number) => a + d, 0) || 1;
  const ds = weights.map((w: number) => (w / wSum) * totalDur);
  const starts: number[] = [];
  let acc = 0;
  for (const d of ds) {
    starts.push(acc);
    acc += d;
  }
  const fade = Number(p.fade) > 0 ? Math.min(1.5, Number(p.fade)) : 0;
  return (
    <div style={{position: 'absolute', left: 0, top: 0, width: bw, height: bh, overflow: 'hidden', background: '#040A1E', opacity: ap}}>
      {shots.map((s: any, i: number) => {
        const fromF = Math.round(starts[i] * fps);
        const dF = Math.max(1, Math.round(ds[i] * fps));
        return (
          <Sequence key={i} from={fromF} durationInFrames={dF} layout="none">
            <BrollShotView shot={s} t={t} start={starts[i]} dur={ds[i]} fade={fade} bw={bw} bh={bh} muted={muted} loop={loop} fps={fps} />
          </Sequence>
        );
      })}
      <BrollOverlay p={p} t={t} bw={bw} bh={bh} />
    </div>
  );
};

/* ============================ media.split（左文右画：信息 + 素材画中画） ============================ */
const MediaSplit: React.FC<V3CompProps> = ({p, t, dur, box}) => {
  const {fps} = useVideoConfig();
  const bw = Math.max(1, box.w);
  const bh = Math.max(1, box.h);
  const ap = ease(t, 0, 0.45);
  const portrait = bh / bw >= 1.25; // 竖屏全屏（bleed）→ 上画下文
  const sx = Math.max(0.55, Math.min(1.5, bw / 900));
  const kind = p.kind === 'image' ? 'image' : 'video';
  const focus = p.focus && typeof p.focus === 'object' ? p.focus : null;
  const move = p.move !== undefined ? p.move : Array.isArray(p.camera) && p.camera.length ? '' : 'push-in';
  const cs = cameraState({camera: p.camera, move, focus}, t, dur);
  const accent = typeof p.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.accent) ? p.accent : '#FFE23A';
  const points: {text: string; sub?: string}[] = (Array.isArray(p.points) ? p.points : [])
    .map((x: any) => (typeof x === 'string' ? {text: x} : x))
    .filter((x: any) => x && x.text);
  const bleedWide = !portrait && bw >= 1500 && bh >= 900;
  const mediaW = portrait ? bw : Math.round(bw * (bleedWide ? 0.54 : 0.5));
  const mediaH = portrait ? Math.round(bh * 0.62) : bh;
  const mediaNode = (
    <div style={{position: portrait ? 'absolute' : 'relative', left: 0, top: 0, width: mediaW, height: mediaH, overflow: 'hidden', borderRadius: portrait ? 0 : 26 * sx, border: portrait ? 'none' : `1.5px solid ${C.line}`, background: '#000', boxShadow: portrait ? 'none' : C.shadowCard}}>
      <div style={{position: 'absolute', inset: 0, overflow: 'hidden'}}>
        {kind === 'image' ? (
          <CamImg src={p.src} cs={cs} bw={mediaW} bh={mediaH} />
        ) : (
          <CamVideo src={p.src} cs={cs} bw={mediaW} bh={mediaH} muted={p.muted !== false} loop={p.loop !== false} fps={fps} trim={p.trim} speed={p.speed} />
        )}
      </div>
      {portrait ? <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: mediaH * 0.52, background: 'linear-gradient(0deg, rgba(3,8,26,.95) 0%, rgba(3,8,26,.74) 42%, rgba(3,8,26,.3) 76%, rgba(3,8,26,0) 100%)'}} /> : null}
      <MediaTag tag={p.tag} tone={p.tone} s={portrait ? 1 : sx} />
      {!portrait && p.caption ? (
        <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, padding: `${30 * (portrait ? 1 : sx)}px ${22 * (portrait ? 1 : sx)}px ${16 * (portrait ? 1 : sx)}px`, background: 'linear-gradient(180deg, transparent, rgba(0,0,0,.78))', fontFamily: FONT, fontWeight: 800, fontSize: Math.max(18, 24 * (portrait ? 1.1 : sx)), color: '#fff', textAlign: 'center'}}>
          {p.caption}
        </div>
      ) : null}
    </div>
  );
  const textNode = (
    <div style={{position: portrait ? 'absolute' : 'relative', left: portrait ? Math.round(60 * sx) : undefined, right: portrait ? Math.round(60 * sx) : undefined, bottom: portrait ? Math.round(bh * 0.405) : undefined, display: 'flex', flexDirection: 'column', gap: 14 * sx, flex: portrait ? 'none' : '1 1 0', minWidth: 0}}>
      {p.kicker ? <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 24 * sx, letterSpacing: 2, color: accent}}>{p.kicker}</div> : null}
      {p.title ? (
        <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: (portrait ? 52 : 44) * sx, lineHeight: 1.16, color: '#FFFFFF', textShadow: '0 4px 22px rgba(0,0,0,.6)', maxWidth: '100%', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>
          {mark(p.title, p.highlight, {color: accent})}
        </div>
      ) : null}
      {p.sub ? (
        <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 27 * sx, lineHeight: 1.35, color: 'rgba(234,244,255,.9)', textShadow: '0 2px 12px rgba(0,0,0,.7)', maxWidth: '100%', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>
          {p.sub}
        </div>
      ) : null}
      {points.length ? (
        <div style={{display: 'flex', flexDirection: 'column', gap: 10 * sx, marginTop: 4 * sx}}>
          {points.map((pt, i) => {
            const e = ease(t, 0.35 + i * 0.22, 0.85 + i * 0.22);
            return (
              <div key={i} style={{display: 'flex', alignItems: 'flex-start', gap: 12 * sx, opacity: e, transform: `translateX(${(1 - e) * 16 * sx}px)`}}>
                <span style={{flex: 'none', marginTop: 11 * sx, width: 11 * sx, height: 11 * sx, borderRadius: 99, background: accent, boxShadow: `0 0 12px ${accent}88`}} />
                <span style={{fontFamily: FONT, fontWeight: 700, fontSize: 28 * sx, lineHeight: 1.35, color: '#EAF4FF', textShadow: '0 2px 12px rgba(0,0,0,.7)'}}>
                  {pt.text}
                  {pt.sub ? <span style={{color: 'rgba(214,228,255,.72)', fontWeight: 600, fontSize: 22 * sx}}> {pt.sub}</span> : null}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
      {portrait && p.caption ? (
        <div style={{fontFamily: FONT, fontWeight: 800, fontSize: Math.max(20, 26 * sx), lineHeight: 1.35, color: 'rgba(234,244,255,.86)', textShadow: '0 2px 14px rgba(0,0,0,.8)'}}>{p.caption}</div>
      ) : null}
    </div>
  );
  if (portrait) {
    return (
      <div style={{position: 'absolute', left: 0, top: 0, width: bw, height: bh, overflow: 'hidden', opacity: ap}}>
        {mediaNode}
        {textNode}
      </div>
    );
  }
  return (
    <div style={{display: 'flex', flexDirection: 'row', gap: 26 * sx, width: '100%', height: '100%', alignItems: 'stretch', justifyContent: 'space-between', opacity: ap, padding: bleedWide ? `${Math.round(bh * 0.09)}px ${Math.round(bw * 0.05)}px ${Math.round(bh * 0.14)}px` : 0, boxSizing: 'border-box'}}>
      {p.reverse ? (
        <>
          {mediaNode}
          {textNode}
        </>
      ) : (
        <>
          {textNode}
          {mediaNode}
        </>
      )}
    </div>
  );
};

/* ============================ anim.* ============================ */
const AnimCounter: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const target = Number(p.value) || 0;
  const dec = Math.max(0, Math.min(2, Math.round(Number(p.decimals) || 0)));
  const dur = Math.max(0.4, Math.min(4, Number(p.duration) || 1.4));
  const k = ease(t, 0.12, 0.12 + dur);
  const cur = target * k;
  const num = dec ? cur.toFixed(dec) : Math.round(cur).toLocaleString('en-US');
  const tc = tone(p.tone);
  const pop = popE(t, 0.05, 0.4);
  const size = Math.min(240 * s, (box.w * 0.36) / Math.max(1, String(p.prefix || '').length + num.length + String(p.suffix || '').length * 0.6));
  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 18 * s}}>
      {p.label ? <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 40 * s, color: C.inkSoft, opacity: ease(t, 0.02, 0.32)}}>{p.label}</div> : null}
      <div style={{display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8 * s, transform: `scale(${0.86 + 0.14 * Math.min(1, pop)})`, opacity: clamp01(t / 0.18)}}>
        {p.prefix ? <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: size * 0.46, color: tc}}>{p.prefix}</span> : null}
        <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: size, lineHeight: 1, color: tc, fontVariantNumeric: 'tabular-nums', textShadow: `0 0 46px rgba(${C.accentRgb},.28)`}}>{num}</span>
        {p.suffix ? <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: size * 0.42, color: C.inkSoft}}>{p.suffix}</span> : null}
      </div>
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 34 * s, lineHeight: 1.45, color: C.muted, maxWidth: 820 * s, opacity: ease(t, 0.55, 0.95)}}>{p.note}</div> : null}
    </div>
  );
};

const AnimProgress: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const items: any[] = (p.items || []).slice(0, 4);
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 30 * s, width: '100%'}}>
      {p.title ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 54 * s, color: C.ink}}>{p.title}</div> : null}
      {items.map((it: any, i: number) => {
        const val = Math.max(0, Math.min(100, Number(it.value) || 0));
        const a = ease(t, 0.18 + i * 0.18, 1.1 + i * 0.18);
        const cur = Math.round(val * a);
        const col = it.tone ? tone(it.tone) : C.cyan;
        return (
          <div key={i} style={{display: 'flex', flexDirection: 'column', gap: 12 * s, opacity: ease(t, 0.04 + i * 0.1, 0.32 + i * 0.1)}}>
            <div style={{display: 'flex', alignItems: 'baseline', gap: 16 * s}}>
              <span style={{flex: 1, fontFamily: FONT, fontWeight: 800, fontSize: 36 * s, color: it.hl ? C.ink : C.inkSoft, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{it.label}</span>
              <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: 50 * s, color: it.hl ? C.cyan : C.ink, fontVariantNumeric: 'tabular-nums'}}>{cur}%</span>
            </div>
            <div style={{height: 46 * s, borderRadius: 99, background: C.panel2, overflow: 'hidden', position: 'relative', border: `1.5px solid ${C.line}`}}>
              <div style={{width: `${val * a}%`, height: '100%', borderRadius: 99, background: it.hl ? GRAD : `linear-gradient(90deg, ${col}55, ${col})`}} />
            </div>
          </div>
        );
      })}
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 30 * s, color: C.muted, opacity: ease(t, 0.9, 1.3)}}>{p.note}</div> : null}
    </div>
  );
};

/* ============================ card.cta ============================ */
const Cta: React.FC<V3CompProps> = ({p, t, box, data}) => {
  const s = sc(box);
  const meta = data?.meta || {};
  const keyword = p.keyword || meta.search?.keyword || '';
  const reason = p.reason || meta.save?.reason || '';
  const ap = ease(t, 0, 0.45);
  const pp = popE(t, 0.08, 0.45);
  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 30 * s, opacity: ap}}>
      <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 84 * s, color: C.ink, transform: `scale(${0.94 + 0.06 * pp})`}}>
        {p.headline || '先收藏，再慢慢看'}
      </div>
      {reason ? (
        <div style={{display: 'flex', alignItems: 'flex-start', gap: 20 * s, padding: `${28 * s}px ${32 * s}px`, borderRadius: 28 * s, background: C.panel, border: `1.5px solid ${C.line}`, textAlign: 'left', maxWidth: 880 * s}}>
          <svg width={46 * s} height={46 * s} viewBox="0 0 24 24" style={{flex: 'none', marginTop: 4 * s}}>
            <path d="M6 3h12v18l-6-4.2L6 21V3z" fill="none" stroke={C.yellow} strokeWidth="2.2" strokeLinejoin="round" />
          </svg>
          <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 38 * s, lineHeight: 1.45, color: C.ink}}>{reason}</div>
        </div>
      ) : null}
      {keyword ? (
        <div style={{display: 'inline-flex', alignItems: 'center', gap: 16 * s, padding: `${20 * s}px ${36 * s}px`, borderRadius: 999, background: C.accentPill, border: `1.5px solid ${C.accentBorder}`, opacity: ease(t, 0.25, 0.6)}}>
          <svg width={36 * s} height={36 * s} viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke={C.cyan} strokeWidth="2.6" /><line x1="15.6" y1="15.6" x2="21" y2="21" stroke={C.cyan} strokeWidth="2.6" strokeLinecap="round" /></svg>
          <span style={{fontFamily: FONT, fontWeight: 900, fontSize: 40 * s, color: C.ink}}>
            抖音搜索「<span style={{color: C.cyan}}>{keyword}</span>」
          </span>
        </div>
      ) : null}
      <div style={{display: 'flex', alignItems: 'center', gap: 20 * s, opacity: ease(t, 0.4, 0.75)}}>
        <div style={{padding: `${22 * s}px ${54 * s}px`, borderRadius: 999, background: GRAD, color: C.onAccent, fontFamily: FONT, fontWeight: 900, fontSize: 42 * s, transform: `scale(${pp})`}}>
          {p.button || '关注'}
        </div>
        {p.action || p.brand ? <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 34 * s, color: C.inkSoft}}>{p.action || p.brand}</div> : null}
      </div>
    </div>
  );
};

/* ============================ data.kpi（多指标仪表盘） ============================ */
const asNumber = (raw: any): number | null => {
  if (typeof raw === 'number') return raw;
  const target = String(raw ?? '');
  return /^-?[\d,]+(\.\d+)?$/.test(target) ? Number(target.replace(/,/g, '')) : null;
};
const Kpi: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const items: any[] = (p.items || []).slice(0, 4);
  const cols = items.length <= 2 ? items.length : 2;
  const ap = ease(t, 0, 0.4);
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 22 * s, opacity: ap, width: '100%'}}>
      {p.title ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 54 * s, lineHeight: 1.2, color: C.ink}}>{p.title}</div> : null}
      <div style={{display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 20 * s}}>
        {items.map((it, i) => {
          const a = ease(t, 0.12 + i * 0.14, 0.12 + i * 0.14 + 0.42);
          const cp = ease(t, 0.22 + i * 0.14, 0.95 + i * 0.14);
          const tc = tone(it.tone);
          const raw = it.value;
          const target = typeof raw === 'string' ? raw : String(raw);
          const n = asNumber(raw);
          const shown = n !== null ? fmtNum(n * cp, target) : target;
          const vlen = String(shown).length + String(it.unit || '').length + String(it.prefix || '').length;
          const fs = (vlen <= 5 ? 100 : vlen <= 8 ? 78 : 60) * s;
          return (
            <div key={i} style={{display: 'flex', flexDirection: 'column', gap: 10 * s, padding: `${24 * s}px ${24 * s}px`, borderRadius: 26 * s, background: C.panel, border: `1.5px solid ${C.line}`, borderTop: `${6 * s}px solid ${tc}`, opacity: a, transform: `translateY(${(1 - a) * 30 * s}px)`, minWidth: 0}}>
              <div style={{display: 'flex', alignItems: 'center', gap: 10 * s, fontFamily: FONT, fontWeight: 800, fontSize: 30 * s, color: C.inkSoft, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
                <span style={{width: 12 * s, height: 12 * s, borderRadius: 99, background: tc, flex: 'none'}} />
                {it.label}
              </div>
              <div style={{display: 'flex', alignItems: 'baseline', gap: 6 * s, flexWrap: 'wrap'}}>
                {it.prefix ? <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: fs * 0.5, color: tc}}>{it.prefix}</span> : null}
                <span style={{fontFamily: TITLE, fontWeight: 900, fontSize: fs, lineHeight: 1.05, color: C.ink, fontVariantNumeric: 'tabular-nums'}}>{shown}</span>
                {it.unit ? <span style={{fontFamily: FONT, fontWeight: 900, fontSize: fs * 0.38, color: C.inkSoft}}>{it.unit}</span> : null}
              </div>
              {it.delta || it.note ? (
                <div style={{display: 'flex', alignItems: 'center', gap: 10 * s, flexWrap: 'wrap', opacity: ease(t, 0.45 + i * 0.14, 0.85 + i * 0.14)}}>
                  {it.delta ? <span style={{padding: `${4 * s}px ${14 * s}px`, borderRadius: 999, background: C.statDeltaBg, border: `1.5px solid ${C.statDeltaBorder}`, fontFamily: FONT, fontWeight: 800, fontSize: 26 * s, color: C.green}}>{it.delta}</span> : null}
                  {it.note ? <span style={{fontFamily: FONT, fontWeight: 600, fontSize: 26 * s, color: C.muted}}>{it.note}</span> : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 30 * s, lineHeight: 1.45, color: C.muted, opacity: ease(t, 0.5, 0.95)}}>{p.note}</div> : null}
    </div>
  );
};

/* ============================ card.case（案例拆解卡） ============================ */
const CaseCard: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const rows: any[] = (p.rows || []).slice(0, 4);
  const res = p.result && typeof p.result === 'object' ? p.result : null;
  const ap = ease(t, 0, 0.4);
  const rp = ease(t, 0.5, 0.95);
  let resShown = '';
  if (res) {
    const raw = res.value;
    const target = typeof raw === 'string' ? raw : String(raw);
    const n = asNumber(raw);
    resShown = n !== null ? fmtNum(n * ease(t, 0.45, 1.05), target) : target;
  }
  const resLen = resShown.length + (res?.unit ? String(res.unit).length * 0.45 : 0);
  const rfs = Math.max(38, Math.min(92, Math.floor(248 / Math.max(1, resLen)))) * s;
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 20 * s, opacity: ap, width: '100%'}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 16 * s}}>
        {p.tag ? <span style={{flex: 'none', padding: `${8 * s}px ${18 * s}px`, borderRadius: 999, background: C.accentPill, border: `1.5px solid ${C.accentBorder}`, fontFamily: FONT, fontWeight: 900, fontSize: 28 * s, letterSpacing: 2, color: C.accentText}}>{p.tag}</span> : null}
        <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 50 * s, lineHeight: 1.2, color: C.ink, minWidth: 0}}>{p.title}</div>
      </div>
      <div style={{display: 'flex', gap: 18 * s, alignItems: 'stretch'}}>
        <div style={{flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 * s, padding: `${22 * s}px ${24 * s}px`, borderRadius: 26 * s, background: C.panel, border: `1.5px solid ${C.line}`}}>
          {rows.map((r, i) => {
            const a = ease(t, 0.12 + i * 0.16, 0.12 + i * 0.16 + 0.4);
            const tc = tone(r.tone);
            return (
              <div key={i} style={{display: 'flex', alignItems: 'flex-start', gap: 14 * s, opacity: a, transform: `translateX(${(1 - a) * 24 * s}px)`}}>
                <span style={{flex: 'none', marginTop: 2 * s, padding: `${4 * s}px ${12 * s}px`, borderRadius: 10 * s, background: `${tc}22`, border: `1.5px solid ${tc}66`, fontFamily: FONT, fontWeight: 900, fontSize: 26 * s, color: tc, whiteSpace: 'nowrap'}}>{r.label}</span>
                <span style={{fontFamily: FONT, fontWeight: 700, fontSize: 32 * s, lineHeight: 1.42, color: C.ink}}>{r.text}</span>
              </div>
            );
          })}
        </div>
        {res ? (
          <div style={{flex: 'none', width: 286 * s, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 10 * s, padding: `${22 * s}px ${18 * s}px`, borderRadius: 26 * s, background: C.accentSoft, border: `1.5px solid ${C.accentBorder}`, opacity: rp, transform: `scale(${0.9 + 0.1 * rp})`}}>
            <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: rfs, lineHeight: 1.05, ...gradText, fontVariantNumeric: 'tabular-nums'}}>
              {resShown}
              {res.unit ? <span style={{fontFamily: FONT, fontSize: rfs * 0.42, color: C.ink, fontWeight: 900, marginLeft: 4 * s}}>{res.unit}</span> : null}
            </div>
            {res.label ? <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 28 * s, lineHeight: 1.35, color: C.inkSoft}}>{res.label}</div> : null}
          </div>
        ) : null}
      </div>
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 28 * s, lineHeight: 1.45, color: C.muted, opacity: ease(t, 0.6, 1.0)}}>{p.note}</div> : null}
    </div>
  );
};

/* ============================ diagram.balance（天平权衡） ============================ */
const sideWeight = (side: any) => {
  const w = Number(side?.weight);
  if (Number.isFinite(w) && w > 0) return Math.max(1, Math.min(100, w));
  const n = Array.isArray(side?.items) ? side.items.length : 1;
  return Math.min(100, 20 + n * 15);
};
const Balance: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const left = p.left || {};
  const right = p.right || {};
  const lw = sideWeight(left);
  const rw = sideWeight(right);
  const shareL = Math.round((lw / (lw + rw)) * 100);
  const tilt = Math.max(-15, Math.min(15, ((rw - lw) / (lw + rw)) * 24));
  const ang = tilt * ease(t, 0.35, 1.1);
  const rad = (ang * Math.PI) / 180;
  const beamW = Math.min(box.w * 0.56, 640 * s);
  const pivotY = 160 * s;
  const drop = Math.sin(rad) * (beamW / 2);
  const H = 620 * s;
  const side = (sd: any, isRight: boolean, delay: number, offset: number, share: number) => {
    const a = ease(t, delay, delay + 0.42);
    const tc = tone(sd.tone || (isRight ? 'cyan' : 'blue'));
    const items: string[] = Array.isArray(sd.items) ? sd.items.slice(0, 3) : [];
    return (
      <div style={{position: 'absolute', top: pivotY + 34 * s + offset, ...(isRight ? {right: 0} : {left: 0}), width: '41%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12 * s, padding: `${22 * s}px ${22 * s}px`, borderRadius: 26 * s, background: C.panel, border: `1.5px solid ${tc}66`, borderTop: `${6 * s}px solid ${tc}`, opacity: a, transform: `translateY(${(1 - a) * 24 * s}px)`}}>
        <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 42 * s, lineHeight: 1.15, color: tc}}>{sd.label}</div>
        {items.length ? (
          <div style={{display: 'flex', flexDirection: 'column', gap: 8 * s}}>
            {items.map((it, i) => (
              <div key={i} style={{display: 'flex', alignItems: 'center', gap: 10 * s, padding: `${8 * s}px ${14 * s}px`, borderRadius: 14 * s, background: `${tc}18`, fontFamily: FONT, fontWeight: 700, fontSize: 28 * s, lineHeight: 1.3, color: C.ink}}>
                <span style={{width: 8 * s, height: 8 * s, borderRadius: 99, background: tc, flex: 'none'}} />
                <span>{it}</span>
              </div>
            ))}
          </div>
        ) : null}
        <div style={{display: 'flex', flexDirection: 'column', gap: 6 * s, marginTop: 2 * s}}>
          <div style={{display: 'flex', justifyContent: 'space-between', fontFamily: FONT, fontWeight: 800, fontSize: 24 * s, color: C.muted}}>
            <span>权重</span>
            <span style={{color: tc}}>{share}%</span>
          </div>
          <div style={{height: 16 * s, borderRadius: 99, background: C.panel2, overflow: 'hidden'}}>
            <div style={{width: `${share * ease(t, 0.5, 1.15)}%`, height: '100%', borderRadius: 99, background: tc}} />
          </div>
        </div>
      </div>
    );
  };
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 18 * s, width: '100%', opacity: ease(t, 0, 0.4)}}>
      {p.title ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 54 * s, lineHeight: 1.2, color: C.ink}}>{p.title}</div> : null}
      <div style={{position: 'relative', width: '100%', height: H}}>
        <div style={{position: 'absolute', left: '50%', top: pivotY - 6 * s, transform: 'translateX(-50%)', opacity: ease(t, 0.1, 0.4)}}>
          <svg width={120 * s} height={112 * s} viewBox="0 0 120 112">
            <polygon points="60,4 6,108 114,108" fill={C.panel2} stroke={C.cyan} strokeWidth="5" strokeLinejoin="round" />
          </svg>
        </div>
        <div style={{position: 'absolute', left: '50%', top: pivotY + 104 * s, width: 220 * s, height: 10 * s, marginLeft: -110 * s, borderRadius: 99, background: C.line, opacity: ease(t, 0.1, 0.4)}} />
        <div style={{position: 'absolute', left: '50%', top: pivotY, width: beamW, height: 12 * s, marginLeft: -beamW / 2, borderRadius: 99, background: GRAD, transform: `rotate(${ang}deg)`, transformOrigin: '50% 50%', boxShadow: `0 0 26px ${C.accentBorder}`}}>
          {[-1, 1].map((k) => (
            <span key={k} style={{position: 'absolute', top: '50%', ...(k < 0 ? {left: -8 * s} : {right: -8 * s}), width: 28 * s, height: 28 * s, marginTop: -14 * s, borderRadius: 99, background: C.cyan, border: `${4 * s}px solid ${C.panel}`}} />
          ))}
        </div>
        {side(left, false, 0.16, -drop, shareL)}
        {side(right, true, 0.3, drop, 100 - shareL)}
      </div>
      {p.verdict ? (
        <div style={{alignSelf: 'center', padding: `${14 * s}px ${34 * s}px`, borderRadius: 999, background: C.accentSoft, border: `1.5px solid ${C.accentBorder}`, fontFamily: FONT, fontWeight: 900, fontSize: 36 * s, color: C.accentText, opacity: ease(t, 0.85, 1.15), transform: `scale(${0.92 + 0.08 * ease(t, 0.85, 1.15)})`}}>{p.verdict}</div>
      ) : null}
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 28 * s, lineHeight: 1.45, color: C.muted, textAlign: 'center', opacity: ease(t, 0.9, 1.3)}}>{p.note}</div> : null}
    </div>
  );
};

/* ============================ diagram.hub（枢纽辐射网络） ============================ */
const Hub: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const nodes: any[] = (p.nodes || []).slice(0, 8);
  const center = p.center || {};
  const W = box.w;
  const H = 700 * s;
  const cx = W / 2;
  const cy = H / 2;
  const rx = Math.min(W * 0.34, 360 * s);
  const ry = Math.min(H * 0.34, 250 * s);
  const ctc = tone(center.tone || 'cyan');
  const clen = String(center.label || '').length;
  const cfs = (clen <= 4 ? 42 : clen <= 6 ? 32 : 26) * s;
  const start = nodes.length === 2 ? 180 : -90;
  const pos = nodes.map((_, i) => {
    const a = (start + (360 / Math.max(1, nodes.length)) * i) * (Math.PI / 180);
    return {x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry};
  });
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 18 * s, width: '100%', opacity: ease(t, 0, 0.4)}}>
      {p.title ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 54 * s, lineHeight: 1.2, color: C.ink}}>{p.title}</div> : null}
      <div style={{position: 'relative', width: '100%', height: H}}>
        <svg width={W} height={H} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>
          {pos.map((pt, i) => {
            const a = ease(t, 0.25 + i * 0.12, 0.7 + i * 0.12);
            return (
              <line key={i} x1={cx} y1={cy} x2={cx + (pt.x - cx) * a} y2={cy + (pt.y - cy) * a} stroke={tone(nodes[i].tone) + '99'} strokeWidth={4 * s} strokeLinecap="round" strokeDasharray={`${4 * s} ${8 * s}`} opacity={a} />
            );
          })}
        </svg>
        <div style={{position: 'absolute', left: cx, top: cy, transform: `translate(-50%, -50%) scale(${popE(t, 0.08, 0.42)})`, width: 210 * s, height: 210 * s, borderRadius: 99, background: `radial-gradient(circle at 50% 38%, ${ctc}44, ${C.panel} 72%)`, border: `${4 * s}px solid ${ctc}`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 4 * s, boxShadow: `0 0 60px ${ctc}44`, padding: 14 * s, boxSizing: 'border-box'}}>
          <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: cfs, lineHeight: 1.1, color: C.ink, maxWidth: '100%'}}>{center.label}</div>
          {center.sub ? <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 22 * s, lineHeight: 1.2, color: C.inkSoft, maxWidth: '100%'}}>{center.sub}</div> : null}
        </div>
        {nodes.map((n, i) => {
          const a = ease(t, 0.35 + i * 0.12, 0.35 + i * 0.12 + 0.4);
          const pp = popE(t, 0.35 + i * 0.12, 0.36);
          const tc = tone(n.tone);
          const nlen = String(n.label || '').length;
          const nfs = (nlen <= 4 ? 30 : nlen <= 6 ? 26 : nlen <= 8 ? 22 : 19) * s;
          const nodeW = Math.min(240 * s, Math.max(150 * s, nlen * nfs + 42 * s));
          return (
            <div key={i} style={{position: 'absolute', left: pos[i].x, top: pos[i].y, transform: `translate(-50%, -50%) scale(${0.6 + 0.4 * Math.min(1, pp)})`, opacity: a, width: nodeW, padding: `${12 * s}px ${14 * s}px`, borderRadius: 18 * s, background: C.panel, border: `2px solid ${tc}99`, borderLeft: `${6 * s}px solid ${tc}`, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 2 * s, boxSizing: 'border-box'}}>
              <div style={{fontFamily: FONT, fontWeight: 900, fontSize: nfs, lineHeight: 1.25, color: C.ink, maxWidth: '100%'}}>{n.label}</div>
              {n.sub ? <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 22 * s, lineHeight: 1.2, color: C.muted, maxWidth: '100%'}}>{n.sub}</div> : null}
            </div>
          );
        })}
      </div>
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 28 * s, lineHeight: 1.45, color: C.muted, textAlign: 'center', opacity: ease(t, 0.7, 1.1)}}>{p.note}</div> : null}
    </div>
  );
};

/* ============================ grid.matrix（矩阵网格） ============================ */
const Matrix: React.FC<V3CompProps> = ({p, t, box}) => {
  const s = sc(box);
  const items: any[] = (p.items || []).slice(0, 12);
  const cols = Math.max(2, Math.min(4, Math.round(Number(p.cols) || (items.length <= 4 ? 2 : items.length <= 6 ? 3 : 4))));
  const hlCount = items.filter((it) => it.hl).length;
  const rows = Math.max(1, Math.ceil(items.length / cols));
  const cellH = (rows <= 2 ? 200 : rows === 3 ? 155 : rows === 4 ? 128 : 112) * s;
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 18 * s, width: '100%', opacity: ease(t, 0, 0.4)}}>
      <div style={{display: 'flex', alignItems: 'baseline', gap: 16 * s, flexWrap: 'wrap'}}>
        {p.title ? <div style={{fontFamily: TITLE, fontWeight: 900, fontSize: 52 * s, lineHeight: 1.2, color: C.ink}}>{p.title}</div> : null}
        {hlCount ? <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 28 * s, color: C.accentText, padding: `${4 * s}px ${16 * s}px`, borderRadius: 999, background: C.accentPill, border: `1.5px solid ${C.accentBorder}`, opacity: ease(t, 0.9, 1.2)}}>高亮 {hlCount}/{items.length}</div> : null}
      </div>
      <div style={{display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 16 * s}}>
        {items.map((it, i) => {
          const a = ease(t, 0.1 + i * 0.06, 0.1 + i * 0.06 + 0.38);
          const tc = tone(it.tone);
          const hl = Boolean(it.hl);
          const pulse = hl ? 0.5 + 0.5 * Math.sin(Math.max(0, t - 0.9) * 3.2) : 0;
          return (
            <div key={i} style={{display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 4 * s, minHeight: cellH, padding: `${12 * s}px ${10 * s}px`, borderRadius: 18 * s, background: hl ? `${tc}26` : C.panel, border: `${hl ? 3 : 1.5}px solid ${hl ? tc : C.line}`, opacity: a * (hl ? 1 : 0.82), transform: `scale(${(hl ? 1.02 : 0.96) + (hl ? 0.03 * pulse : 0.04 * a)})`, boxShadow: hl ? `0 0 ${16 + 14 * pulse}px ${tc}55` : 'none', boxSizing: 'border-box', minWidth: 0}}>
              <div style={{fontFamily: FONT, fontWeight: 900, fontSize: 30 * s, lineHeight: 1.2, color: hl ? tc : C.inkSoft, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%'}}>{it.label}</div>
              {it.sub ? <div style={{fontFamily: FONT, fontWeight: 700, fontSize: 22 * s, lineHeight: 1.2, color: hl ? C.ink : C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%'}}>{it.sub}</div> : null}
            </div>
          );
        })}
      </div>
      {p.note ? <div style={{fontFamily: FONT, fontWeight: 600, fontSize: 28 * s, lineHeight: 1.45, color: C.muted, opacity: ease(t, 0.7, 1.1)}}>{p.note}</div> : null}
    </div>
  );
};

const Fallback: React.FC<V3CompProps> = ({p}) => (
  <div style={{padding: 40, borderRadius: 24, border: `2px dashed ${C.fallbackBorder}`, fontFamily: FONT, fontSize: 40, color: C.fallbackText}}>{String(p?.text || '未知组件')}</div>
);

export const V3_COMPONENTS: Record<string, React.FC<V3CompProps>> = {
  'text.headline': Headline,
  'text.quote': Quote,
  'text.keyword': Keyword,
  'card.points': Points,
  'card.stat': Stat,
  'card.compare': Compare,
  'chart.bar': ChartBar,
  'chart.line': ChartLine,
  'chart.pie': ChartPie,
  'code.block': CodeBlock,
  'code.terminal': Terminal,
  'flow.steps': Flow,
  'icon.svg': IconSvg,
  'media.image': MediaImage,
  'media.screenshot': MediaScreenshot,
  'media.fullshot': MediaFullShot,
  'media.video': MediaVideo,
  'media.broll': MediaBroll,
  'media.split': MediaSplit,
  'anim.counter': AnimCounter,
  'anim.progress': AnimProgress,
  'card.cta': Cta,
  'data.kpi': Kpi,
  'card.case': CaseCard,
  'diagram.balance': Balance,
  'diagram.hub': Hub,
  'grid.matrix': Matrix,
};

export const V3_COMPONENT_IDS = Object.keys(V3_COMPONENTS);
export {Fallback as V3Fallback};
