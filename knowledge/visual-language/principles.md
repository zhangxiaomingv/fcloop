# 视觉语言原则（Visual Language）

知识库版本：v1（2026-12）。

## 1. 视觉语言先定调，再选组件

每个片子先确定三层：

1. **视觉气质**：主题固定 `fcloop` 墨绿基准（背景 `#20332F`、卡片 `#273E39`、浅字 `#EEF5F2`、品牌青 `#139C82` 点缀、亮青字 `#35C7A9` / `#2AB89C`、分割线 `rgba(238,245,242,0.12)`；只用深底浅字，不用浅色底/紫色霓虹）+ 字体层级 + 留白密度 + 颜色语义（主色用于结论/数字，辅助色用于对比）。
2. **画面语法**：同一类意图固定使用同一类组件（例如数据用 `card.stat` / `chart.*` / `anim.counter`；步骤用 `flow.steps` / `anim.progress`；对照用 `card.compare`）。
3. **组件选择**：从 `packages/fc-scenes/registry.json` 的 19 个内置组件里选；确实表达不了时才提出生成 `gen.*` 组件。

## 2. 内置组件选择速查

| 内容意图 | 首选 | 备选 |
| --- | --- | --- |
| 开场观点大字 | `text.headline` | `text.keyword` |
| 金句/原文引用 | `text.quote` | `text.headline` |
| 单个核心数字 | `card.stat` | `anim.counter` |
| 多指标对比/趋势 | `chart.bar` / `chart.line` | `chart.pie` |
| 清单/要点 | `card.points` | `icon.svg` + `card.points` |
| 步骤/SOP | `flow.steps` | `anim.progress` |
| 左右对照 | `card.compare` | `chart.bar` |
| 代码/命令 | `code.block` / `code.terminal` | `text.quote` |
| 截图/实拍/AI 画面 | `media.screenshot` / `media.image` / `media.video` | `icon.svg` |
| 收尾 CTA | `card.cta` | 无（强制） |

## 3. 与注册表保持一致

- 组件 props 必须严格符合 `propsSchema`：不写 schema 以外的字段，必填字段必须给。
- `media.*` 需要真实素材：只有文章有素材或 beat 声明了 `assets` 时才用；没有把握时用 `icon.svg` / `text.*` / `card.*` / `chart.*` / `anim.*`。
- 不确定时查 `componentCatalog(orientation)` / `componentCatalogPrompt()`，不要凭记忆写 props。
- 横屏（1920×1080）与竖屏（1080×1920）可用组件与布局区域不同，选组件前先看 orientation。

## 4. 布局预设

- 内容区 `main` 由 `LAYOUT_AREAS[orientation]` 决定；预设只在 `LAYOUT_PRESETS` 里选，或显式给出 `{preset?, x?, y?, w?, h?, align?, anchor?}`。
- 竖屏默认内容区约为 1080×1920 画布中 `{x:54,y:230,w:972,h:966}`（y 230–1196）；y 1196–1432 为字幕带，底部 488px（y 1432–1920）是手机平台 UI 安全区，不要把内容压到底部。
- 常用预设：`full`（满屏）、`center`（居中）、`left`（左对齐大段）、`wide`（横向铺满中段）、`hero`（主视觉）、`lower`（下三分之一）、`inset`（画中画）。

## 5. 密度与层级

- 一屏一个焦点：一个主数字/主结论 + 最多 3 条辅助信息。
- 字号层级：主标题 > 核心数字 > 要点 > 注释；正文不抢主视觉。
- 中文字体以思源黑体/微软雅黑粗体为主；大字标题可用得意黑类斜体，但只在封面和 hook 使用。
- 同一屏文字不要超过 ~60 个汉字；props 字符串遵守 `maxLength`。

## 6. 多样性约束（默认 seo 档强制）

- ≥4 个 beat 时至少使用 3 种不同组件；相邻 beat 不得连续 3 次同一组件。
- 相邻两个 beat 不使用完全相同的 props 文案。
- 数据/演示类内容优先用有动感的组件：`chart.line`、`chart.pie`、`anim.counter`、`anim.progress`、`media.screenshot`（可带 `annotations` 聚焦标注）。

## 7. 生成组件（gen.*）的视觉边界

- 生成组件只补内置注册表覆盖不到的表达（特殊图表、专属动效布局），不重复已有组件。
- 必须提供 `propsSchema`（JSON Schema 子集）与 `defaults`，渲染失败时自动退回内置 fallback（`V3Fallback` / `text.quote` 降级），不能阻断成片。
- 视觉风格必须复用 `beat`、`data.meta.brandKit`/主题色，不硬编码品牌资产。
- 墨绿基准下 gen.* 组件用 `visual_language.palette` 的色值（背景透明或 `#20332F`、卡片 `#273E39`、文字 `#EEF5F2`、强调 `#139C82`），不得自带浅色大底或紫色/霓虹色；终端/代码面板可用 `#14231F` 底 + 浅色文字。
