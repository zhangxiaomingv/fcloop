---
name: fc-storyboard
description: 分镜规划。结合内容分析与组件注册表，把文章拆成 beats/scenes（口播、组件、props、布局、动效、素材、转场），并保证口播逐字来自原文、结尾为 AI 声明 CTA。
---

# fc-storyboard（分镜导演）

模板：`knowledge/prompts/director.md`（`directorPrompt()`），修复后缀：`knowledge/prompts/repair-director.txt`。
知识库：`knowledge/storytelling`、`knowledge/cinematography`、`knowledge/platform-guidelines`。
组件来源：`componentCatalog(orientation)` 实时读取 `packages/fc-scenes/registry.json`。

## 输入

- `article`（原文）、`analysis`（analyst 输出）
- 可选：`orientation=vertical|horizontal`、`title`、`source`、`profile`（由 `quality_control.profile` 控制校验档位）

## 输出（plan JSON，由 `normalizePlan` 清洗）

```json
{
  "title": "作品标题（默认 analysis.title；必须含 searchKeyword）",
  "theme": "dark | paper | violet | gold | fcloop",
  "searchKeyword": "默认 analysis.searchKeyword",
  "saveReason": "默认 analysis.saveReason",
  "publish": {"titles": ["主标题", "备选"], "description": "80–150 字，含 searchKeyword 与 AI 声明", "hashtags": ["#…"], "pinnedComment": "引导收藏/关注"},
  "beats": [
    {
      "id": "hook",
      "intent": "hook | point | explain | data | proof | quote | compare | contrast | steps | list | demo | code | cta | save",
      "text": "口播稿（同时是字幕源）",
      "visual": {"component": "组件 id", "props": {}, "layout": "center", "motion": "fade-up", "chapter": "可选", "intent": "可选"},
      "assets": [{"id": "…", "kind": "image|video|icon|chart|screenshot|ai_image|ai_video|inline", "role": "illustration|evidence|decor|background|broll"}],
      "source": {"quote": "对应原文句子（可省，引擎自动定位）"},
      "duration": 4.5,
      "transition": "none | fade | push-left | push-right | push-up | zoom | whip | wipe"
    }
  ]
}
```

## 硬规则（默认 `seo` 档，engine 会打回重写）

1. **逐字摘自原文**：除最后一个 `card.cta` 外，`beats[].text` 必须从原文逐字摘抄整句，原文顺序，不压缩条数、不改数字序号结论。
2. **长度**：每 beat 20–160 字；常见 4–16 个 beat，最多 30 个；总时长 ≈ 字数 / 4.3 秒。
3. **第一个 beat**：`text` 或 `visual.props` 文案必须原样、连续包含 `searchKeyword`。
4. **最后一个 beat 必须是 `card.cta`**：text 明示「这条视频全程由 AI 生成」并引导「想学 AI 出片，关注我」；props 用 `{headline, reason, keyword, button:"关注", action:"想学 AI 出片，关注我"}`。
5. **如实原文**：画面文案尽量用原文词句；高亮词必须是本 beat text 原样连续子串；所有字符串遵守 `maxLength`。
6. **多样性**：≥4 个 beat 至少 3 种组件；相邻 beat 不得连续 3 次同一组件；相邻 beat 不重复完全相同的 props 文案。
7. **组件与素材**：props 严格符合组件 `propsSchema`；`media.*` 必须声明 `beat.assets` 并在 props 引用已声明 id；无素材把握时改用 `icon.svg` / `text.*` / `card.*` / `chart.*` / `anim.*`。
8. **合规**：无绝对化用语、网址、微信、二维码、私信领、营销品牌名。
9. **输出**：只输出完整 JSON。

## 引擎组装（`buildV3Spec`）

- 定位每个 beat 在原文中的 `source {start,end,quote}`。
- CTA 兜底：缺少 `card.cta` 自动追加；不在末尾自动移到末尾；缺字段用 `meta` 兜底。
- `meta.title = keyword｜title`（当标题不含 keyword）；`captions.emphasis` 自动加入 keyword。
- 失败时最多 3 次尝试，错误经 `v3RepairPrompt` 回传，只修错误点。

## 品质档位

`quality_control.profile`：`seo`（默认，全部强制）/ `editorial`（允许改写、不强制关键词与收藏 CTA）/ `minimal`（仅保底）。合规与 AI 声明在任何档位都阻断。
