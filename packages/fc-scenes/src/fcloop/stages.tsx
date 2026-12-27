import React from 'react';
import {Img, Loop, OffthreadVideo, interpolate, staticFile} from 'remotion';
import {T, CLAMP_OPT} from './theme.config';
import {easeOut, enter, progress, staggerEnter} from './anim';
import {HighlightText} from './HighlightText';

/**
 * fcloop 内容窗口内的场景舞台（统一样式，按内容类型切换）
 * 所有 stage 都填满 1008×756 的 4:3 内容窗口，只读取 theme.config.ts 的 token。
 *
 * 支持的 stage.type：
 *  points / article / demo / terminal / repo / chart / media / quote / features / flow / code
 */

const C = T.color;
const F = T.font;
const SZ = T.size.stage;
const S = T.spacing;
const R = T.radius;
const D = T.motion.dur;

export type StageProps = {
  spec: any;
  b: any;
  caps: any[];
  /** 当前段内局部帧 */
  f: number;
  /** 当前段总帧数 */
  dur: number;
  fps: number;
  w: number;
  h: number;
};

/** 用字幕关键词定位入场帧（提前 0.08s 进场），找不到则用 fallback */
const cueFrame = (p: StageProps, kw: string | undefined, fallback: number): number => {
  if (!kw) return fallback;
  const k = String(kw).replace(/\s+/g, '');
  const c = p.caps.find((x: any) => String(x.text ?? '').replace(/\s+/g, '').includes(k));
  if (!c) return fallback;
  const fr = Math.round((c.start - p.b.start) * p.fps - 0.08 * p.fps);
  return Math.max(0, Math.min(Math.max(0, p.dur - 16), fr));
};

/**
 * 列表项入场帧：优先跟字幕关键词同步；同时保证
 *  - 首项不晚于 0.6s 进场（内容窗不长时间空着）
 *  - 后续每项最多再等 1.5s（不留半空的洞）
 *  - 顺序递增、不早于前一项
 */
const itemFrames = (p: StageProps, kws: (string | undefined)[], opts: {first?: number; gap?: number; minGap?: number} = {}): number[] => {
  const {first = 18, gap = 45, minGap = 6} = opts;
  const maxAt = Math.max(0, Math.min(Math.round(p.dur * 0.72), p.dur - 16));
  const out: number[] = [];
  kws.forEach((kw, i) => {
    const limit = Math.min(first + i * gap, maxAt);
    const cue = cueFrame(p, kw, 8 + i * 18);
    let v = Math.min(cue, limit);
    if (i > 0) v = Math.max(v, out[i - 1] + minGap);
    out.push(Math.max(0, Math.min(v, maxAt)));
  });
  return out;
};

const SvgTick: React.FC<{size?: number; color?: string}> = ({size = 22, color = C.orangeText}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{display: 'block', flex: '0 0 auto'}}>
    <circle cx="12" cy="12" r="11" fill="none" stroke={color} strokeWidth="2.2" />
    <path d="M7 12.4l3.2 3.2L17 8.8" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* ============================ 1. points — 要点讲解（AI 技术解说型） ============================ */
const PointsStage: React.FC<StageProps> = (p) => {
  const {spec, f} = p;
  const items: any[] = spec.items || [];
  const at = itemFrames(p, items.slice(0, 4).map((it) => it.kw));
  return (
    <div style={{height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: items.length >= 4 ? 14 : 18}}>
      {items.slice(0, 4).map((it, i) => {
        const start = at[i] ?? 8 + i * 18;
        const st = enter(f, {start, dur: D.card, shift: T.motion.shift.item});
        const active = f >= start;
        return (
          <div
            key={i}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 26,
              padding: items.length >= 4 ? '17px 26px' : '28px 32px',
              borderRadius: R.card,
              background: C.sandSoft,
              border: `1px solid ${active ? 'rgba(244,119,50,0.28)' : 'rgba(37,37,37,0.06)'}`,
              ...st,
            }}
          >
            <span
              style={{
                fontFamily: F.brand,
                fontSize: items.length >= 4 ? 30 : 48,
                fontWeight: F.weight.heavy,
                color: C.orangeText,
                width: 58,
                flex: '0 0 auto',
                fontVariantNumeric: 'tabular-nums',
                letterSpacing: '-0.5px',
              }}
            >
              {String(i + 1).padStart(2, '0')}
            </span>
            <div style={{minWidth: 0, flex: 1}}>
              <div
                style={{
                  fontSize: items.length >= 4 ? 28 : 36,
                  fontWeight: F.weight.bold,
                  color: C.ink,
                  lineHeight: 1.3,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                <HighlightText text={String(it.title ?? '')} hl={it.hl} mode="color" />
              </div>
              {it.desc ? (
                <div
                  style={{
                    marginTop: 5,
                    fontSize: items.length >= 4 ? 21 : 24,
                    fontWeight: F.weight.medium,
                    color: C.inkSoft,
                    lineHeight: 1.45,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {it.desc}
                </div>
              ) : null}
            </div>
            {it.tag ? (
              <span
                style={{
                  fontSize: 20,
                  fontWeight: F.weight.bold,
                  color: C.orangeInk,
                  background: C.orangeSoft,
                  padding: '6px 14px',
                  borderRadius: R.pill,
                  flex: '0 0 auto',
                }}
              >
                {it.tag}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};

/* ============================ 2. article — 文章转视频 ============================ */
const ArticleStage: React.FC<StageProps> = (p) => {
  const {spec, f, dur} = p;
  const paras: any[] = spec.paragraphs || [];
  // 当前高亮段落：按 cue 或均分时间推进
  let active = 0;
  paras.forEach((pa, i) => {
    const at = cueFrame(p, pa.kw, Math.round((dur * 0.55 * i) / Math.max(1, paras.length)));
    if (f >= at) active = i;
  });
  return (
    <div style={{height: '100%', display: 'flex', flexDirection: 'column'}}>
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
          <span
            style={{
              fontSize: 18,
              fontWeight: F.weight.bold,
              letterSpacing: '0.08em',
              color: C.orangeInk,
              background: C.orangeSoft,
              borderRadius: 7,
              padding: '5px 11px',
              fontFamily: F.mono,
            }}
          >
            ARTICLE → VIDEO
          </span>
          {spec.source ? (
            <span style={{fontSize: 20, fontWeight: F.weight.medium, color: C.muted}}>{spec.source}</span>
          ) : null}
        </div>
        {spec.meta ? <span style={{fontSize: 19, color: C.warmGray}}>{spec.meta}</span> : null}
      </div>
      <div style={{fontSize: 38, fontWeight: F.weight.heavy, color: C.ink, lineHeight: 1.28, letterSpacing: '-0.01em'}}>
        <HighlightText text={String(spec.title ?? '')} hl={spec.hl} mode="color" />
      </div>
      <div style={{height: 1.5, background: C.line, margin: '16px 0 18px'}} />
      <div style={{display: 'flex', gap: 22, flex: 1, minHeight: 0}}>
        {/* 左侧阅读进度轨道 */}
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 8, width: 14, flex: '0 0 auto'}}>
          {paras.map((_, i) => (
            <React.Fragment key={i}>
              <span
                style={{
                  width: i === active ? 12 : 8,
                  height: i === active ? 12 : 8,
                  borderRadius: '50%',
                  background: i <= active ? C.orange : 'rgba(37,37,37,0.18)',
                  transition: 'none',
                  flex: '0 0 auto',
                }}
              />
              {i < paras.length - 1 ? (
                <span style={{flex: 1, width: 2, background: i < active ? 'rgba(244,119,50,0.45)' : C.line, margin: '6px 0'}} />
              ) : null}
            </React.Fragment>
          ))}
        </div>
        <div style={{flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14, justifyContent: 'center'}}>
          {paras.slice(0, 3).map((pa, i) => {
            const at = cueFrame(p, pa.kw, Math.round((dur * 0.55 * i) / Math.max(1, paras.length)));
            const st = enter(f, {start: at, dur: D.page, shift: 16});
            const isActive = i === active;
            return (
              <div
                key={i}
                style={{
                  position: 'relative',
                  padding: '12px 18px 12px 20px',
                  borderRadius: 14,
                  background: isActive ? 'rgba(232,221,201,0.62)' : 'transparent',
                  ...st,
                }}
              >
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: isActive ? F.weight.semibold : F.weight.regular,
                    color: isActive ? C.ink : C.inkSoft,
                    lineHeight: 1.55,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  <HighlightText text={String(pa.text ?? '')} hl={pa.hl} mode="mark" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================ 3. demo — 软件 / 网页演示 ============================ */
const DemoStage: React.FC<StageProps> = (p) => {
  const {spec, f, dur, w, h} = p;
  const chromeH = 54;
  const zoom = 1 + 0.028 * progress(f, 0, dur, (n) => n);
  const callouts: any[] = spec.callouts || [];
  return (
    <div style={{height: '100%', display: 'flex', flexDirection: 'column', background: '#FFFDF9'}}>
      {/* 浏览器窗口顶栏 */}
      <div
        style={{
          height: chromeH,
          flex: '0 0 auto',
          background: C.sandSoft,
          borderBottom: '1px solid rgba(37,37,37,0.08)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 22px',
          position: 'relative',
        }}
      >
        <div style={{display: 'flex', gap: 9}}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={{width: 12, height: 12, borderRadius: '50%', background: 'rgba(37,37,37,0.18)', display: 'block'}} />
          ))}
        </div>
        <div
          style={{
            position: 'absolute',
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: '58%',
            height: 32,
            padding: '0 22px',
            borderRadius: 12,
            background: 'rgba(255,255,255,0.72)',
            border: '1px solid rgba(37,37,37,0.07)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            fontSize: 18,
            fontWeight: F.weight.medium,
            color: C.muted,
            fontFamily: F.mono,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <span style={{width: 7, height: 7, borderRadius: '50%', background: C.orange, flex: '0 0 auto'}} />
          {spec.url || 'localhost:3000'}
        </div>
        {spec.label ? (
          <span
            style={{
              marginLeft: 'auto',
              fontSize: 17,
              fontWeight: F.weight.bold,
              color: C.orangeInk,
              background: C.orangeSoft,
              borderRadius: 8,
              padding: '4px 11px',
              whiteSpace: 'nowrap',
            }}
          >
            {spec.label}
          </span>
        ) : null}
      </div>
      {/* 截屏区域 */}
      <div style={{position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden', background: spec.imageBg || '#F5F0E6'}}>
        {spec.image ? (
          <Img
            src={staticFile(spec.image)}
            style={{
              width: '100%',
              height: '100%',
              objectFit: spec.fit === 'contain' ? 'contain' : 'cover',
              objectPosition: spec.position || 'top center',
              display: 'block',
              transform: `scale(${zoom.toFixed(4)})`,
              transformOrigin: spec.origin || '50% 0%',
            }}
          />
        ) : (
          <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.muted, fontSize: 24}}>
            {spec.placeholder || '软件界面'}
          </div>
        )}
        {/* 标注气泡 */}
        {callouts.slice(0, 3).map((co, i) => {
          const at = cueFrame(p, co.kw, 14 + i * 16);
          const st = enter(f, {start: at, dur: D.item, shift: 10});
          const pos: React.CSSProperties =
            co.x != null && co.y != null
              ? {left: `${co.x}%`, top: `${co.y}%`}
              : {left: 26, bottom: 26 + i * 54};
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                ...pos,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                background: 'rgba(251,248,241,0.96)',
                borderRadius: R.pill,
                padding: '10px 18px 10px 14px',
                boxShadow: T.shadow.cardLift,
                border: '1px solid rgba(37,37,37,0.08)',
                fontSize: 21,
                fontWeight: F.weight.bold,
                color: C.ink,
                whiteSpace: 'nowrap',
                ...st,
              }}
            >
              <span style={{width: 10, height: 10, borderRadius: '50%', background: C.orange, display: 'block', flex: '0 0 auto'}} />
              {co.text}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ============================ 4. terminal — 终端动画 ============================ */
type TermLine = {text: string; type?: 'cmd' | 'out' | 'ok' | 'dim' | 'comment'; hl?: string};

const TerminalStage: React.FC<StageProps> = (p) => {
  const {spec, f, dur, fps} = p;
  const lines: TermLine[] = spec.lines || [];
  const bodyTop = 54;
  const padX = 34;
  const padY = 26;
  const lineH = 38;
  const fs = SZ.terminal;
  // 逐行时间轴：命令逐字敲出，输出行快速整行出现；预算占本段前 78%
  const budget = Math.max(20, dur * 0.78);
  let cursor = 4;
  const plan = lines.map((ln) => {
    const type = ln.type || (/^\s*(\$|>|❯)/.test(ln.text) ? 'cmd' : 'out');
    const text = type === 'cmd' ? ln.text.replace(/^\s*(\$|>|❯)\s*/, '') : ln.text;
    const len = Math.max(1, text.length);
    const typer = type === 'cmd' ? 1.5 : 0;
    const durLine = type === 'cmd' ? Math.min(30, 5 + Math.ceil(len * typer)) : Math.min(14, 4 + Math.ceil(len * 0.28));
    const at = cursor;
    cursor += type === 'cmd' ? durLine + 5 : durLine + 1;
    return {ln, type, text, at, durLine};
  });
  // 如果行太多超出预算，整体压缩
  const scale = cursor > budget ? budget / cursor : 1;
  const scrollY = Math.max(0, padY + (plan.length - 1) * lineH + 10 - (p.h - bodyTop - padY));
  const visiblePlan = plan.map((x) => ({...x, at: x.at * scale, durLine: Math.max(2, x.durLine * scale)}));
  const blink = Math.floor(f / 10) % 2 === 0;
  const lastAt = visiblePlan.reduce((m, x) => Math.max(m, x.at), 0);
  const cursorLineIdx = (() => {
    let idx = 0;
    visiblePlan.forEach((x, i) => {
      if (f >= x.at) idx = i;
    });
    return idx;
  })();

  return (
    <div style={{height: '100%', background: C.ink, display: 'flex', flexDirection: 'column', fontFamily: F.mono}}>
      {/* 终端标题栏 */}
      <div
        style={{
          height: bodyTop,
          flex: '0 0 auto',
          background: 'rgba(255,255,255,0.04)',
          borderBottom: '1px solid rgba(245,240,230,0.09)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 22px',
          position: 'relative',
        }}
      >
        <div style={{display: 'flex', gap: 9}}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={{width: 12, height: 12, borderRadius: '50%', background: 'rgba(245,240,230,0.22)', display: 'block'}} />
          ))}
        </div>
        <div
          style={{
            position: 'absolute',
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: 18,
            color: 'rgba(245,240,230,0.55)',
            letterSpacing: '0.02em',
            whiteSpace: 'nowrap',
          }}
        >
          {spec.title || '终端'}
        </div>
        {spec.cwd ? (
          <span style={{marginLeft: 'auto', fontSize: 17, color: 'rgba(245,240,230,0.42)'}}>{spec.cwd}</span>
        ) : null}
      </div>
      {/* 终端正文 */}
      <div style={{flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden'}}>
        <div style={{position: 'absolute', left: 0, right: 0, top: 0, padding: `${padY}px ${padX}px`, transform: `translateY(${-scrollY}px)`}}>
          {visiblePlan.map((x, i) => {
            const visible = f >= x.at;
            if (!visible) return null;
            const pr = progress(f, x.at, x.durLine, (n) => n);
            const isCmd = x.type === 'cmd';
            const shown = isCmd ? x.text.slice(0, Math.max(1, Math.round(pr * x.text.length))) : x.text;
            const op = isCmd ? 1 : progress(f, x.at, 6);
            const color =
              x.type === 'ok' ? '#F5F0E6' : x.type === 'dim' ? 'rgba(245,240,230,0.48)' : x.type === 'comment' ? 'rgba(245,240,230,0.42)' : isCmd ? '#FBF8F1' : 'rgba(245,240,230,0.84)';
            const isCursorLine = i === cursorLineIdx || (i === visiblePlan.length - 1 && f >= visiblePlan[visiblePlan.length - 1].at + visiblePlan[visiblePlan.length - 1].durLine);
            return (
              <div key={i} style={{height: lineH, display: 'flex', alignItems: 'center', fontSize: fs, lineHeight: 1, whiteSpace: 'pre', opacity: op}}>
                {isCmd ? <span style={{color: C.orange, marginRight: 14, fontWeight: 700}}>$</span> : <span style={{width: 24, flex: '0 0 auto'}} />}
                <span style={{color}}>
                  {x.type === 'ok' ? <span style={{color: C.orange, marginRight: 10}}>✓</span> : null}
                  <HighlightText text={shown} hl={x.ln.hl} mode="color" color={C.orange} />
                </span>
                {isCursorLine && f >= x.at + x.durLine - 1 ? (
                  <span
                    style={{
                      display: 'inline-block',
                      width: 11,
                      height: fs + 2,
                      marginLeft: 6,
                      background: C.beige,
                      opacity: blink ? 0.9 : 0.15,
                      verticalAlign: 'middle',
                    }}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================ 5. repo — GitHub 项目介绍 ============================ */
const RepoStage: React.FC<StageProps> = (p) => {
  const {spec, f} = p;
  const topics: string[] = spec.topics || [];
  const tree: any[] = spec.tree || [];
  const points: string[] = spec.points || [];
  return (
    <div style={{height: '100%', display: 'flex', gap: 26}}>
      <div style={{flex: '1.25', minWidth: 0, display: 'flex', flexDirection: 'column'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 14}}>
          <svg width="34" height="34" viewBox="0 0 24 24" style={{flex: '0 0 auto'}}>
            <path
              d="M4 5.5A2.5 2.5 0 016.5 3H20v15.5H6.5A2.5 2.5 0 004 21V5.5z"
              fill="none"
              stroke={C.ink}
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <path d="M4 18.5A2.5 2.5 0 016.5 16H20" fill="none" stroke={C.ink} strokeWidth="1.9" />
          </svg>
          <div style={{fontSize: 33, fontWeight: F.weight.bold, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
            <span style={{fontWeight: F.weight.medium}}>{spec.owner || 'fcloop'}</span>
            <span style={{color: C.warmGray, margin: '0 4px'}}>/</span>
            <span style={{color: C.ink, fontWeight: F.weight.heavy}}>{spec.name || 'project'}</span>
          </div>
          {spec.stars ? (
            <span
              style={{
                marginLeft: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 16px',
                borderRadius: 14,
                background: C.sandSoft,
                border: C.border.soft,
                fontSize: 22,
                fontWeight: F.weight.bold,
                color: C.ink,
                flex: '0 0 auto',
              }}
            >
              <span style={{color: C.orangeText, fontSize: 24, lineHeight: 1}}>★</span>
              {spec.stars}
            </span>
          ) : null}
        </div>
        {spec.desc ? (
          <div style={{marginTop: 14, fontSize: 24, lineHeight: 1.5, color: C.inkSoft, fontWeight: F.weight.regular, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>
            {spec.desc}
          </div>
        ) : null}
        {topics.length ? (
          <div style={{display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14}}>
            {topics.slice(0, 5).map((t, i) => (
              <span
                key={i}
                style={{fontSize: 18, fontWeight: F.weight.semibold, color: C.inkSoft, background: C.sandSoft, borderRadius: R.pill, padding: '5px 14px'}}
              >
                {t}
              </span>
            ))}
          </div>
        ) : null}
        <div style={{marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 12}}>
          {points.slice(0, 3).map((pt, i) => {
            const at = cueFrame(p, spec.kw?.[i], 20 + i * 18);
            return (
              <div key={i} style={{display: 'flex', alignItems: 'center', gap: 12, fontSize: 23, fontWeight: F.weight.medium, color: C.ink, ...enter(f, {start: at, dur: D.item, shift: 12})}}>
                <span style={{width: 8, height: 8, borderRadius: '50%', background: C.orange, flex: '0 0 auto'}} />
                <HighlightText text={pt} hl={spec.hl} mode="mark" />
              </div>
            );
          })}
        </div>
        {spec.language ? (
          <div style={{marginTop: 12, display: 'flex', alignItems: 'center', gap: 8, fontSize: 19, color: C.muted}}>
            <span style={{width: 11, height: 11, borderRadius: '50%', background: spec.langColor || C.orange, display: 'block'}} />
            {spec.language}
            {spec.license ? <span style={{color: C.warmGray, marginLeft: 8}}>· {spec.license}</span> : null}
          </div>
        ) : null}
      </div>
      {/* 右侧文件树 */}
      {tree.length ? (
        <div
          style={{
            flex: 1,
            minWidth: 0,
            background: C.sandSoft,
            borderRadius: R.card,
            padding: '20px 22px',
            fontFamily: F.mono,
            fontSize: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            justifyContent: 'center',
            border: '1px solid rgba(37,37,37,0.05)',
          }}
        >
          {tree.slice(0, 9).map((n, i) => {
            const st = staggerEnter(f, i, {start: 10, stagger: 3, dur: 12, shift: 10});
            return (
              <div key={i} style={{display: 'flex', alignItems: 'center', gap: 10, ...st}}>
                <span style={{color: n.dir ? C.orangeText : C.warmGray, fontWeight: 700, width: 18}}>{n.dir ? '▸' : '·'}</span>
                <span style={{color: C.ink, fontWeight: n.dir ? F.weight.bold : F.weight.regular, whiteSpace: 'nowrap'}}>{n.name}</span>
                {n.note ? <span style={{color: C.muted, fontSize: 17, marginLeft: 'auto', whiteSpace: 'nowrap'}}>{n.note}</span> : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

/* ============================ 6. chart — 数据图表 ============================ */
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

const ChartStage: React.FC<StageProps> = (p) => {
  const {spec, f, w, h} = p;
  const data: any[] = spec.data || [];
  const unit = spec.unit || '';
  const max = spec.max ?? Math.max(...data.map((d) => Number(d.value) || 0), 1);
  const variant = spec.variant === 'line' ? 'line' : 'bar';
  const activeIdx = Math.min(data.length - 1, Math.floor((f / Math.max(1, p.dur * 0.62)) * data.length));
  return (
    <div style={{height: '100%', display: 'flex', flexDirection: 'column'}}>
      <div style={{display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 20}}>
        <div style={{fontSize: 30, fontWeight: F.weight.bold, color: C.ink, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
          <HighlightText text={String(spec.title ?? '')} hl={spec.hl} mode="color" />
        </div>
        {spec.note ? <span style={{fontSize: 18, color: C.muted, whiteSpace: 'nowrap'}}>{spec.note}</span> : null}
      </div>
      {spec.subtitle ? <div style={{marginTop: 6, fontSize: 21, color: C.inkSoft, fontWeight: F.weight.medium}}>{spec.subtitle}</div> : null}
      {variant === 'bar' ? (
        <div style={{flex: 1, minHeight: 0, display: 'flex', alignItems: 'stretch', gap: 26, paddingTop: 22, paddingBottom: 6}}>
          {/* Y 轴参考线 */}
          <div style={{position: 'relative', flex: 1, minWidth: 0}}>
            {[0, 0.25, 0.5, 0.75, 1].map((g) => (
              <div key={g} style={{position: 'absolute', left: 0, right: 0, bottom: `${g * 100}%`, height: 1, background: g === 0 ? 'rgba(37,37,37,0.22)' : 'rgba(37,37,37,0.07)'}} />
            ))}
            <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-end', gap: spec.gap ?? 22, padding: '0 12px'}}>
              {data.map((d, i) => {
                const val = Number(d.value) || 0;
                const ratio = Math.max(0, Math.min(1, val / max));
                const at = 8 + i * 4;
                const pr = progress(f, at, D.chart);
                const hPct = ratio * pr * 88; // 留出上方数值空间
                const hl = !!d.hl || i === activeIdx;
                return (
                  <div key={i} style={{flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', minWidth: 0}}>
                    <div
                      style={{
                        fontSize: 24,
                        fontWeight: F.weight.bold,
                        color: hl ? C.orangeText : C.ink,
                        marginBottom: 8,
                        fontVariantNumeric: 'tabular-nums',
                        opacity: pr,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {fmt(val * pr)}
                      <span style={{fontSize: 17, fontWeight: F.weight.semibold, marginLeft: 2}}>{unit}</span>
                    </div>
                    <div
                      style={{
                        width: '62%',
                        maxWidth: 86,
                        height: `${hPct}%`,
                        minHeight: 4,
                        borderRadius: '10px 10px 4px 4px',
                        background: hl ? C.orange : 'rgba(37,37,37,0.78)',
                      }}
                    />
                    <div style={{height: 38, display: 'flex', alignItems: 'center', fontSize: 21, fontWeight: hl ? F.weight.bold : F.weight.medium, color: hl ? C.ink : C.inkSoft, whiteSpace: 'nowrap'}}>
                      {d.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <LineChart spec={spec} f={f} w={w} h={h} />
      )}
    </div>
  );
};

const LineChart: React.FC<{spec: any; f: number; w: number; h: number}> = ({spec, f}) => {
  const data: any[] = spec.data || [];
  const unit = spec.unit || '';
  const max = spec.max ?? Math.max(...data.map((d) => Number(d.value) || 0), 1);
  const padL = 20;
  const padR = 20;
  const padT = 34;
  const padB = 42;
  const vw = 920;
  const vh = 320;
  const n = Math.max(1, data.length - 1);
  const pts = data.map((d, i) => {
    const x = padL + (i / n) * (vw - padL - padR);
    const y = padT + (1 - (Number(d.value) || 0) / max) * (vh - padT - padB);
    return {x, y, d, i};
  });
  const path = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
  const totalLen = 1200;
  const pr = progress(f, 6, D.chart * 1.5);
  return (
    <div style={{flex: 1, minHeight: 0, position: 'relative', marginTop: 12}}>
      <svg viewBox={`0 0 ${vw} ${vh}`} style={{width: '100%', height: '100%', display: 'block', overflow: 'visible'}}>
        {[0, 0.5, 1].map((g) => (
          <line key={g} x1={padL} x2={vw - padR} y1={padT + g * (vh - padT - padB)} y2={padT + g * (vh - padT - padB)} stroke="rgba(37,37,37,0.10)" strokeWidth="1.5" />
        ))}
        <path d={path} fill="none" stroke={C.ink} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={totalLen} strokeDashoffset={totalLen * (1 - pr)} />
        {pts.map((pt) => {
          const show = pr >= pt.i / Math.max(1, pts.length - 1) - 0.02;
          const hl = pt.d.hl || pt.i === pts.length - 1;
          return (
            <g key={pt.i} opacity={show ? 1 : 0}>
              <circle cx={pt.x} cy={pt.y} r={hl ? 10 : 7} fill={hl ? C.orange : C.surface} stroke={hl ? C.orange : C.ink} strokeWidth="4" />
              <text x={pt.x} y={pt.y - 22} textAnchor="middle" fontSize="22" fontWeight="700" fill={hl ? C.orangeText : C.ink} fontFamily={F.sans}>
                {fmt(Number(pt.d.value))}
                {unit}
              </text>
              <text x={pt.x} y={vh - 10} textAnchor="middle" fontSize="21" fontWeight="600" fill={C.inkSoft} fontFamily={F.sans}>
                {pt.d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* ============================ 7. media — 图片 / 案例展示 ============================ */
const MediaStage: React.FC<StageProps> = (p) => {
  const {spec, f, dur, w, h} = p;
  if (spec.portrait) {
    // 竖屏素材：手机比例卡片 + 侧边说明，不强行压扁进 4:3
    const ph = h - 2 * 34;
    const pw = Math.round((ph * 9) / 16);
    return (
      <div style={{height: '100%', display: 'flex', alignItems: 'center', gap: 42, padding: '0 40px'}}>
        <div
          style={{
            width: pw,
            height: ph,
            borderRadius: 24,
            overflow: 'hidden',
            flex: '0 0 auto',
            background: C.sandSoft,
            boxShadow: T.shadow.cardLift,
            border: '1px solid rgba(37,37,37,0.08)',
            ...enter(f, {start: 2, dur: D.stage, shift: 22}),
          }}
        >
          {spec.video ? (
            <Loop durationInFrames={Math.max(1, Math.round(Number(spec.videoFrames) || dur))} layout="none">
              <OffthreadVideo src={staticFile(spec.video)} muted style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block', transform: `scale(${(1 + 0.02 * progress(f, 0, dur, (n) => n)).toFixed(4)})`}} />
            </Loop>
          ) : spec.image ? (
            <Img src={staticFile(spec.image)} style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block', transform: `scale(${(1 + 0.02 * progress(f, 0, dur, (n) => n)).toFixed(4)})`}} />
          ) : null}
        </div>
        <div style={{flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
          {spec.tag ? (
            <div style={{display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14}}>
              <span style={{width: 8, height: 8, borderRadius: '50%', background: C.orange}} />
              <span style={{fontSize: 21, fontWeight: F.weight.bold, color: C.orangeInk, letterSpacing: '0.04em'}}>{spec.tag}</span>
            </div>
          ) : null}
          {spec.title ? (
            <div style={{fontSize: 38, fontWeight: F.weight.heavy, color: C.ink, lineHeight: 1.3}}>
              <HighlightText text={String(spec.title)} hl={spec.hl} mode="color" />
            </div>
          ) : null}
          <div style={{display: 'flex', flexDirection: 'column', gap: 12, marginTop: 22}}>
            {(spec.items || []).slice(0, 4).map((it: any, i: number) => (
              <div key={i} style={{display: 'flex', alignItems: 'flex-start', gap: 12, fontSize: 24, fontWeight: F.weight.medium, color: C.inkSoft, lineHeight: 1.45, ...staggerEnter(f, i, {start: 14, stagger: 5, shift: 12})}}>
                <span style={{width: 7, height: 7, borderRadius: '50%', background: C.orange, marginTop: 13, flex: '0 0 auto'}} />
                <span>{it}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }
  // 横屏素材：满窗展示 + 底部信息条
  const zoom = 1 + 0.03 * progress(f, 0, dur, (n) => n);
  return (
    <div style={{position: 'relative', height: '100%', background: spec.imageBg || '#EFE6D6', overflow: 'hidden'}}>
      {spec.video ? (
        <Loop durationInFrames={Math.max(1, Math.round(Number(spec.videoFrames) || dur))} layout="none">
          <OffthreadVideo
            src={staticFile(spec.video)}
            muted
            style={{
              width: '100%',
              height: '100%',
              objectFit: spec.fit === 'contain' ? 'contain' : 'cover',
              objectPosition: spec.position || 'center',
              display: 'block',
              transform: `scale(${zoom.toFixed(4)})`,
            }}
          />
        </Loop>
      ) : spec.image ? (
        <Img
          src={staticFile(spec.image)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: spec.fit === 'contain' ? 'contain' : 'cover',
            objectPosition: spec.position || 'center',
            display: 'block',
            transform: `scale(${zoom.toFixed(4)})`,
          }}
        />
      ) : null}
      {spec.title || spec.tag ? (
        <div
          style={{
            position: 'absolute',
            left: 26,
            ...(spec.chipPos === 'top' ? {top: 26} : {bottom: 26}),
            maxWidth: '78%',
            background: 'rgba(251,248,241,0.95)',
            borderRadius: R.card,
            padding: '16px 24px',
            boxShadow: T.shadow.cardLift,
            border: '1px solid rgba(37,37,37,0.07)',
            ...enter(f, {start: 10, dur: D.card, shift: 16}),
          }}
        >
          {spec.tag ? <div style={{fontSize: 18, fontWeight: F.weight.bold, color: C.orangeInk, letterSpacing: '0.04em', marginBottom: 4}}>{spec.tag}</div> : null}
          {spec.title ? (
            <div style={{fontSize: 29, fontWeight: F.weight.bold, color: C.ink, lineHeight: 1.35}}>
              <HighlightText text={String(spec.title)} hl={spec.hl} mode="color" />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

/* ============================ 8. quote — 观点表达 ============================ */
const QuoteStage: React.FC<StageProps> = (p) => {
  const {spec, f} = p;
  const text = String(spec.text ?? '');
  const len = text.replace(/\s+/g, '').length;
  const fs = len <= 22 ? 47 : len <= 36 ? 41 : 35;
  return (
    <div style={{height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 34px'}}>
      <div style={{fontFamily: F.brand, fontSize: 92, lineHeight: 0.8, color: C.orange, fontWeight: F.weight.heavy, height: 58, ...enter(f, {start: 0, dur: D.card, shift: 10})}}>“</div>
      <div
        style={{
          fontSize: fs,
          fontWeight: F.weight.bold,
          lineHeight: 1.5,
          color: C.ink,
          letterSpacing: '0.005em',
          ...enter(f, {start: 5, dur: D.title, shift: 20}),
        }}
      >
        <HighlightText text={text} hl={spec.hl} mode="mark" />
      </div>
      {spec.author ? (
        <div style={{display: 'flex', alignItems: 'center', gap: 14, marginTop: 26, ...enter(f, {start: 16, dur: D.card, shift: 12})}}>
          <span style={{width: 38, height: 4, borderRadius: 2, background: C.orange, display: 'block'}} />
          <span style={{fontSize: 24, fontWeight: F.weight.bold, color: C.ink}}>{spec.author}</span>
          {spec.role ? <span style={{fontSize: 22, fontWeight: F.weight.medium, color: C.muted}}>{spec.role}</span> : null}
        </div>
      ) : null}
    </div>
  );
};

/* ============================ 9. features — 产品功能介绍 ============================ */
const FeaturesStage: React.FC<StageProps> = (p) => {
  const {spec, f} = p;
  const items: any[] = spec.items || [];
  const cols = items.length <= 3 ? items.length : 2;
  const ats = itemFrames(p, items.slice(0, 4).map((it) => it.kw), {first: 14, gap: 40});
  return (
    <div style={{height: '100%', display: 'flex', flexDirection: 'column'}}>
      <div style={{display: 'flex', alignItems: 'baseline', gap: 16, marginBottom: 20}}>
        {spec.product ? (
          <span style={{display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 20, fontWeight: F.weight.bold, color: C.orangeInk, background: C.orangeSoft, padding: '5px 13px', borderRadius: R.pill, flex: '0 0 auto'}}>
            <span style={{width: 7, height: 7, borderRadius: '50%', background: C.orange}} />
            {spec.product}
          </span>
        ) : null}
        <div style={{fontSize: 31, fontWeight: F.weight.heavy, color: C.ink, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
          <HighlightText text={String(spec.title ?? '')} hl={spec.hl} mode="color" />
        </div>
      </div>
      <div style={{flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, cols)}, minmax(0, 1fr))`, gap: 14, alignContent: 'stretch'}}>
        {items.slice(0, 4).map((it, i) => {
          const at = ats[i] ?? 12 + i * 12;
          const st = enter(f, {start: at, dur: D.card, shift: 18});
          return (
            <div
              key={i}
              style={{
                background: C.sandSoft,
                borderRadius: R.card,
                // 4:3 内容窗较高：卡片撑满，内容靠上，右下放极淡序号压住留白
                padding: items.length <= 3 ? (cols >= 3 ? '40px 24px 32px' : '34px 30px') : '22px 24px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-start',
                gap: 10,
                border: '1px solid rgba(37,37,37,0.05)',
                minHeight: 0,
                position: 'relative',
                overflow: 'hidden',
                ...st,
              }}
            >
              <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
                <SvgTick size={items.length <= 3 ? 30 : 24} />
                <span style={{fontSize: items.length <= 3 ? 30 : 25, fontWeight: F.weight.bold, color: C.ink, lineHeight: 1.25}}>
                  <HighlightText text={String(it.title ?? '')} hl={it.hl} mode="color" />
                </span>
              </div>
              {it.desc ? (
                <div style={{fontSize: items.length <= 3 ? (cols >= 3 ? 20 : 23) : 20, fontWeight: F.weight.medium, color: C.inkSoft, lineHeight: 1.5, paddingLeft: cols >= 3 ? 0 : items.length <= 3 ? 42 : 36}}>
                  {it.desc}
                </div>
              ) : null}
              <div
                style={{
                  position: 'absolute',
                  right: 18,
                  bottom: -14,
                  fontFamily: F.brand,
                  fontSize: items.length <= 3 ? 96 : 64,
                  fontWeight: F.weight.heavy,
                  lineHeight: 1,
                  color: 'rgba(37,37,37,0.07)',
                  fontVariantNumeric: 'tabular-nums',
                  letterSpacing: '-2px',
                  pointerEvents: 'none',
                }}
              >
                {String(i + 1).padStart(2, '0')}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ============================ 10. flow — 流程 / 步骤 ============================ */
const FlowStage: React.FC<StageProps> = (p) => {
  const {spec, f, dur} = p;
  const steps: any[] = spec.steps || [];
  const n = Math.max(1, steps.length);
  const t = progress(f, 6, dur * 0.68, (x) => x);
  const active = Math.min(n - 1, Math.floor(t * n));
  return (
    <div style={{height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
      {spec.title ? (
        <div style={{fontSize: 32, fontWeight: F.weight.bold, color: C.ink, marginBottom: 34, textAlign: 'center'}}>
          <HighlightText text={String(spec.title)} hl={spec.hl} mode="color" />
        </div>
      ) : null}
      <div style={{position: 'relative', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between'}}>
        {/* 连接线 */}
        <div style={{position: 'absolute', left: '8%', right: '8%', top: 27, height: 3, background: C.line, borderRadius: 2}} />
        <div style={{position: 'absolute', left: '8%', top: 27, height: 3, background: C.orange, borderRadius: 2, width: `${72 * Math.min(1, (active + 0.5) / n)}%`}} />
        {steps.map((s, i) => {
          const on = i <= active;
          const pr = progress(f, 6 + (dur * 0.68 * i) / n, 10);
          return (
            <div key={i} style={{flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '0 8px', opacity: 0.35 + 0.65 * pr}}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: '50%',
                  background: on ? C.orange : C.sandSoft,
                  color: on ? C.onOrange : C.muted,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 25,
                  fontWeight: F.weight.heavy,
                  border: on ? 'none' : '2px solid rgba(37,37,37,0.10)',
                  fontFamily: F.brand,
                }}
              >
                {i + 1}
              </div>
              <div style={{fontSize: 27, fontWeight: F.weight.bold, color: C.ink, textAlign: 'center', lineHeight: 1.3}}>
                <HighlightText text={String(s.title ?? '')} hl={s.hl} mode="color" />
              </div>
              {s.desc ? <div style={{fontSize: 20, fontWeight: F.weight.medium, color: C.inkSoft, textAlign: 'center', lineHeight: 1.45}}>{s.desc}</div> : null}
            </div>
          );
        })}
      </div>
      {spec.note ? <div style={{marginTop: 34, textAlign: 'center', fontSize: 22, fontWeight: F.weight.medium, color: C.muted}}>{spec.note}</div> : null}
    </div>
  );
};

/* ============================ 11. code — 代码片段 ============================ */
const CodeStage: React.FC<StageProps> = (p) => {
  const {spec, f} = p;
  const lines: string[] = spec.lines || [];
  const hlLines: number[] = spec.hlLines || [];
  return (
    <div style={{height: '100%', background: C.ink, display: 'flex', flexDirection: 'column', fontFamily: F.mono}}>
      <div
        style={{
          height: 50,
          flex: '0 0 auto',
          padding: '0 26px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid rgba(245,240,230,0.09)',
          background: 'rgba(255,255,255,0.04)',
        }}
      >
        <span style={{fontSize: 19, color: 'rgba(245,240,230,0.72)'}}>{spec.filename || 'code'}</span>
        {spec.lang ? <span style={{fontSize: 16, color: C.orange, letterSpacing: '0.06em'}}>{String(spec.lang).toUpperCase()}</span> : null}
      </div>
      <div style={{flex: 1, padding: '22px 26px', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
        {lines.slice(0, 12).map((ln, i) => {
          const at = 4 + i * 4;
          const isHl = hlLines.includes(i + 1);
          const isComment = /^\s*(\/\/|#)/.test(ln);
          return (
            <div
              key={i}
              style={{
                display: 'flex',
                alignItems: 'center',
                height: lines.length > 10 ? 31 : 35,
                fontSize: lines.length > 10 ? 19 : 21,
                lineHeight: 1,
                whiteSpace: 'pre',
                borderRadius: 6,
                background: isHl ? 'rgba(244,119,50,0.14)' : 'transparent',
                borderLeft: isHl ? `4px solid ${C.orange}` : '4px solid transparent',
                paddingLeft: 10,
                ...enter(f, {start: at, dur: 10, shift: 8}),
              }}
            >
              <span style={{width: 42, flex: '0 0 auto', color: 'rgba(245,240,230,0.32)', textAlign: 'right', marginRight: 20}}>{i + 1}</span>
              <span style={{color: isComment ? 'rgba(245,240,230,0.45)' : isHl ? '#FBF8F1' : 'rgba(245,240,230,0.86)'}}>
                <HighlightText text={ln} hl={spec.hl} mode="color" color={C.orange} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ============================ 注册表 ============================ */
export const STAGE_REGISTRY: Record<string, React.FC<StageProps>> = {
  points: PointsStage,
  article: ArticleStage,
  demo: DemoStage,
  terminal: TerminalStage,
  repo: RepoStage,
  chart: ChartStage,
  media: MediaStage,
  quote: QuoteStage,
  features: FeaturesStage,
  flow: FlowStage,
  code: CodeStage,
};

export const FCLoopStageContent: React.FC<StageProps> = (p) => {
  const Comp = STAGE_REGISTRY[p.spec?.type] || STAGE_REGISTRY.points;
  return <Comp {...p} />;
};
