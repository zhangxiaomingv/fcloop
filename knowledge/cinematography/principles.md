# 镜头与构图原则（Cinematography）

知识库版本：v2（2026-12，镜头层）。
**先镜头、后组件**：每个 scene 先在 `visual.shot` 里想清楚这一镜要说什么（intent）、用什么景别（size）、什么运镜（move）、画面来源（source）、叠加什么信息（overlay），再去选组件和 props。镜头卡会被写入 spec 并在 QC 里回查。

## 1. 画幅与安全区

- 竖屏：1080×1920。内容区 `main ≈ {x:54, y:230, w:972, h:966}`（y 230–1196）；y 1196–1432 是字幕带（引擎固定渲染字幕与进度条）；y 1432–1920 是底部 UI 安全区（主题底栏，**完全不透明，放什么都会被盖住**）；右侧互动按钮列留 132px，正文右边界 ≤ x 948。
- 横屏：1920×1080；内容区 `main ≈ {x:110, y:90, w:1700, h:800}`。
- 全屏素材镜头（`media.broll`、`media.video` fit=full、竖屏 `media.split`）铺满画布，但**叠加文案必须落在 y ≤ 0.60h（竖屏约 y≤1150）以上**：引擎已把这些组件的标题/说明自动放在字幕带上方（bottom ≈ 0.405h），不要再额外把文字放到画面底部。
- 字幕最多 13 字/行、3 行；不要把关键信息放进字幕带。

## 2. 景别（size）

| 景别 | 画面内容 | 适合传达 | 常见组件 |
| --- | --- | --- | --- |
| 特写 | 一个细节/一张截图局部/一个数字 | 证据、冲击力、精确 | `media.screenshot`(+annotations/focus)、`data.kpi`、`text.keyword`、`gen.*` |
| 近景 | 一个人物/一个主体/一句大字 | 钩子、情绪、立场 | `media.broll`、`media.split`、`text.headline`、`card.stat` |
| 中景 | 2–4 个信息块/对比/流程 | 解释机制、讲清关系 | `card.points`、`card.compare`、`diagram.*`、`media.split` |
| 全景 | 完整全景素材/完整界面/矩阵 | 交代环境、全局、规模 | `media.broll`、`media.video`(full)、`grid.matrix`、`media.fullshot` |
| 远景 | 空镜、氛围、过渡 | 铺垫、留白、转场 | `media.broll`、`media.video`(full) |

- 景别要有变化：hook 用强景别（近景/特写 + 大字或强画面），展开段中景信息，证据段特写，收尾回到大字号原文末句。
- 连续 3 镜不得同一景别 + 同一运镜；相邻 scene 不要连续 3 次同一组件/同一布局。

## 3. 运镜（move）

可选运镜预设（`media.broll` / `media.split` / `media.video` 的 `move`，或 `shots[].move`）：
- `push-in` 推近：聚焦、强调、给压力感。适合钩子、数字、结论。
- `pull-out` 拉远：揭示全貌、收束、降情绪。适合段尾、收尾。
- `pan-left` / `pan-right` 横摇：展示左右关系、对比、空间。适合并列信息、动接动。
- `tilt-up` / `tilt-down` 竖摇：揭示高度/结构/上下层级。
- `kenburns` 缓推缓移：静态感素材的通用运动，最安全。
- `handheld` 手持感：临场、真实、vlog 感；不要用于严肃数据段。
- `none` / 不写：静止（`media.split` 默认 `push-in`，`media.broll` 默认 `push-in`）。

更精确时用 `camera: [{at, x, y, zoom}, ...]`（at=秒，x/y=0–1 画面中心，zoom≥1.0）或 `focus: {x, y, zoom}`：
- 横屏素材放进竖屏全屏时会被左右裁切：`focus.x` 选主体水平位置，`focus.y` 建议 0.38–0.5（主体偏上，避开底部字幕带），`zoom` 1.1–1.4 强调主体。
- 每镜只用一个主运动；运镜必须服务内容（推近焦点、拉远揭示），不要为动而动。

## 4. 镜头时长与剪辑节奏

- 单个镜头 1.5–5 秒：hook ≤2s；信息镜 3–6s；空镜/过渡 1–2s。
- 一个 scene 可包含多个镜头（`media.broll` 的 `shots` 数组，最多 6 个，每个镜头 0.2–30s，`duration` 作为相对权重，引擎按权重把整幕配音时长分给各镜头/硬切）；快速蒙太奇 / 列举 / 对比时用 2–4 个镜头切开，不要一个镜头盯到底。
- 剪辑点对齐语义停顿：镜头切换点应与口播的句读/论点切换对齐；口播换论点时画面也要换景别或换场景。
- 动接动：上一镜的运动方向延续到下一镜（如 pan-right → push-in 落在右侧主体）；不要连续两个镜头方向相反（pan-right 接 pan-left）造成“倒带感”。
- 30° 规则：相邻两镜如果主体相同，至少换景别、换角度或换运动（推↔拉、横摇↔固定）。
- 全片节奏：hook 短、论证中、结尾留白收束。总时长 ≈ 口播字数 / 4.3 秒（配音决定实际时长）。

## 5. 竖屏构图

- 主体放画面中上部（中心偏上 5–10%），底部 40% 留给字幕与安全区；叠加大标题时不要压住画面主体。
- 三分法：主体可放左/右三分线，另一侧留给叠加文案；`media.split` 已自动做“上画下文”分栏。
- 横屏素材竖屏裁切时用 `focus` 找主体；人物不要被切头。
- 文字层与画面层保持对比：全屏素材自带底部渐变压暗，叠加标题用高亮色（黄 #FFE23A / 青 #37D5FF）只标关键词。
- 对称/居中用于“宣告、数字、结论”；左右分栏用于“对比、因果”；上下堆叠用于“步骤、列表”。

## 6. 镜头层组件（有素材时优先）

- `media.broll`：全屏素材镜头（铺满画布，自动 bleed）。`props.asset` 或 `props.shots:[{asset, move, focus, camera, trim:{start,end}, speed, duration}]`；叠加 `chip / title / highlight / sub / caption / tag / index / total / size / accent / fade`。多镜头硬切，全片素材镜头的主力。
- `media.split`：信息 + 素材同屏。竖屏自动变“上画（约 62% 高）下文（压在画面上方、避开字幕带）”；横屏左文右画。`kicker / title / highlight / sub / points:[{text,sub}] / caption / tag / kind:video|image / move / focus`。适合“讲机制 + 配真实画面”。
- `media.video`：`fit:"full"` = 全屏素材（叠加 chip/title/highlight/sub/caption），`fit:"card"`（默认）= 玻璃卡片内播放。适合不需要多镜头切换的单镜。
- `media.screenshot`：真实截图证据（`annotations` 标注、`focus` 聚焦、`camera` 巡游）；只能作证据，不能伪造。
- `media.fullshot`：整张全屏截图运镜（配合 `layout=bleed`）。
- 素材声明：每个用到的素材 id 都必须在 `scene.assets` 声明：`{"id":"素材id","kind":"video","role":"broll","path":"/abs/path","license":"own","credit":"local"}`；`props.asset` / `props.shots[].asset` 必须等于已声明的 id。素材库清单里给出的 `id` 和 `文件` 路径直接用。
- 素材不足或语义不贴切时宁可少用素材镜头，也不要把不相关素材硬塞进去。

## 7. 没有素材时的镜头降级

- 没有本地素材库、也没有真实截图时：用**信息镜头**撑画面，而不是纯文字卡：
  - 结构化信息组件（`data.kpi` / `card.case` / `card.compare` / `diagram.balance` / `diagram.hub` / `grid.matrix` / `chart.*`）+ 你设计的 `gen.*` 信息动效组件；
  - 景别照样要有变化（数字特写 ↔ 中景对比 ↔ 全景矩阵）。
- 有素材但某镜没匹配素材：该镜降级为信息镜头（结构化组件/gen），不要用 `text.quote` 纯文字卡顶替。
- 素材缺失时引擎会确定性降级，不会阻塞渲染，但降级后的成片质量会变差，所以导演应主动按可用素材设计。

## 8. 转场

- 可用转场：`none | fade | push-left | push-right | push-up | push-down | zoom | zoom-out | whip | whip-left | wipe | wipe-up | wipe-down | split | iris | blur | spin | flip`。
- 默认 `none`（硬切）/轻转场；章节切换或情绪升级才用强调转场（zoom / whip / blur / split 等），**相邻两镜不要重复同一强调转场**。
- 第一个 scene 的 `transition` 固定为 `none`。

## 9. 自检（输出前逐条过）

1. 每个 scene 的 `visual.shot` 是否齐全（intent / size / move / source / overlay）？
2. 连续 3 个镜头里有没有“同景别 + 同运镜”？
3. 有素材库时，每 15 秒是否至少 1 个素材镜头（`media.broll` / `media.split` / `media.video` full）？是否至少 2 幕画面为素材镜头？
4. hook 前 2 秒是否有强视觉（素材镜头或大字号强标题/数字）？
5. 每个素材 id 是否已在 `scene.assets` 声明，且 `path` 用的是素材库给出的文件？
6. 全屏素材的叠加文案是否在安全区内（不要压字幕带/底部 UI）？
