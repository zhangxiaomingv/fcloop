import React from 'react';
import {Composition} from 'remotion';
import DATA from './data.generated.json';
import {FcVideo, FcCover} from 'fc-scenes';
import {GENERATED_COMPONENTS} from './generated/registry';

const D: any = DATA;

// 生成组件以模块引用注入（不走 Composition defaultProps：Remotion 会序列化 props，函数会被丢掉）
const Main: React.FC = () => <FcVideo data={D} extraComponents={GENERATED_COMPONENTS} />;
const Cover: React.FC = () => <FcCover data={D} />;

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Main" component={Main as any} defaultProps={{data: D}} durationInFrames={D.totalFrames || 300} fps={D.fps || 30} width={D.width || 1080} height={D.height || 1920} />
    <Composition id="Cover" component={Cover as any} defaultProps={{data: D}} durationInFrames={1} fps={D.fps || 30} width={D.width || 1080} height={D.height || 1920} />
  </>
);
