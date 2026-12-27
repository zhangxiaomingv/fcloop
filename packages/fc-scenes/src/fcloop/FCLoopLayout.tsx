import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {T, alpha} from './theme.config';
import {BrandHeader} from './BrandHeader';
import {VideoStage} from './VideoStage';
import {SubtitlePanel} from './SubtitlePanel';
import {ProgressIndicator, StageMetaRow} from './ProgressIndicator';
import {BrandOutro} from './BrandOutro';

/**
 * FCLoopLayout — fcloop 竖屏三段式版式（1080×1920）
 *   顶部：品牌行 + 动态标题 + 小节信息行 + 分段进度条
 *   中部：4:3 内容窗口（最大主角）
 *   字幕：紧贴内容窗口底边，与内容窗口同宽拼接成连续模块（位置由 getStageRect().bottom 推导）
 *   底部其余空间留作平台 UI 安全区（抖音 / 视频号底部与右侧按钮）
 * 外层由 FCLoopVideo 按 beat 切成 Sequence 驱动；每段只重排本段内容。
 */
export type FCLoopLayoutProps = {
  data: any;
  beat: any;
  beatIndex: number;
  beatCount: number;
  /** 本段 captions（只含本段） */
  caps: any[];
  /** 本段总帧数 */
  durFrames: number;
  fps: number;
};

export const isOutroBeat = (beat: any): boolean => {
  const p = beat?.props || {};
  return p.outro === true || p.type === 'outro' || p.stage?.type === 'outro';
};

export const FCLoopLayout: React.FC<FCLoopLayoutProps> = ({data, beat, beatIndex, beatCount, caps, durFrames, fps}) => {
  const f = useCurrentFrame();
  const meta = data?.meta || {};
  const p = beat?.props || {};

  if (isOutroBeat(beat)) {
    return <BrandOutro disclosure={meta.disclosure} />;
  }

  const beatProgress = Math.max(0, Math.min(1, f / Math.max(1, durFrames)));
  const category = p.category || meta.category || '';
  const title = p.title || meta.title || '';
  const hl = p.hl ?? p.highlights ?? meta.hl ?? [];
  const stageSpec = p.stage || {type: 'points', items: []};
  const sectionLabel = p.section || p.label || stageSpec.label || meta.section || meta.category || '';

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(900px 640px at 88% -4%, ${alpha(T.color.sand, 0.55)}, transparent 62%), radial-gradient(760px 560px at 0% 104%, ${alpha(T.color.sand, 0.42)}, transparent 64%), ${T.color.beige}`,
        fontFamily: T.font.sans,
        color: T.color.ink,
        overflow: 'hidden',
      }}
    >
      {/* 顶部：品牌 + 栏目标签 + 本段标题（动态切换） */}
      <BrandHeader category={category} title={title} hl={hl} beatIndex={beatIndex} disclosure={meta.disclosure} />

      {/* 内容窗口上方信息行：本节标签 / 段落计数 */}
      <StageMetaRow label={sectionLabel} beatIndex={beatIndex} beatCount={beatCount} />

      {/* 中部 4:3 内容窗口 */}
      <VideoStage spec={stageSpec} b={beat} caps={caps} dur={durFrames} fps={fps} beatIndex={beatIndex} />

      {/* 分段进度条（位于内容窗口上方，不隔断内容窗口与字幕） */}
      <ProgressIndicator beatIndex={beatIndex} beatCount={beatCount} beatProgress={beatProgress} />

      {/* 大字幕面板（紧贴内容窗口底边，位置动态推导） */}
      <SubtitlePanel beat={beat} caps={caps} fps={fps} durFrames={durFrames} beatIndex={beatIndex} />
    </AbsoluteFill>
  );
};
