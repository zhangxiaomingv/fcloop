// FC 场景自动规划：beat.scene 缺省或 'auto' 时按 props 形状推断场景类型
// 规则与顺序来自 packages/fc-scenes/manifest.json 的 autoInfer（唯一来源）；
// 显式 scene 永远优先，自动规划只填空。
import {AUTO_INFER, FALLBACK_SCENE, SCENE_BY_NAME} from './manifest.mjs';

/** 规则名 → 纯函数；全部基于 props，可解释 */
export const INFER_RULES = {
  saveFields: (p) => Boolean(p.saveReason !== undefined || p.save || p.saveCard || p.series || p.reason && (p.keyword || p.sources)),
  leftRight: (p) => Boolean(p.left && p.right),
  statValue: (p) => p.value !== undefined && p.value !== null && p.value !== '' && !p.items && !p.titleLines,
  itemsImage: (p) => Array.isArray(p.items) && p.items.length > 0 && p.items.some((it) => it && it.img),
  itemsRecap: (p) => Array.isArray(p.items) && p.items.length > 0 && Boolean(p.cols || p.grid || p.items.some((it) => it && (it.badge != null || it.tag != null))),
  items: (p) => Array.isArray(p.items) && p.items.length > 0,
  video: (p) => Boolean(p.video || p.broll),
  hookFields: (p) => Boolean(p.titleLines || p.pills || p.chips),
  linesCta: (p) => Array.isArray(p.lines) && p.lines.length > 0 && Boolean(p.button || p.pill || p.cta),
  lines: (p) => Array.isArray(p.lines) && p.lines.length > 0,
  ctaFields: (p) => Boolean(p.button || p.pill),
  numTitle: (p) => p.num !== undefined && p.num !== null && p.num !== '' && Boolean(p.title),
  titleSub: (p) => Boolean(p.title && p.sub && !p.lines),
  fallback: () => true,
};

for (const r of AUTO_INFER) {
  if (!INFER_RULES[r.rule]) throw new Error(`fc-scenes manifest autoInfer 含未知规则 "${r.rule}"`);
  if (!SCENE_BY_NAME[r.scene]) throw new Error(`fc-scenes manifest autoInfer 含未知场景 "${r.scene}"`);
}

/** 按 props 形状推断场景（顺序即 manifest.autoInfer 顺序） */
export function inferScene(beat) {
  const p = (beat && beat.props) || {};
  for (const r of AUTO_INFER) {
    if (INFER_RULES[r.rule](p)) return r.scene;
  }
  return FALLBACK_SCENE;
}

/** 给整组 beats 补 scene；返回新数组，带 autoPlanned 标记 */
export function planBeats(beats) {
  return beats.map((b) => {
    if (b.scene && b.scene !== 'auto') return {...b, autoPlanned: false};
    return {...b, scene: inferScene(b), autoPlanned: true};
  });
}
