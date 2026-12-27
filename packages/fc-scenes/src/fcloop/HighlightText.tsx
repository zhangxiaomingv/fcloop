import React from 'react';
import {T} from './theme.config';

/**
 * HighlightText — 关键词高亮
 * 把文本中命中的关键词渲染成品牌橙（标题用纯色；字幕用浅橙底 + 深橙字，保证对比度）。
 * 关键词来自文案配置（props.hl / 字幕 chars[].hl），不靠组件猜。
 */
export type HighlightTextProps = {
  text: string;
  /** 一个或多个关键词（大小写不敏感，按长度优先匹配） */
  hl?: string | string[];
  /** color：只变橙色（标题）；mark：浅橙底高亮块（字幕 / 正文） */
  mode?: 'color' | 'mark';
  /** 覆盖颜色（如深色终端里用亮一点的橙） */
  color?: string;
  style?: React.CSSProperties;
  hlStyle?: React.CSSProperties;
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function splitHighlight(text: string, hl?: string | string[]): {t: string; hit: boolean}[] {
  const words = (Array.isArray(hl) ? hl : hl ? [hl] : [])
    .map((w) => String(w ?? '').trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (!text || !words.length) return [{t: text || '', hit: false}];
  const re = new RegExp(`(${words.map(escapeRe).join('|')})`, 'gi');
  const out: {t: string; hit: boolean}[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({t: text.slice(last, m.index), hit: false});
    out.push({t: m[0], hit: true});
    last = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex++;
  }
  if (last < text.length) out.push({t: text.slice(last), hit: false});
  return out;
}

export const HighlightText: React.FC<HighlightTextProps> = ({text, hl, mode = 'color', color, style, hlStyle}) => {
  const parts = splitHighlight(String(text ?? ''), hl);
  const isMark = mode === 'mark';
  const hitColor = color || (isMark ? T.color.orangeInk : T.color.orangeText);
  const markBase: React.CSSProperties = isMark
    ? {
        color: hitColor,
        background: T.color.orangeSoft,
        borderRadius: 8,
        padding: '0 0.08em',
        boxDecorationBreak: 'clone',
        WebkitBoxDecorationBreak: 'clone',
      }
    : {color: hitColor};
  return (
    <span style={style}>
      {parts.map((p, i) =>
        p.hit ? (
          <span key={i} style={{...markBase, ...hlStyle}}>
            {p.t}
          </span>
        ) : (
          <React.Fragment key={i}>{p.t}</React.Fragment>
        ),
      )}
    </span>
  );
};
