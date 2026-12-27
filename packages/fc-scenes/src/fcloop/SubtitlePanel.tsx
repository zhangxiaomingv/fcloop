import React from 'react';
import {useCurrentFrame} from 'remotion';
import {T, alpha, getStageRect} from './theme.config';
import {enter, progress} from './anim';

/**
 * SubtitlePanel — 字幕面板（紧贴 4:3 内容窗口底边，与其拼成一个连续模块）
 * 位置不是独立的 bottom 值：top = 内容窗口底边（getStageRect().bottom），左右与内容窗口同边同宽；
 * 行数变化只向下延伸，面板底边始终停在安全区内（1 行 ≈1523，2 行 ≈1540，距屏底 ≥380px），
 * 避开抖音 / 视频号底部 UI；正文右侧留出 padRight，避开右侧互动按钮列。
 * 浅沙底面板；每屏 1–2 行大字幕；正文深墨、关键词品牌橙（浅橙底），逐字随语音点亮。
 */
export type SubtitlePanelProps = {
  beat: any;
  /** 当前段的 captions（绝对时间） */
  caps: any[];
  fps: number;
  durFrames: number;
  beatIndex: number;
};

type CapChar = {c: string; s?: number; e?: number; hl?: boolean};

const pad2 = (n: number) => String(n).padStart(2, '0');

export const SubtitlePanel: React.FC<SubtitlePanelProps> = ({beat, caps, fps}) => {
  const f = useCurrentFrame();
  const L = T.layout.subtitle;
  const rect = getStageRect();
  const SZ = T.size;
  const motion = T.motion;
  const C = T.color;

  const tAbs = beat.start + f / fps;
  const list: any[] = Array.isArray(caps) ? caps : [];
  // 当前字幕：取最后一条已开始的；段内间隙保留上一条，避免空白闪动
  let cur: any = null;
  for (const c of list) {
    if (tAbs >= c.start - 0.02) cur = c;
  }
  if (!cur && list.length) cur = list[0];

  const panelEnter = enter(f, {start: beat.start === 0 ? 2 : 0, dur: motion.dur.subtitle, shift: motion.shift.subtitle});
  const rawText = cur ? String(cur.text ?? '') : String(beat.text ?? '');
  const chars: CapChar[] =
    cur && Array.isArray(cur.chars) && cur.chars.length
      ? cur.chars
      : [...rawText].map((ch) => ({c: ch}));
  const breaks: number[] = (cur && cur.breakAt) || [];

  // 按 breakAt 分行
  const lines: CapChar[][] = [];
  let acc: CapChar[] = [];
  chars.forEach((ch, i) => {
    if (breaks.includes(i) && acc.length) {
      lines.push(acc);
      acc = [];
    }
    acc.push(ch);
  });
  if (acc.length) lines.push(acc);
  if (!lines.length) lines.push([]);

  const lineLen = (ln: CapChar[]) => ln.reduce((a, ch) => a + (ch.c.charCodeAt(0) > 255 ? 1 : 0.56), 0);
  const maxLineUnits = Math.max(1, ...lines.map(lineLen));
  const tierPx = (SZ.subtitle.find((s) => maxLineUnits <= s.max + 0.3) || SZ.subtitle[SZ.subtitle.length - 1]).px;
  // 可用文字宽度由面板配置推导：字号同时受行宽约束，永不溢出面板
  const availW = rect.w - L.padLeft - L.padRight - L.accentW - 22;
  const fs = Math.max(36, Math.min(tierPx, Math.floor(availW / maxLineUnits)));

  const lf = cur ? Math.max(0, (tAbs - cur.start) * fps) : f;
  const capP = progress(lf, 0, motion.dur.caption);
  const capY = (1 - capP) * 8;

  return (
    <div
      style={{
        position: 'absolute',
        // 跟随内容窗口：同左、同宽、上边缘 = 内容窗口底边（无间隙）
        left: rect.x,
        top: rect.bottom,
        width: rect.w,
        minHeight: L.minH,
        boxSizing: 'border-box',
        // 上平边接内容窗口、下圆角收尾，与 stage 拼成一个连体模块
        borderRadius: `0 0 ${L.radius}px ${L.radius}px`,
        background: C.sandSoft,
        boxShadow: T.shadow.panel,
        border: `1px solid ${alpha(C.ink, 0.05)}`,
        padding: `${L.padTop}px ${L.padRight}px ${L.padBottom}px ${L.padLeft}px`,
        display: 'flex',
        alignItems: 'center',
        gap: 22,
        opacity: panelEnter.opacity as number,
        transform: panelEnter.transform as string,
      }}
    >
      {/* 左侧橙色识别条 */}
      <span
        style={{
          width: L.accentW,
          height: L.accentH,
          borderRadius: 4,
          background: C.orange,
          flex: '0 0 auto',
          alignSelf: 'flex-start',
          marginTop: 4,
          opacity: capP,
        }}
      />
      <div
        style={{
          flex: 1,
          minWidth: 0,
          fontFamily: T.font.sans,
          fontSize: fs,
          fontWeight: T.font.weight.bold,
          lineHeight: SZ.subtitleLineHeight,
          letterSpacing: '0.01em',
          color: C.ink,
          opacity: capP,
          transform: `translateY(${capY.toFixed(2)}px)`,
        }}
      >
        {lines.map((ln, li) => (
          <div key={li} style={{whiteSpace: 'nowrap'}}>
            {ln.map((ch, ci) => {
              const spoken = ch.s == null ? true : tAbs >= ch.s - 0.03;
              const chStyle: React.CSSProperties = {
                opacity: spoken ? 1 : 0.16,
                color: ch.hl ? C.orangeInk : C.ink,
              };
              if (ch.hl) {
                return (
                  <span
                    key={ci}
                    style={{
                      ...chStyle,
                      background: spoken ? C.orangeSoft : 'transparent',
                      borderRadius: 8,
                      padding: '0 0.06em',
                      boxDecorationBreak: 'clone',
                      WebkitBoxDecorationBreak: 'clone',
                    }}
                  >
                    {ch.c}
                  </span>
                );
              }
              return (
                <span key={ci} style={chStyle}>
                  {ch.c}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {/* 右下角极小段落计数，弱存在感 */}
      <div
        style={{
          position: 'absolute',
          right: L.padRight - 14, // 收进右侧留白内，不落入互动按钮列
          bottom: 18,
          fontFamily: T.font.brand,
          fontSize: 17,
          fontWeight: T.font.weight.bold,
          color: alpha(C.ink, 0.22),
          letterSpacing: '0.04em',
          fontVariantNumeric: 'tabular-nums',
          opacity: capP,
        }}
      >
        {pad2((beat.n ?? 1) as number)}
      </div>
    </div>
  );
};
