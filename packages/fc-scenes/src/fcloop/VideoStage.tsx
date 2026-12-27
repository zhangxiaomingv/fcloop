import React from 'react';
import {useCurrentFrame} from 'remotion';
import {T} from './theme.config';
import {enter} from './anim';
import {FCLoopStageContent} from './stages';

/**
 * VideoStage — 中部 4:3 内容窗口
 * 固定 1008×756（严格 4:3），上圆角 30、下平边直接接字幕面板（见 SubtitlePanel / getStageRect），
 * 极浅描边 + 柔和阴影，不遮挡内容。
 * 内部按 stage.type 渲染不同内容场景；每段切换时只做淡入 + 轻微上移/推近。
 */
export type VideoStageProps = {
  spec: any;
  b: any;
  caps: any[];
  /** 当前段总帧数 */
  dur: number;
  fps: number;
  beatIndex: number;
};

const BLEED = new Set(['terminal', 'demo', 'media', 'code']);

export const VideoStage: React.FC<VideoStageProps> = ({spec, b, caps, dur, fps, beatIndex}) => {
  const f = useCurrentFrame();
  const {x, y, w, h, radius} = T.layout.stage;
  const C = T.color;
  const S = T.spacing;
  const type = spec?.type || 'points';
  const bleed = BLEED.has(type);
  const st = enter(f, {
    start: beatIndex === 0 ? 4 : 1,
    dur: T.motion.dur.stage,
    shift: T.motion.shift.stage,
    scaleFrom: T.motion.stageScaleFrom,
  });
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        // 上圆角、下平边：底边与字幕面板无缝拼接成一个连续模块
        borderRadius: `${radius}px ${radius}px 0 0`,
        overflow: 'hidden',
        background: spec?.bg || C.surface,
        border: T.border.hairline,
        boxShadow: T.shadow.stage,
        boxSizing: 'border-box',
        ...st,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          boxSizing: 'border-box',
          padding: bleed ? 0 : S.stagePad,
          overflow: 'hidden',
          fontFamily: T.font.sans,
        }}
      >
        <FCLoopStageContent spec={{...spec, type}} b={b} caps={caps} f={f} dur={dur} fps={fps} w={w} h={h} />
      </div>
    </div>
  );
};
