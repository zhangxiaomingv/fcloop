// fc-scenes — 只依赖 React / Remotion 的场景渲染包（不依赖任何流水线代码）
export {FcVideo, FcCard} from './FcVideo';
export {DocReel} from './DocReel';
export {Compositor, LAYOUT_PRESETS, LAYOUT_AREAS, resolveLayout, motionStyle} from './Compositor';
export {V3_COMPONENTS, V3_COMPONENT_IDS} from './components-v3';
export {FcCover} from './FcCover';
export {SCENE_REGISTRY} from './scenes';
export {H_SCENE_REGISTRY, HBackground, HTopBar, HCaptions, H_COMPONENTS} from './scenes-h';
export {THEMES, THEME_NAMES, getTheme} from './themes/index';
export {
  BlueBackground, GlassPill, GlowRings, IconTile, ChatTile, EyeTile, EyeGlyph, CheckGlyph, PlayGlyph, BlueTitle,
  splitHl, prog, pop, rise, popStyle, clamp, BLUE_C, BLUE_FONT, BLUE_MONO, BLUE_OUTLINE,
} from './blue-ui';
export type {Beat, KChar, Caption, SceneProps, PromoData} from './types';
