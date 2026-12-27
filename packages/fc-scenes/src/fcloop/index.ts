// fcloop 视频视觉系统 — 组件与配置统一出口
export {FCLOOP_THEME, T as FCLOOP_TOKENS, applyBrandKit} from './theme.config';
export type {FCLoopTheme} from './theme.config';
export {BRAND_PRESETS, DEFAULT_BRAND_KIT, resolveBrandKit, deriveColor} from './brand';
export type {BrandKit, BrandCore} from './brand';
export {HighlightText, splitHighlight} from './HighlightText';
export {BrandHeader, BrandRow} from './BrandHeader';
export {VideoStage} from './VideoStage';
export {SubtitlePanel} from './SubtitlePanel';
export {ProgressIndicator, StageMetaRow} from './ProgressIndicator';
export {BrandOutro} from './BrandOutro';
export {FCLoopLayout, isOutroBeat} from './FCLoopLayout';
export {FCLoopVideo} from './FCLoopVideo';
export {STAGE_REGISTRY, FCLoopStageContent} from './stages';
export type {StageProps} from './stages';
