// FC Pipeline v2 — 场景自动规划：beat.scene 缺省或 'auto' 时按 props 形状推断场景类型
// 规则是纯函数、可解释：显式 scene 永远优先，自动规划只填空。

/** 按 props 形状推断场景（与 src/scenes.tsx SCENE_REGISTRY 对应） */
export function inferScene(beat) {
  const p = beat.props || {};
  // 双栏对比
  if (p.left && p.right) return 'Compare';
  // 大数字
  if (p.value !== undefined && p.value !== null && p.value !== '' && !p.items && !p.titleLines) return 'StatNumber';
  // 列表类
  if (Array.isArray(p.items) && p.items.length) {
    if (p.items.some((it) => it && it.img)) return 'PointsImage';
    if (p.cols || p.grid || p.items.some((it) => it && (it.badge != null || it.tag != null))) return 'Recap';
    return 'Checklist';
  }
  // 视频背景
  if (p.video || p.broll) return 'Broll';
  // 钩子：大标题 + 标签/小词
  if (p.titleLines || p.pills || p.chips) return 'HookText';
  // 行动号召 vs 金句：都可用 lines，有按钮/胶囊归 Cta
  if (Array.isArray(p.lines) && p.lines.length) {
    if (p.button || p.pill || p.cta) return 'Cta';
    return 'Quote';
  }
  if (p.button || p.pill) return 'Cta';
  // 章节页
  if (p.num !== undefined && p.title) return 'Chapter';
  if (p.title && p.sub && !p.lines) return 'Chapter';
  return 'HookText';
}

/** 给整组 beats 补 scene；返回新数组，带 autoPlanned 标记 */
export function planBeats(beats) {
  return beats.map((b) => {
    if (b.scene && b.scene !== 'auto') return {...b, autoPlanned: false};
    return {...b, scene: inferScene(b), autoPlanned: true};
  });
}
