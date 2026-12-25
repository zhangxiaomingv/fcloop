import React from 'react';
import {Composition} from 'remotion';
import DATA from './data.generated.json';
import {FcVideo} from '__KIT_REL__/FcVideo';
import {FcCover} from '__KIT_REL__/FcCover';

const D: any = DATA;

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Main" component={FcVideo as any} defaultProps={{data: D}} durationInFrames={D.totalFrames || 300} fps={D.fps || 30} width={D.width || 1080} height={D.height || 1920} />
    <Composition id="Cover" component={FcCover as any} defaultProps={{data: D}} durationInFrames={1} fps={D.fps || 30} width={D.width || 1080} height={D.height || 1920} />
  </>
);
