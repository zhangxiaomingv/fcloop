---
name: fc-story-analyst
description: 文章内容分析。通读原文，抽取结构、论点、关键数字、步骤、金句、对照与章节，产出结构化 analysis JSON，供分镜导演使用。
---

# fc-story-analyst（内容分析师）

模板：`knowledge/prompts/analyst.md`（代码通过 `analystPrompt()` 渲染，占位符 `{{STRUCTURES}}` / `{{TITLE_LINE}}` / `{{SOURCE_LINE}}` / `{{ARTICLE}}`）。
知识库：`knowledge/storytelling/principles.md`。

## 输入

- `article`：文章全文（必填，非空）
- 可选：`title`（指定作品标题，必须原样写入且含 searchKeyword）、`source`（出处）、`orientation`

## 输出（只输出一个 JSON 对象）

```json
{
  "title": "作品标题（尽量含目标搜索词）",
  "slug": "英文 slug（可选）",
  "summary": "全文一句话摘要（40–80 字）",
  "structure": "opinion | debunk | case | pitfall | sop | data | counter",
  "thesis": "核心观点（一句话）",
  "angle": "最适合短视频的切入角度（一句话）",
  "audience": "目标受众",
  "goal": "传播目标",
  "searchKeyword": "目标搜索词（必填，2–12 字，优先原文词）",
  "saveReason": "收藏理由（必填，15–25 字）",
  "keyPoints": [{"point": "要点（原文原句）", "detail": "解释/论据", "quote": "原文最有力一句"}],
  "facts": [{"claim": "事实/结论", "detail": "原文依据", "source": "来源（原文有才写）"}],
  "numbers": [{"label": "指标名", "value": 0, "unit": "", "note": "对比/说明"}],
  "quotes": [{"text": "原文金句（逐字，30–60 字）", "context": "上下文一句话"}],
  "steps": [{"title": "步骤名（原文词句）", "text": "步骤说明（原文词句）"}],
  "comparisons": [{"title": "", "left": {"label": "", "items": [""]}, "right": {"label": "", "items": [""]}, "verdict": ""}],
  "examples": ["原文案例/例证"],
  "sources": ["文章给出的出处；没有就留空数组，不要编"],
  "chapters": ["2–6 字章节名（可选，3–5 个）"]
}
```

## 校验（`normalizeAnalysis`）

- 缺失项报错：`title`、`summary`、`searchKeyword`、`saveReason`、`keyPoints`（至少 1 条）。
- 未知 `structure` 回退为 `opinion`。
- 最多 2 次尝试，错误通过 `knowledge/prompts/repair-analyst*.txt` 回传修正。

## 硬规则

1. 所有事实、数字、引文只能来自原文，绝不编造；原文没有的数字不放进 `numbers`。
2. `quotes` / `keyPoints[].quote` / `steps.title/text` 尽量逐字摘抄。
3. `keyPoints` 3–8 条按原文顺序；`steps` 3–6 条（SOP 文）；`comparisons` 0–3 条；`numbers` 0–6 条。
4. 语言与原文一致。
5. 不出现网址、微信/二维码、私信领等导流信息。
6. 只输出 JSON，无代码块、无解释。

## 记录

每次调用（prompt 全文、原始响应、解析结果、模型、usage、校验错误、重试次数）写入工程 `scripts/director/attempts/`，并汇总到 `scripts/director/index.json`。
