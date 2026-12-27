// 活动主题：模块级共享可变对象，activateTheme 原地更新 token。
// FcVideo 顶部根据 data.meta.theme 调 activateTheme；scenes/ui 模块作用域拿到的是同一份对象引用，自动跟随。
import * as dark from './dark';
import * as paper from './paper';
import * as violet from './violet';
import * as gold from './gold';
import * as fcloop from './fcloop';

export const THEME_MAP: Record<string, any> = {dark, paper, violet, gold, fcloop};
export const THEME_NAMES = Object.keys(THEME_MAP);

function copyInto(dst: any, src: any) {
  for (const k of Object.keys(dst)) delete dst[k];
  Object.assign(dst, src);
}

export const C: any = {};
export const MARK: any = {};
export const CHIP_Y: any = {};
export const CHIP_K: any = {};
export const STICKER: any = {};
export const OUTLINE: any = {};
export const GOLD: any = {};
export const FC_BRAND: any = {};
export let kind = 'dark';
export let activeName = 'dark';

// 字体全家统一，不随主题切换
export const FONT = dark.FONT;
export const TITLE_FONT = dark.TITLE_FONT;
export const SERIF = dark.SERIF;
export const MONO = dark.MONO;

export const THEME: any = {
  C,
  MARK,
  CHIP_Y,
  CHIP_K,
  STICKER,
  OUTLINE,
  GOLD,
  FC_BRAND,
  FONT,
  TITLE_FONT,
  SERIF,
  MONO,
  get kind() {
    return kind;
  },
  get name() {
    return activeName;
  },
};

export function activateTheme(name?: string) {
  const n = name && THEME_MAP[name] ? name : 'dark';
  if (n === activeName && Object.keys(C).length) return THEME;
  const T = THEME_MAP[n];
  copyInto(C, T.C);
  copyInto(MARK, T.MARK);
  copyInto(CHIP_Y, T.CHIP_Y);
  copyInto(CHIP_K, T.CHIP_K);
  copyInto(STICKER, T.STICKER);
  copyInto(OUTLINE, T.OUTLINE);
  copyInto(GOLD, T.GOLD);
  copyInto(FC_BRAND, T.FC_BRAND);
  activeName = n;
  kind = T.kind;
  return THEME;
}

activateTheme('dark');
