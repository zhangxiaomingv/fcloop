# 视觉语言原则（Visual Language）

知识库版本：v1（2026-12）。

## 1. 视觉语言先定调，再选组件

每个片子先确定三层：

1. **视觉气质**：主题固定 `blue` 蓝色科技风基准（深蓝渐变背景 `#07227E`→`#041549`→`#020B2B` + 顶部蓝色光晕/光束/漂浮粒子、玻璃卡片 `rgba(255,255,255,0.10)` + 1.5px 半透明边、白字 `#FFFFFF` / 次字 `#D6E4FF`、黄高亮 `#FFE23A`、青辅助 `#37D5FF`、深色字压在亮色块上用 `#06143F`；常驻 UI 保持亮字深底，不用墨绿与紫色霓虹）；竖屏中间内容区为 16:9 深蓝玻璃卡片面板（圆角 28、青边 `rgba(120,200,255,0.38)`、背景 `rgba(8,28,88,0.66)`），内容按语义渲染在卡片上，面板内用亮字深底 token（主字 `#FFFFFF`、次字 `#D6E4FF`、卡片 `rgba(255,255,255,0.10)`、强调黄 `#FFE23A` / 青 `#37D5FF`），面板四周与常驻 UI 是深蓝渐变底。+ 字体层级 + 留白密度 + 颜色语义（主色用于结论/数字，辅助色用于对比）。
2. **画面语法**：同一类意图固定使用同一类组件（例如数据用 `card.stat` / `data.kpi` / `chart.*` / `anim.counter`；步骤用 `flow.steps` / `anim.progress`；对照用 `card.compare` / `diagram.balance`；结构关系用 `diagram.hub`；分布盘点用 `grid.matrix`）。
3. **组件选择**：从 `packages/fc-scenes/registry.json` 的 24 个内置组件里选；确实表达不了时才提出生成 `gen.*` 组件。

## 2. 内置组件选择速查

| 内容意图 | 首选 | 备选 |
| --- | --- | --- |
| 开场观点大字 | `text.headline` | `text.keyword` |
| 金句/原文引用 | `text.quote` | `text.headline` |
| 单个核心数字 | `card.stat` | `anim.counter` |
| 多个并列指标（2-4 个） | `data.kpi` | `card.stat` + `chart.bar` |
| 案例拆解（背景/做法/结果） | `card.case` | `card.points` |
| 多指标对比/趋势 | `chart.bar` / `chart.line` | `chart.pie` |
| 清单/要点 | `card.points` | `icon.svg` + `card.points` |
| 步骤/SOP | `flow.steps` | `anim.progress` |
| 左右对照 | `card.compare` | `chart.bar` |
| 取舍/权衡/利弊 | `diagram.balance` | `card.compare` |
| 枢纽/系统/渠道关系 | `diagram.hub` | `flow.steps` |
| 分布/盘点/矩阵（4-12 格） | `grid.matrix` | `card.points` |
| 代码/命令 | `code.block` / `code.terminal` | `text.quote` |
| 截图/实拍/AI 画面 | `media.screenshot` / `media.image` / `media.video` | `icon.svg` |
| 收尾 | 原文最后一句/要点（可用标题卡/金句卡等） | `card.cta`（成片只讲原文，不追加 CTA/AI 声明句） |

## 3. 与注册表保持一致

- 组件 props 必须严格符合 `propsSchema`：不写 schema 以外的字段，必填字段必须给。
- `media.*` 需要真实素材：只有文章有素材或 beat 声明了 `assets` 时才用；没有把握时用 `icon.svg` / `text.*` / `card.*` / `chart.*` / `anim.*`。
- 不确定时查 `componentCatalog(orientation)` / `componentCatalogPrompt()`，不要凭记忆写 props。
- 横屏（1920×1080）与竖屏（1080×1920）可用组件与布局区域不同，选组件前先看 orientation。

## 4. 布局预设

- 内容区 `main` 由 `LAYOUT_AREAS[orientation]` 决定；预设只在 `LAYOUT_PRESETS` 里选，或显式给出 `{preset?, x?, y?, w?, h?, align?, anchor?}`。
- 竖屏中间内容区为 16:9 横屏比例深蓝玻璃卡片（`panel: {x:54,y:440,w:972,h:546.75}`，左右各留 54，圆角 28、青边，背景 `rgba(8,28,88,0.66)`，根据语义在其上渲染信息，居中于 y 230–1196 安全区），可绘制内容区 `main: {x:94,y:460,w:892,h:506.75}`（面板内左右 40、上下 20 留边）；y 1196–1432 为字幕带，底部 488px（y 1432–1920）是手机平台 UI 安全区，不要把内容压到底部。
- 常用预设：`full`（满屏）、`center`（居中）、`left`（左对齐大段）、`wide`（横向铺满中段）、`hero`（主视觉）、`lower`（下三分之一）、`inset`（画中画）。

## 5. 密度与层级（信息密度升级）

- 一屏一个视觉焦点，但不要只放一句话：主结论/主数字 + 2-4 个可扫读的结构化信息（指标、标签、要点、图示节点、网格格）。
- **结构化优先**：能用结构化组件表达时不要退回纯文字。全片纯文字大字卡（`text.headline` / `text.quote` / `text.keyword`）合计不超过总 scene 的 1/3；每个非纯文字 scene 的画面至少包含 1 个数字、图表、图示、网格、步骤或标注。
- 同一份内容有 2 个及以上数字 → 用 `data.kpi` 一屏并列；有「背景→做法→结果」→ 用 `card.case`；讲取舍/权衡 → 用 `diagram.balance`；讲中心与外围关系 → 用 `diagram.hub`；讲分布/盘点/覆盖 → 用 `grid.matrix`。
- 画面上出现的标签、数字、要点尽量取自本 scene 口播原文（原文规则见 director-v4）；不要为了填满而编造原文没有的数字或结论。
- 字号层级：主标题 > 核心数字 > 要点 > 注释；正文不抢主视觉。
- 中文字体以思源黑体/微软雅黑粗体为主；大字标题可用得意黑类斜体，但只在封面和 hook 使用。
- 同一屏文字要克制：结构化组件内条目 ≤4 条（KPI ≤4 卡、网格 ≤12 格、枢纽 ≤8 节点）；props 字符串遵守 `maxLength`。

## 6. 多样性约束（默认 seo 档强制）

- ≥4 个 beat 时至少使用 3 种不同组件；相邻 beat 不得连续 3 次同一组件。
- 相邻两个 beat 不使用完全相同的 props 文案。
- 数据/演示类内容优先用有动感的组件：`data.kpi`、`card.case`、`diagram.balance`、`diagram.hub`、`grid.matrix`、`chart.line`、`chart.pie`、`anim.counter`、`anim.progress`、`media.screenshot`（可带 `annotations` 聚焦标注）。
- 实拍/配图素材用 `media.image` / `media.video` 时，用 `tag` 在左上角标注场景属性（如「真实场景」「示意图」），并用 `tone` 控制标签色。

## 7. 生成组件（gen.*）的视觉边界

- 生成组件只补内置注册表覆盖不到的表达（特殊图表、专属动效布局），不重复已有组件。
- 必须提供 `propsSchema`（JSON Schema 子集）与 `defaults`，渲染失败时自动退回内置 fallback（`V3Fallback` / `text.quote` 降级），不能阻断成片。
- 视觉风格必须复用 `beat`、`data.meta.brandKit`/主题色，不硬编码品牌资产。
- 竖屏内容区为深蓝玻璃卡片，gen.* 组件根背景应透明（露出玻璃卡片）或玻璃卡片 `rgba(255,255,255,0.10)`，文字用亮色 `#FFFFFF` / `#D6E4FF`，强调 `#FFE23A`（高亮/主结论）/ `#37D5FF`（辅助/标签）；横屏直接用深蓝渐变底。不得自带墨绿或紫色/霓虹色；终端/代码面板可用 `#061440` 底 + 浅色文字。
