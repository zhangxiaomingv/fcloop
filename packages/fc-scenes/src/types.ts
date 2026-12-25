export type Beat = {
  id: string;
  n: number;
  start: number;
  voStart: number;
  voEnd: number;
  end: number;
  text: string;
  dur: number;
};

export type KChar = {c: string; s?: number; e?: number};
export type Caption = {beat: string; text: string; start: number; end: number; chars?: KChar[]};

export type SceneProps = {b: Beat; caps: Caption[]};

export type PromoData = {
  fps: number;
  width: number;
  height: number;
  totalSec: number;
  totalFrames: number;
  beats: Beat[];
  captions: Caption[];
};
