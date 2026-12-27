import React from 'react';
import {AbsoluteFill, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Video} from 'remotion';
import {THEME as T} from './themes/active';
import {makeUI, pop, popS, slam} from './ui';
import {FCLoopStageContent} from './fcloop/stages';

const {C, FONT, TITLE_FONT, MONO} = T;
const ui = makeUI(T);
const {Pill, Flash} = ui;

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

export type SceneCtx = {
  b: any;
  caps: any[];
  D: any;
  p: any;
};
export type SceneFC = React.FC<SceneCtx>;

/* ============================ 通用工具 ============================ */

/** 找到包含 kw 的字幕，返回节拍内帧（提前 0.05s 进场） */
const squashWs = (s: any) => String(s ?? '').replace(/\s+/g, '');
export const cueFor = (b: any, caps: any[], kw: string, fps: number, fallback = 0): number => {
  const k = squashWs(kw);
  const c = caps.find((x: any) => squashWs(x.text).includes(k));
  return c ? Math.max(0, Math.round((c.start - b.start) * fps - 0.05 * fps)) : fallback;
};

/** 单调解析每个要点的入场帧：只在上一项命中的字幕之后找，避免子串/乱序命中 */
export const resolveItemCues = (b: any, caps: any[], items: any[], fps: number): number[] => {
  let lastStart = -1;
  let lastCue = -34;
  return items.map((it, i) => {
    let cue: number | null = null;
    if (it.kw) {
      const k = squashWs(it.kw);
      const c = caps.find((x: any) => x.start > lastStart + 0.05 && squashWs(x.text).includes(k));
      if (c) {
        lastStart = c.start;
        cue = Math.max(0, Math.round((c.start - b.start) * fps - 0.05 * fps));
      }
    }
    // 没命中时兜底也要单调递增，避免兜底帧早于前一项把当前项抢走
    if (cue === null) cue = Math.max(12 + i * 34, lastCue + 34);
    if (cue <= lastCue) cue = lastCue + 1;
    lastCue = cue;
    return cue;
  });
};

const Rich: React.FC<{text?: string; hl?: string; hlColor?: string}> = ({text, hl, hlColor = C.yellow}) => {
  if (!text) return null;
  if (!hl || !text.includes(hl)) return <>{text}</>;
  const k = text.indexOf(hl);
  return (
    <>
      {text.slice(0, k)}
      <span style={{color: hlColor}}>{hl}</span>
      {text.slice(k + hl.length)}
    </>
  );
};

const SceneBox: React.FC<{children: React.ReactNode; style?: React.CSSProperties}> = ({children, style}) => (
  <div style={{width: '100%', height: '100%', padding: '36px 44px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', fontFamily: FONT, color: C.ink, background: C.paper, ...style}}>
    {children}
  </div>
);

const Head: React.FC<{text?: string; style?: React.CSSProperties}> = ({text, style}) => {
  if (!text) return null;
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: 14, ...style}}>
      <span style={{width: 10, height: 44, background: C.yellow, borderRadius: 5, flex: 'none'}} />
      <span style={{fontFamily: TITLE_FONT, fontSize: 52, fontWeight: 900, letterSpacing: '.01em', lineHeight: 1.1}}>{text}</span>
    </div>
  );
};

/* ============================ 1. HookText ============================ */
type HookLine = {t: string; hl?: string; size?: number; hlSize?: number};
const HookText: SceneFC = ({b, caps, p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lines: HookLine[] = p.titleLines || [{t: p.title || '标题', size: 132}];
  const subKw = p.subKw || lines[lines.length - 1]?.t || lines[lines.length - 1]?.text || '';
  const t1 = p.sub || p.chips ? cueFor(b, caps, subKw, fps, p.subAt ?? 55) : 0;
  const pills: any[] = p.pills || [];

  const body = (
    <SceneBox style={{position: 'relative', zIndex: 2, ...(p.image ? {background: 'transparent', color: '#fff'} : {})}}>
      {pills.length > 0 && (
        <div style={{display: 'flex', alignItems: 'center', gap: 14, ...pop(f, 0, fps)}}>
          {pills.map((x, i) => {
            const o = typeof x === 'string' ? {t: x} : x;
            return (
              <Pill key={i} size={28} bg={i === 0 ? undefined : o.bg || C.panel2} color={i === 0 ? undefined : o.color || C.ink}>
                {o.t}
              </Pill>
            );
          })}
        </div>
      )}
      <div style={{marginTop: p.pills?.length ? 64 : 24}}>
        {lines.map((l, i) => {
          const size = l.size ?? (i === 0 ? 132 : 118);
          const anim = i === 0 ? pop(f, 2, fps) : popS(f, i === 1 ? 10 : 14 + i * 3, fps);
          const lt = l.t ?? l.text ?? '';
          return (
            <div key={i} style={{fontFamily: TITLE_FONT, fontWeight: 900, fontSize: size, lineHeight: 1.08, letterSpacing: '-.01em', marginTop: i === 0 ? 0 : 8, ...anim}}>
              {l.hl && lt.includes(l.hl) ? (
                <>
                  {lt.split(l.hl)[0]}
                  <span style={{color: C.yellow, fontSize: l.hlSize ?? size}}>{l.hl}</span>
                  {lt.split(l.hl).slice(1).join(l.hl)}
                </>
              ) : (
                lt
              )}
            </div>
          );
        })}
      </div>
      <div style={{flex: 1}} />
      {(p.sub || p.chips?.length) && (
        <div style={{...popS(f, t1, fps, 0.8)}}>
          {p.sub && (
            <div style={{fontSize: 44, fontWeight: 900, color: p.image ? '#fff' : C.ink, lineHeight: 1.2}}>
              <Rich text={p.sub} hl={p.subHl} />
            </div>
          )}
          {!!p.chips?.length && (
            <div style={{display: 'flex', gap: 12, marginTop: 26, flexWrap: 'wrap', ...pop(f, t1 + 8, fps)}}>
              {p.chips.map((x: any, i: number) => {
                const o = typeof x === 'string' ? {t: x} : x;
                return (
                  <Pill key={i} size={28} bg={o.bg || C.panel} color={o.color || C.ink}>
                    {o.t}
                  </Pill>
                );
              })}
            </div>
          )}
        </div>
      )}
    </SceneBox>
  );

  if (!p.image) return body;
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: C.paper, fontFamily: FONT, color: C.ink}}>
      <img src={staticFile(p.image)} style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: p.pos ?? '50% 50%'}} />
      <div style={{position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(5,7,11,.88) 0%, rgba(5,7,11,.52) 42%, rgba(5,7,11,.84) 100%)'}} />
      {body}
    </div>
  );
};

/* ============================ 2. PointsImage（全幅图片 + 分镜切镜） ============================ */
const PointsImage: SceneFC = ({b, caps, D, p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const total = Math.round((b.end - b.start) * fps);
  const items: any[] = p.items || [];
  const cues = resolveItemCues(b, caps, items, fps);
  let active = 0;
  cues.forEach((c, i) => {
    if (f >= c) active = i;
  });
  const holdMaxF = Math.round((p.holdMax ?? D?.timing?.holdMax ?? 3.6) * fps);

  // 长停留拆成多个子镜头（同图交替推拉，交叉淡化），避免一张图挂 6-8 秒
  type Shot = {i: number; j: number; from: number; to: number};
  const shots: Shot[] = [];
  items.forEach((_, i) => {
    // 首张图从节拍起点就铺底，避免开头几秒只有黑底
    const from = i === 0 ? 0 : cues[i];
    const to = i + 1 < cues.length ? cues[i + 1] : total;
    const dur = Math.max(1, to - from);
    const k = holdMaxF > 0 && dur > holdMaxF ? Math.ceil(dur / holdMaxF) : 1;
    for (let j = 0; j < k; j++) {
      const s = from + Math.round((dur * j) / k);
      const e = from + Math.round((dur * (j + 1)) / k);
      shots.push({i, j, from: s, to: e});
    }
  });

  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: C.bg, fontFamily: FONT, color: C.ink}}>
      <div style={{position: 'absolute', inset: 0, zIndex: 0}}>
        {shots.map((s, idx) => {
          const it = items[s.i];
          if (!it) return null;
          const op = s.j === 0 ? interpolate(f, [s.from, s.from + 7], [0, 1], clamp) : interpolate(f, [s.from, s.from + 6], [0, 1], clamp);
          const zoomIn = (s.i + s.j) % 2 === 0;
          const kb = zoomIn ? interpolate(f, [s.from, s.to], [1.04, 1.13], clamp) : interpolate(f, [s.from, s.to], [1.14, 1.05], clamp);
          const pos = it.pos ?? '50% 50%';
          return (
            <div key={`${s.i}-${s.j}`} style={{position: 'absolute', inset: 0, opacity: op, zIndex: idx + 1}}>
              <img src={staticFile(it.img)} style={{width: '100%', height: '100%', objectFit: 'cover', objectPosition: pos, transform: `scale(${kb})`, transformOrigin: pos}} />
            </div>
          );
        })}
      </div>
      {/* 暗角/压暗：顶部保标题，底部保文案 */}
      <div style={{position: 'absolute', inset: 0, zIndex: 20, background: 'linear-gradient(180deg, rgba(5,7,11,.82) 0%, rgba(5,7,11,.34) 24%, rgba(5,7,11,.06) 46%, rgba(5,7,11,.72) 74%, rgba(5,7,11,.96) 100%)'}} />
      {p.heading && (
        <div style={{position: 'absolute', top: 36, left: 44, right: 44, zIndex: 30, display: 'flex', alignItems: 'center', gap: 16, ...pop(f, 0, fps)}}>
          <span style={{width: 10, height: 52, background: C.yellow, borderRadius: 5, flex: 'none'}} />
          <span style={{fontFamily: TITLE_FONT, fontSize: 58, fontWeight: 900, letterSpacing: '.01em', textShadow: '0 4px 18px rgba(0,0,0,.7)'}}>{p.heading}</span>
        </div>
      )}
      {p.count !== false && (
        <div style={{position: 'absolute', top: 48, right: 46, zIndex: 30, fontFamily: MONO, fontSize: 30, fontWeight: 900, color: C.yellow, textShadow: '0 3px 10px rgba(0,0,0,.75)'}}>
          {`0${active + 1} / 0${items.length}`}
        </div>
      )}
      {items.map((it, i) => {
        if (i !== active) return null;
        const at = cues[i];
        const sp = spring({frame: Math.max(0, f - at), fps, config: {damping: 14, mass: 0.55, stiffness: 220}});
        const op = interpolate(f, [at, at + 6], [0, 1], clamp);
        const y = interpolate(sp, [0, 1], [44, 0]);
        return (
          <div key={`tx${i}`} style={{position: 'absolute', left: 44, right: 44, bottom: 42, zIndex: 30, opacity: op, transform: `translateY(${y}px)`}}>
            <div style={{fontFamily: TITLE_FONT, fontSize: 72, fontWeight: 900, lineHeight: 1.1, color: '#FFFFFF', textShadow: '0 6px 24px rgba(0,0,0,.8)'}}>{it.t}</div>
            {it.d && <div style={{marginTop: 14, fontSize: 31, fontWeight: 800, lineHeight: 1.35, color: 'rgba(242,246,250,.94)', textShadow: '0 3px 12px rgba(0,0,0,.85)'}}>{it.d}</div>}
          </div>
        );
      })}
    </div>
  );
};

/* ============================ 3. Quote ============================ */
const Quote: SceneFC = ({b, p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lines: string[] = p.lines || [p.text || ''];
  return (
    <SceneBox style={{justifyContent: 'center'}}>
      {p.eyebrow && (
        <div style={{alignSelf: 'flex-start', ...pop(f, 0, fps)}}>
          <Pill size={28} bg={C.panel} color={C.yellow}>
            {p.eyebrow}
          </Pill>
        </div>
      )}
      <div style={{marginTop: p.eyebrow ? 44 : 0, fontFamily: TITLE_FONT, fontWeight: 900, fontSize: p.size ?? 92, lineHeight: 1.18, letterSpacing: '.01em', ...slam(f, 4, fps, 1.28)}}>
        {lines.map((l, i) => (
          <div key={i}>{i === 0 ? l : <span style={{color: C.yellow}}>{l}</span>}</div>
        ))}
      </div>
      {p.source && <div style={{marginTop: 46, fontSize: 32, fontWeight: 800, color: C.muted, ...pop(f, 26, fps)}}>{p.source}</div>}
    </SceneBox>
  );
};

/* ============================ 4. Cta ============================ */
const Cta: SceneFC = ({b, caps, p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lines: any[] = p.lines || [];
  const lineCues = lines.map((l, i) => (l.kw ? cueFor(b, caps, l.kw, fps, l.fallback ?? 60 + i * 30) : (l.at ?? 20 + i * 24)));
  const btnAt = lines.length ? lineCues[lineCues.length - 1] + (p.buttonAt ?? 18) : p.buttonAt ?? 40;
  return (
    <SceneBox style={{justifyContent: 'center', alignItems: 'center', textAlign: 'center'}}>
      {p.pill && (
        <div style={{...popS(f, 0, fps)}}>
          <Pill size={30}>{p.pill}</Pill>
        </div>
      )}
      {p.title && (
        <div style={{marginTop: 40, fontFamily: TITLE_FONT, fontWeight: 900, fontSize: p.titleSize ?? 124, lineHeight: 1.1, ...slam(f, 6, fps, 1.3)}}>
          <Rich text={p.title} hl={p.titleHl} />
        </div>
      )}
      {lines.map((l, i) => (
        <div key={i} style={{marginTop: i === 0 ? 38 : 16, fontSize: l.size ?? (i === 0 ? 42 : 36), fontWeight: 900, color: l.color || (i === 0 ? C.inkSoft : C.muted), ...pop(f, lineCues[i], fps)}}>
          <Rich text={l.t} hl={l.hl} />
        </div>
      ))}
      {p.button && (
        <div style={{marginTop: 52, ...popS(f, btnAt, fps)}}>
          <Pill size={34} bg={C.grad} color={C.onAccent}>
            {p.button}
          </Pill>
        </div>
      )}
      {p.flash && <Flash f={f} at={p.flashAt ?? 18} color={C.yellow} dur={4} />}
    </SceneBox>
  );
};

/* ============================ 5. Checklist ============================ */
const Checklist: SceneFC = ({b, caps, p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const items: any[] = p.items || [];
  const cues = items.map((it, i) => (it.kw ? cueFor(b, caps, it.kw, fps, 10 + i * 30) : (it.at ?? 10 + i * 30)));
  const compact = items.length > 4;
  return (
    <SceneBox>
      <Head text={p.heading} style={pop(f, 0, fps)} />
      <div style={{marginTop: 30, display: 'flex', flexDirection: 'column', gap: compact ? 16 : 22}}>
        {items.map((it, i) => {
          const at = cues[i];
          return (
            <div
              key={i}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 20,
                background: C.panel,
                border: `1.5px solid ${C.line}`,
                borderRadius: 24,
                padding: compact ? '16px 22px' : '20px 24px',
                ...pop(f, at, fps, 28),
              }}
            >
              <span
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 16,
                  background: it.accent || (i === items.length - 1 ? C.red : C.yellow),
                  color: C.onAccent,
                  display: 'grid',
                  placeItems: 'center',
                  fontFamily: MONO,
                  fontSize: 28,
                  fontWeight: 900,
                  flex: 'none',
                }}
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <div style={{minWidth: 0}}>
                <div style={{fontFamily: TITLE_FONT, fontSize: compact ? 40 : 44, fontWeight: 900, lineHeight: 1.14}}>
                  <Rich text={it.t} hl={it.hl} />
                </div>
                {it.d && <div style={{marginTop: 6, fontSize: compact ? 25 : 27, fontWeight: 700, color: C.inkSoft, lineHeight: 1.3}}>{it.d}</div>}
              </div>
            </div>
          );
        })}
      </div>
      {p.note && (
        <div style={{marginTop: 'auto', fontSize: 28, fontWeight: 800, color: C.muted, ...pop(f, cues[cues.length - 1] + 14, fps)}}>{p.note}</div>
      )}
    </SceneBox>
  );
};

/* ============================ 6. StatNumber ============================ */
const StatNumber: SceneFC = ({b, caps, p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const at = p.kw ? cueFor(b, caps, p.kw, fps, p.at ?? 4) : (p.at ?? 4);
  const pct = interpolate(f, [at, at + 30], [0, 1], {...clamp, easing: (x) => 1 - Math.pow(1 - x, 3)});
  const decimals = p.decimals ?? 0;
  const num = typeof p.value === 'number' ? p.value * pct : null;
  const formatted = num != null ? num.toLocaleString('en-US', {minimumFractionDigits: decimals, maximumFractionDigits: decimals}) : String(p.value ?? '');
  const opacity = interpolate(f, [at, at + 4], [0, 1], clamp);
  return (
    <SceneBox style={{justifyContent: 'center', alignItems: 'center', textAlign: 'center'}}>
      {p.label && (
        <div style={{...pop(f, 0, fps)}}>
          <Pill size={28} bg={C.panel} color={C.yellow}>
            {p.label}
          </Pill>
        </div>
      )}
      <div
        style={{
          marginTop: p.label ? 26 : 0,
          opacity,
          fontFamily: TITLE_FONT,
          fontSize: p.size ?? 220,
          fontWeight: 900,
          lineHeight: 1,
          letterSpacing: '-.02em',
          background: C.grad,
          WebkitBackgroundClip: 'text',
          backgroundClip: 'text',
          color: 'transparent',
          whiteSpace: 'nowrap',
        }}
      >
        {p.prefix || ''}
        {formatted}
        <span style={{fontSize: (p.size ?? 220) * 0.46}}>{p.suffix || ''}</span>
      </div>
      {p.sub && (
        <div style={{marginTop: 24, fontSize: 40, fontWeight: 900, color: C.ink, ...popS(f, at + 18, fps, 0.85)}}>
          <Rich text={p.sub} hl={p.subHl} />
        </div>
      )}
      {p.desc && <div style={{marginTop: 14, fontSize: 30, fontWeight: 700, color: C.muted, ...pop(f, at + 28, fps)}}>{p.desc}</div>}
    </SceneBox>
  );
};

/* ============================ 7. Compare ============================ */
const Compare: SceneFC = ({b, caps, p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const L = p.left || {};
  const R = p.right || {};
  const atL = L.kw ? cueFor(b, caps, L.kw, fps, 6) : (L.at ?? 6);
  const atR = R.kw ? cueFor(b, caps, R.kw, fps, 54) : (R.at ?? 54);
  const panel = (s: any, at: number, accent: string) => (
    <div style={{flex: 1, minWidth: 0, background: C.panel, border: `1.5px solid ${C.line}`, borderRadius: 26, overflow: 'hidden', display: 'flex', flexDirection: 'column', ...pop(f, at, fps, 34)}}>
      {s.img && <img src={staticFile(s.img)} style={{width: '100%', height: 300, objectFit: 'cover', objectPosition: s.pos ?? '50% 50%', display: 'block'}} />}
      <div style={{padding: '20px 22px 24px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1}}>
        {s.label && (
          <span style={{alignSelf: 'flex-start', fontSize: 24, fontWeight: 900, color: C.onAccent, background: accent, borderRadius: 999, padding: '5px 14px'}}>{s.label}</span>
        )}
        <div style={{fontFamily: TITLE_FONT, fontSize: 42, fontWeight: 900, lineHeight: 1.15, marginTop: 4}}>
          <Rich text={s.t} hl={s.hl} />
        </div>
        {s.d && <div style={{fontSize: 26, fontWeight: 700, color: C.inkSoft, lineHeight: 1.35}}>{s.d}</div>}
      </div>
    </div>
  );
  return (
    <SceneBox>
      <Head text={p.heading} style={pop(f, 0, fps)} />
      <div style={{position: 'relative', marginTop: 28, display: 'flex', gap: 18, alignItems: 'stretch', flex: 1, paddingBottom: 10}}>
        {panel(L, atL, C.yellow)}
        {panel(R, atR, C.red)}
        {p.vs !== false && (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              transform: `translate(-50%, -50%) scale(${interpolate(f, [atR, atR + 10], [0.4, 1], clamp)})`,
              width: 78,
              height: 78,
              borderRadius: 999,
              background: C.grad,
              color: C.onAccent,
              display: 'grid',
              placeItems: 'center',
              fontFamily: MONO,
              fontWeight: 900,
              fontSize: 28,
              border: `4px solid ${C.paper}`,
              boxShadow: '0 8px 24px rgba(0,0,0,.45)',
            }}
          >
            VS
          </div>
        )}
      </div>
    </SceneBox>
  );
};

/* ============================ 8. Recap ============================ */
const Recap: SceneFC = ({b, caps, p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const items: any[] = p.items || [];
  const cols = p.cols || 2;
  const cues = items.map((it, i) => (it.kw ? cueFor(b, caps, it.kw, fps, 8 + i * 12) : (it.at ?? 8 + i * 12)));
  return (
    <SceneBox>
      <Head text={p.heading} style={pop(f, 0, fps)} />
      <div style={{marginTop: 28, display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 16}}>
        {items.map((it, i) => (
          <div key={i} style={{background: C.panel, border: `1.5px solid ${C.line}`, borderRadius: 24, padding: '20px 22px', ...popS(f, cues[i], fps, 0.82)}}>
            <div style={{fontFamily: MONO, fontSize: 24, fontWeight: 900, color: C.yellow}}>{String(i + 1).padStart(2, '0')}</div>
            <div style={{marginTop: 8, fontFamily: TITLE_FONT, fontSize: 40, fontWeight: 900, lineHeight: 1.15}}>
              <Rich text={it.t} hl={it.hl} />
            </div>
            {it.d && <div style={{marginTop: 8, fontSize: 25, fontWeight: 700, color: C.inkSoft, lineHeight: 1.3}}>{it.d}</div>}
          </div>
        ))}
      </div>
      {p.note && <div style={{marginTop: 'auto', fontSize: 28, fontWeight: 800, color: C.muted, ...pop(f, cues[cues.length - 1] + 14, fps)}}>{p.note}</div>}
    </SceneBox>
  );
};

/* ============================ 9. Chapter ============================ */
const Chapter: SceneFC = ({b, p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (
    <SceneBox style={{justifyContent: 'center', alignItems: 'center', textAlign: 'center'}}>
      {p.num && (
        <div style={{fontFamily: TITLE_FONT, fontWeight: 900, fontSize: 230, lineHeight: 0.95, color: 'transparent', WebkitTextStroke: `5px ${C.yellow}`, ...pop(f, 0, fps)}}>{p.num}</div>
      )}
      <div style={{marginTop: p.num ? 22 : 0, fontFamily: TITLE_FONT, fontWeight: 900, fontSize: p.size ?? 108, lineHeight: 1.1, ...slam(f, 4, fps, 1.3)}}>
        <Rich text={p.title} hl={p.hl} />
      </div>
      {p.sub && <div style={{marginTop: 28, fontSize: 38, fontWeight: 800, color: C.muted, ...pop(f, 22, fps)}}>{p.sub}</div>}
    </SceneBox>
  );
};

/* ============================ 10. Broll ============================ */
const Broll: SceneFC = ({p}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: C.bg, fontFamily: FONT, color: C.ink}}>
      <Video src={staticFile(p.video)} loop muted style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover'}} />
      <div style={{position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(5,7,11,.55) 0%, rgba(5,7,11,.06) 40%, rgba(5,7,11,.88) 100%)'}} />
      {(p.title || p.sub) && (
        <div style={{position: 'absolute', left: 44, right: 44, bottom: 44}}>
          {p.title && (
            <div style={{fontFamily: TITLE_FONT, fontSize: 72, fontWeight: 900, lineHeight: 1.1, textShadow: '0 6px 24px rgba(0,0,0,.8)', ...pop(f, 4, fps)}}>
              <Rich text={p.title} hl={p.hl} />
            </div>
          )}
          {p.sub && <div style={{marginTop: 14, fontSize: 32, fontWeight: 800, color: 'rgba(242,246,250,.94)', textShadow: '0 3px 12px rgba(0,0,0,.85)', ...pop(f, 12, fps)}}>{p.sub}</div>}
        </div>
      )}
    </div>
  );
};

/* ============================ 11. SaveCard：收藏终卡 ============================ */
const SaveCard: SceneFC = ({p, D}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const meta = D?.meta || {};
  const keyword = p.keyword || meta.search?.keyword || '';
  const series = p.series || meta.series || {};
  const reason = p.reason || meta.save?.reason || '';
  const sources: any[] = p.sources || [];
  const sourcesText = sources.map((s) => (typeof s === 'string' ? s : `${s.text || ''}${s.source ? `｜${s.source}` : ''}`)).filter(Boolean);
  const next = series.next || '';
  const ep = series.episode || '';
  return (
    <SceneBox style={{position: 'relative', justifyContent: 'center'}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 16, ...pop(f, 0, fps)}}>
        <span style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 64, height: 64, borderRadius: 18, background: C.yellow, color: C.onAccent, fontSize: 38, fontWeight: 900}}>★</span>
        <span style={{fontFamily: TITLE_FONT, fontSize: 60, fontWeight: 900, letterSpacing: '.01em'}}>{p.heading || '先收藏 · 照着做'}</span>
      </div>
      {reason && (
        <div style={{marginTop: 44, fontFamily: TITLE_FONT, fontSize: 84, fontWeight: 900, lineHeight: 1.18, ...slam(f, 4, fps, 1.24)}}>
          <Rich text={reason} hl={keyword} />
        </div>
      )}
      {keyword && (
        <div style={{marginTop: 40, display: 'flex', alignItems: 'center', gap: 14, ...pop(f, 14, fps)}}>
          <span style={{fontSize: 34, fontWeight: 800, color: C.muted}}>抖音搜索</span>
          <span style={{display: 'inline-flex', alignItems: 'center', gap: 10, background: C.grad, color: C.onAccent, borderRadius: 999, padding: '12px 30px', fontSize: 44, fontWeight: 900, letterSpacing: '.02em'}}>
            🔍 {keyword}
          </span>
        </div>
      )}
      {(series.name || ep || next) && (
        <div style={{marginTop: 40, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, ...pop(f, 20, fps)}}>
          {ep && <Pill size={30}>{`${ep}${series.name ? ` · ${series.name}` : ''}`}</Pill>}
          {!ep && series.name && <Pill size={30}>{`${series.name}${series.collection ? ` · ${series.collection}` : ''}`}</Pill>}
          {next && <span style={{fontSize: 32, fontWeight: 900, color: C.yellow}}>{`下集预告：${next}`}</span>}
        </div>
      )}
      {sourcesText.length > 0 && (
        <div style={{marginTop: 34, fontSize: 26, fontWeight: 700, lineHeight: 1.45, color: C.dim, ...pop(f, 26, fps)}}>
          {sourcesText.slice(0, 3).map((s, i) => (
            <div key={i}>{`依据：${s}`}</div>
          ))}
        </div>
      )}
      {p.note && <div style={{marginTop: 24, fontSize: 26, fontWeight: 700, color: C.dim}}>{p.note}</div>}
    </SceneBox>
  );
};

/* ============================ 注册表 ============================ */
/** FCLoop 场景：完整三段式版式由 FcVideo 路由到 FCLoopVideo；此处提供卡片流兜底（只画内容舞台） */
const FCLoop: SceneFC = ({b, caps, D, p}) => {
  const f = useCurrentFrame();
  const fps = D?.fps || 30;
  const dur = Math.max(1, Math.round(((b.end - b.start) || 1) * fps));
  const spec = p?.stage || {type: 'points', items: []};
  return (
    <div style={{width: '100%', height: '100%', padding: 40, boxSizing: 'border-box', fontFamily: '"Noto Sans CJK SC", sans-serif'}}>
      <FCLoopStageContent spec={spec} b={b} caps={caps} f={f} dur={dur} fps={fps} w={972} h={860} />
    </div>
  );
};

export const SCENE_REGISTRY: Record<string, SceneFC> = {
  HookText,
  PointsImage,
  Quote,
  Cta,
  Checklist,
  StatNumber,
  Compare,
  Recap,
  Chapter,
  Broll,
  SaveCard,
  FCLoop,
};
