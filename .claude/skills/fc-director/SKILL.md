---
name: fc-director
description: FC AI Director 总导演。读一篇文章，决定创意方向、叙事结构、视觉语言、分镜与动效，调度子系统产出 spec 并渲染、自检、修复。当用户说「出片 / 把文章做成视频 / 导演一下 / FC Director」时使用。
---

# fc-director（总导演）

知识库：`knowledge/storytelling`、`visual-language`、`cinematography`、`motion-design`、`platform-guidelines`。
Prompt 模板：`knowledge/prompts/analyst.md`、`knowledge/prompts/director.md`、`knowledge/prompts/repair-*.txt`。

> P0 状态：本 Skill 定义了决策流程与产物契约；当前线上 `fc direct` 仍走确定性的 analyst → director → `buildV3Spec` 两步（行为不变）。多方案决策（≥2 creative plans + 评估）、自动工程循环（自动写 TSX）、`fc review` 缺陷修复循环属于 P1/P2。

## 输入

- 任意文章（Markdown / 纯文本 / URL 转存文本）
- 可选：`--orientation=vertical|horizontal`、`--title=`、`--source=`、`--profile=seo|editorial|minimal`、`--model=`

## 输出契约（spec v4 目标结构）

```json
{
  "specVersion": 4,
  "creative_direction": {"structure": "...", "thesis": "...", "angle": "...", "audience": "...", "goal": "...", "profile": "seo"},
  "narrative": {"structure": "...", "acts": [{"id": "act1", "title": "...", "purpose": "...", "sceneIds": ["hook"]}]},
  "visual_language": {"theme": "fcloop", "tone": "...", "typography": "...", "palette": [], "notes": "..."},
  "motion": {"style": "...", "defaultIn": "fade-up", "notes": "..."},
  "quality_control": {"profile": "seo", "checks": ["verbatim", "seo", "diversity"], "blocking": ["compliance", "ai_disclosure"]},
  "meta": {"title": "...", "search": {"keyword": "..."}, "save": {"reason": "..."}, "disclosure": {"marketing": true, "ai": true}},
  "scenes": [{"id": "hook", "intent": "hook", "text": "...", "visual": {"component": "text.headline", "props": {}, "layout": "center", "motion": "fade-up"}}]
}
```

- v4 由 `compileV4(spec)` 确定性编译为 v3 形状（`beats` 与 `scenes` 一一对应，不丢信息）；现有渲染管线只消费编译后的 `beats`。
- v2/v3 工程行为不变；`fc spec migrate <project> --to=v4` 做最小结构迁移，`fc spec migrate <project>` 仍走 v1→v2。

## 12 步决策流程

1. 通读文章，识别体裁、核心论点、关键数字、步骤与反常识点（`fc-story-analyst`）。
2. 决定结构类型（`opinion | debunk | case | pitfall | sop | data | counter`）。
3. 确定搜索词、收藏理由、目标受众与传播目标。
4. 定钩子：第一拍必须含搜索词，并在 3 秒内给出信息。
5. 定叙事节拍：4–16 拍（最多 30），每拍一个信息点，原文顺序。
6. 定结尾 CTA：`card.cta`，含 AI 声明 + 关注引导。
7. 定视觉语言：主题、字体层级、颜色语义、留白（`fc-visual-director`）。
8. 选组件：按意图从注册表选，保证多样性（≥4 拍至少 3 种组件）。
9. 定布局：内容区安全区、预设与对齐（`cinematography`）。
10. 定动效与转场：入场先主后次，提前 0.1s 不滞后（`fc-motion-designer`）。
11. 组装 spec（`fc-storyboard`），走引擎校验；错误回传修复而不是重写整份方案。
12. 渲染 → 审片（`fc-film-reviewer`）→ 缺陷回修（P1 自动循环）。

## 硬规则（任何档位不可违反）

- 不编造原文没有的事实与数字；不删改原文关键句的逻辑。
- 合规：无绝对化用语、无网址/微信/二维码/私信领、无营销品牌名。
- AI 声明：成片 CTA 与发布文案必须明示 AI 生成。
- 不改 `~/fc/ACTIVE`、`~/fc/current`；新版本验收后才切换。

## 调度顺序

`fc-story-analyst` → `fc-storyboard` → `fc-visual-director` → `fc-motion-designer` →（必要时）`fc-remotion-engineer` 生成 `gen.*` 组件 → 引擎构建/渲染 → `fc-film-reviewer`。
