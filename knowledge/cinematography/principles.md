# 镜头与构图原则（Cinematography）

知识库版本：v1（2026-12）。

## 1. 画幅与安全区

- 竖屏（手机平台安全区）：1080×1920；内容区 `main ≈ {x:54, y:230, w:972, h:966}`（y 230–1196）；y 1196–1432 是字幕带（引擎固定渲染，字幕与进度条在此）；底部 y 1432–1920（488px）是抖音/视频号底部 UI 安全区，严禁放内容；右侧互动按钮列留 132px，正文右边界 ≤ x 948。
- 横屏：1920×1080；内容区 `main ≈ {x:110, y:90, w:1700, h:800}`。
- 字幕最多 13 字/行、3 行；不要把关键信息放进字幕带（y 1196–1432）。

## 2. 景别节奏（镜头语法）

- 开场 hook：近景大字/强对比（`text.headline`、`card.stat`），1–2 秒内给出信息。
- 展开段：中景信息图（`card.points`、`card.compare`、`chart.*`），每镜 3–6 秒。
- 证据段：特写细节（`media.screenshot` + `annotations`、`code.block`、`text.quote`）。
- 收尾：回到大字号与原文最后一句/最后要点收束（不加 CTA 句）。
- 景别要有变化：不要连续 3 个 beat 同组件同布局；相邻 beat 布局与动效方向尽量交替（如 left ↔ center，fade-up ↔ slide-in）。

## 3. 转场

- 可用转场：`none / fade / push-left / push-right / push-up / zoom / whip / wipe`（以 `registry.json → transitions` 为准）。
- 默认机切/轻转场；只在章节切换或情绪升级时用强调转场。
- 第一个 beat 的 `transition` 固定为 `none`。

## 4. 节奏与时长

- 每个 beat 的时长由口播配音决定；可用 `duration` 覆盖（秒，至少覆盖配音时长才生效）。
- 全片节奏：hook 短、论证中、结尾留白收束。总时长 ≈ 口播字数 / 4.3 秒。
- 封面帧是正片第一帧前的 0.8 秒静音大字帧（`meta.cover.duration` 默认 0.8s），封面标题要独立可读。

## 5. 素材镜头规则

- `media.screenshot`：网页/产品截图，可带 `annotations` 标注框聚焦关键区域；只能作为证据或演示，不能伪造。
- `media.image` / `media.video`：优先使用原文已有图片/素材；AI 素材（`ai_image`/`ai_video`）只能用于 `illustration | decor | background | broll`，不能作为 evidence。
- 素材必须在 beat.assets 中声明 id，组件 props 里的素材引用必须使用已声明的 id。
- 素材缺失时引擎会确定性降级为 `text.quote`，不会阻塞渲染。

## 6. 拍摄/录屏类素材

- 录屏类（工具演示、网页操作）注意裁切掉无关浏览器 UI；聚焦区域用 annotations 或 inset 画中画。
- 竖屏中展示横屏截图时使用 `inset` / `wide` 布局，避免拉伸变形。
