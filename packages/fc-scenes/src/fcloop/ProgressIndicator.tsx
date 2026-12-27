import React from 'react';
import {T} from './theme.config';

/**
 * ProgressIndicator — 分段进度条（中部内容区底部）
 * 已完成段落：墨色低饱和；当前段落：品牌橙随讲述推进；未到段落：浅底槽。
 * 橙色只做小面积进度提示，不铺满画面。
 */
export type ProgressIndicatorProps = {
  beatIndex: number;
  beatCount: number;
  /** 当前段内进度 0–1 */
  beatProgress: number;
};

export const ProgressIndicator: React.FC<ProgressIndicatorProps> = ({beatIndex, beatCount, beatProgress}) => {
  const {x, y, w, h, gap, radius} = T.layout.progress;
  const C = T.color;
  const n = Math.max(1, beatCount);
  const segW = (w - gap * (n - 1)) / n;
  const cur = Math.max(0, Math.min(1, beatProgress));
  return (
    <div style={{position: 'absolute', left: x, top: y, width: w, height: h, display: 'flex', gap}}>
      {Array.from({length: n}).map((_, i) => {
        const fill = i < beatIndex ? 1 : i === beatIndex ? cur : 0;
        return (
          <div
            key={i}
            style={{
              width: segW,
              height: h,
              borderRadius: radius,
              background: C.track,
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: `${fill * 100}%`,
                borderRadius: radius,
                background: i === beatIndex ? C.orange : C.done,
              }}
            />
          </div>
        );
      })}
    </div>
  );
};

/**
 * StageMetaRow — 内容窗口上方的一行小信息
 * 左：本节标签（栏目 / 小节）；右：段落计数 01 / 05。
 */
export const StageMetaRow: React.FC<{label?: string; beatIndex: number; beatCount: number}> = ({label, beatIndex, beatCount}) => {
  const {x, y, w, h} = T.layout.stageMeta;
  const C = T.color;
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontFamily: T.font.sans,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: 12, minWidth: 0}}>
        <span style={{width: 5, height: 24, borderRadius: 3, background: C.orange, display: 'inline-block', flex: '0 0 auto'}} />
        <span
          style={{
            fontSize: T.size.stageMeta,
            fontWeight: T.font.weight.bold,
            color: C.inkSoft,
            letterSpacing: '0.01em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {label || ''}
        </span>
      </div>
      <div style={{display: 'flex', alignItems: 'baseline', gap: 8, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap'}}>
        <span style={{fontSize: T.size.stageMeta, fontWeight: T.font.weight.bold, color: C.ink}}>{pad(beatIndex + 1)}</span>
        <span style={{fontSize: T.size.stageMeta, fontWeight: T.font.weight.medium, color: C.warmGray}}>/</span>
        <span style={{fontSize: T.size.stageMeta, fontWeight: T.font.weight.medium, color: C.muted}}>{pad(beatCount)}</span>
      </div>
    </div>
  );
};
