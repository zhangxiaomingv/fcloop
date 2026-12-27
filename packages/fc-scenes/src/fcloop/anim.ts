import type {CSSProperties} from 'react';
import {Easing, interpolate} from 'remotion';
import {CLAMP_OPT, T} from './theme.config';

/** 统一缓动：ease-out（快起慢收），fcloop 全系统不做回弹 */
export const easeOut = Easing.bezier(...T.motion.easeOut);
export const easeInOut = Easing.bezier(...T.motion.easeInOut);

/** 0→1 的缓动进度：从 start 帧开始，持续 dur 帧 */
export const progress = (f: number, start: number, dur: number, ease: (n: number) => number = easeOut): number =>
  interpolate(f, [start, start + Math.max(1, dur)], [0, 1], {...CLAMP_OPT, easing: ease});

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** 标准入场样式：淡入 + 轻微上移（不做弹跳） */
export const enter = (f: number, opts: {start?: number; dur?: number; shift?: number; scaleFrom?: number} = {}): CSSProperties => {
  const {start = 0, dur = T.motion.dur.item, shift = T.motion.shift.item, scaleFrom} = opts;
  const p = progress(f, start, dur);
  const y = (1 - p) * shift;
  const scale = scaleFrom == null ? 1 : scaleFrom + (1 - scaleFrom) * p;
  return {
    opacity: p,
    transform: `translateY(${y.toFixed(2)}px)${scale !== 1 ? ` scale(${scale.toFixed(4)})` : ''}`,
  };
};

/** 卡片交错入场：第 i 项延迟 i*stagger 帧 */
export const staggerEnter = (f: number, i: number, opts: {start?: number; dur?: number; shift?: number; stagger?: number; scaleFrom?: number} = {}): CSSProperties => {
  const {start = 6, stagger = T.motion.stagger.item, ...rest} = opts;
  return enter(f, {start: start + i * stagger, ...rest});
};

export {clamp01};
