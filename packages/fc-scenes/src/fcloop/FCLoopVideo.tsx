import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile, useVideoConfig} from 'remotion';
import {T, applyBrandKit} from './theme.config';
import {FCLoopLayout} from './FCLoopLayout';

/**
 * FCLoopVideo — fcloop 视觉系统主合成入口
 * 读取标准 FC Pipeline 产物 data.generated.json：
 *   beats[]（start/end/voStart/dur/props）+ captions[]（start/end/chars/breakAt）+ meta
 * 每个 beat 一个 Sequence，交给 FCLoopLayout 渲染三段式版式；
 * 音频轨沿用 Pipeline 产物 audio/vo{n}_norm.mp3，保证 fc render / fc post 链路不变。
 */
export const FCLoopVideo: React.FC<{data?: any}> = ({data}) => {
  const {fps} = useVideoConfig();
  const D = data;
  // 品牌色系统：每条视频按 meta.brandKit 换肤；缺省即默认暖米橙
  applyBrandKit(D?.meta?.brandKit);
  if (!D) return <AbsoluteFill style={{background: T.color.beige}} />;
  const beats: any[] = Array.isArray(D.beats) ? D.beats : [];
  const allCaps: any[] = Array.isArray(D.captions) ? D.captions : [];
  const totalSec = Number(D.totalSec) || (beats.length ? Number(beats[beats.length - 1].end) : 1);
  const sfx: any[] = Array.isArray(D.sfx) ? D.sfx : [];
  const bgm = D.bgm && D.bgm.file ? D.bgm : null;

  return (
    <AbsoluteFill style={{background: T.color.beige, fontFamily: T.font.sans}}>
      {beats.map((b, i) => {
        const isLast = i === beats.length - 1;
        const end = isLast ? Math.max(Number(b.end) || 0, totalSec) : Number(b.end);
        const start = Number(b.start) || 0;
        const durSec = Math.max(1 / fps, end - start);
        const durFrames = Math.max(1, Math.round(durSec * fps));
        const caps = allCaps.filter((c) => c.beat === b.id);
        return (
          <Sequence key={b.id ?? i} from={Math.round(start * fps)} durationInFrames={durFrames} name={`fcloop-${b.id ?? i}`}>
            <FCLoopLayout data={D} beat={b} beatIndex={i} beatCount={beats.length} caps={caps} durFrames={durFrames} fps={fps} />
          </Sequence>
        );
      })}

      {/* 音轨：与 FcCard 一致，沿用 Pipeline 归一化后的 vo 文件 */}
      {bgm ? <Audio src={staticFile(bgm.file)} volume={0.35} loop /> : null}
      {beats.map((b) => (
        <Sequence key={`vo${b.n}`} from={Math.round((Number(b.voStart) || 0) * fps)} durationInFrames={Math.ceil((Number(b.dur) || 0) * fps) + 3} name={`vo${b.n}`}>
          <Audio src={staticFile(`audio/vo${b.n}_norm.mp3`)} volume={1.0} />
        </Sequence>
      ))}
      {sfx.map((s: any, i: number) => (
        <Sequence key={`sfx${i}`} from={Math.max(0, Math.round(Number(s.at) * fps))} durationInFrames={Math.round(fps * 3)} name={`sfx-${s.src}`}>
          <Audio src={staticFile(s.src)} volume={s.vol ?? 0.8} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
