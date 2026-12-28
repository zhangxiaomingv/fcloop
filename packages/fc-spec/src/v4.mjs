// spec v4：导演结构层（creative_direction / narrative / visual_language / scenes / quality_control）。
// compileV4 是确定性纯函数：把 v4 编译成 v3 兼容形态（beats[]），下游时间轴/渲染/QC 继续只消费 v3 形态。

export const V4_VERSION = 4;

export const isV4Spec = (spec) => !!spec && spec.specVersion === V4_VERSION;

/**
 * v4 → v3 编译（确定性、不修改入参）
 * - scenes 原样成为 beats（深拷贝一层，保序）
 * - meta.theme 缺失时取 visual_language.theme；meta.structure 缺失时取 narrative.structure / creative_direction.structure
 * - 保留 meta/timing/captions/audio/assets/quality_control 等其余字段
 */
export function compileV4(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('v4 spec 必须是 JSON 对象');
  if (raw.specVersion !== V4_VERSION) throw new Error(`compileV4 只接受 specVersion=${V4_VERSION}（实际 ${raw.specVersion}）`);
  if (!Array.isArray(raw.scenes) || !raw.scenes.length) throw new Error('v4 spec.scenes 为空');
  const vl = raw.visual_language && typeof raw.visual_language === 'object' ? raw.visual_language : {};
  const cd = raw.creative_direction && typeof raw.creative_direction === 'object' ? raw.creative_direction : {};
  const nl = raw.narrative && typeof raw.narrative === 'object' ? raw.narrative : {};
  const meta = {...(raw.meta && typeof raw.meta === 'object' ? raw.meta : {})};
  if (meta.theme === undefined && vl.theme) meta.theme = vl.theme;
  if (meta.structure === undefined) {
    const st = nl.structure || cd.structure;
    if (st) meta.structure = st;
  }
  if (meta.title === undefined && cd.title) meta.title = cd.title;
  const beats = raw.scenes.map((s) => (s && typeof s === 'object' ? {...s} : s));
  const pipelineIn = raw.pipeline && typeof raw.pipeline === 'object' ? raw.pipeline : {};
  const out = {
    ...raw,
    specVersion: 3,
    meta,
    beats,
    pipeline: {...pipelineIn, engine: 'v3', compiledFrom: V4_VERSION},
  };
  delete out.scenes;
  delete out.creative_direction;
  delete out.narrative;
  delete out.visual_language;
  return out;
}
