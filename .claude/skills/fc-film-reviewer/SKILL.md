---
name: fc-film-reviewer
description: 成片审片。按 10 个质量维度检查成片（内容忠实、叙事、视觉、动效、声音、字幕、合规、SEO、平台适配、技术质量），输出结构化缺陷单供导演回修。
---

# fc-film-reviewer（审片人）

模板：`templates/review.template.json`；评分表：`references/review-rubric.md`。
知识库：`knowledge/storytelling`、`visual-language`、`cinematography`、`motion-design`、`platform-guidelines`。

> P0 状态：本 Skill 定义评审维度与缺陷数据结构（骨架）；自动 `fc review` 命令与「缺陷 → 修复 → 重渲染」闭环属于 P1。当前可人工或由上层 Agent 按本表检查。

## 输入

- 工程目录（`scripts/spec.json`、`src/data.generated.json`、`out/qc-report.json`、`out/*-final.mp4`）
- 可选：封面帧、字幕文件、发布包 `scripts/publish.json`

## 10 个质量维度

| # | 维度 | 检查要点 |
| --- | --- | --- |
| 1 | 内容忠实 | 口播是否逐字来自原文；数字/结论/条数未被篡改；无编造 |
| 2 | 叙事结构 | 结构匹配体裁；hook 3 秒内给信息；节奏不拖沓；CTA 明确 |
| 3 | 视觉层级 | 一屏一个焦点；字号/对比/留白；无溢出/截断/重叠 |
| 4 | 组件匹配 | 意图与组件匹配；多样性达标；props 不空不堆 |
| 5 | 动效节奏 | 入场先主后次、不滞后、时长合理；转场不滥用 |
| 6 | 声音 | 口播清晰、断句自然、BGM 不压人声、无爆音/静音 |
| 7 | 字幕 | 逐字对齐、行宽 ≤13 字、不挡关键画面、重点高亮正确 |
| 8 | 合规与 AI 声明 | 无绝对化用语/导流/品牌名；CTA 与发布文案有 AI 声明 |
| 9 | SEO 与发布包 | 标题含 keyword、首屏含 keyword、收藏理由、话题 4–8 个、置顶评论 |
| 10 | 技术质检 | 时长/分辨率/帧率/音轨正确；无黑帧/花屏；qc 通过 |

## 输出（缺陷单）

```json
{
  "ok": false,
  "scores": {"content_fidelity": 9, "narrative": 8, "visual_hierarchy": 7, "composition": 8, "motion": 8, "sound": 9, "captions": 8, "compliance": 10, "seo": 9, "technical": 9},
  "defects": [
    {"id": "D1", "dimension": "visual_hierarchy", "severity": "blocker | major | minor", "beatId": "b3", "frame": 120, "problem": "…", "suggestedFix": "…", "owner": "fc-story-analyst | fc-storyboard | fc-visual-director | fc-motion-designer | fc-remotion-engineer"}
  ],
  "summary": "一句话结论"
}
```

## 规则

- 合规（维度 8）与 AI 声明任何一条不通过 → 立即 `blocker`，不得出片。
- 每个缺陷必须能定位到 beatId 或时间点，并给出可执行的修复方向（改哪个组件的哪个字段 / 哪个 beat 的哪个属性）。
- 修复后只重跑受影响环节（利用工程 stage 缓存），整片重新审。
