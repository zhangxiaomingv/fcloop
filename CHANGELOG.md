# 更新日志（Changelog）

本项目对外品牌为 **fcloop**（fcloop 自媒体内容生产系统），内部命令与包名沿用 `fc` / `fc-*`。版本号对应 `fc-kit.json` 的 `version`（当前 2.4.5）与 `package.json`。

## [2.4.5] — 2026-12-31

- **转场库扩容（7 → 17 种可用）**：`Compositor.transitionStyle()` 新增 `push-down`、`zoom-out`、`whip-left`、`wipe-up`、`wipe-down`、`split`（上下向中间收合）、`iris`（圆形开窗）、`blur`（模糊+提亮+放大）、`spin`（旋转缩放淡入）、`flip`（3D 翻页）；原有 `push-left/push-right/push-up/zoom/whip/wipe/fade` 不变。
- `registry.json` / `manifest.json` 的 `transitions` 枚举同步为 18 项（含 `none`），v2/v3/v4 校验均可使用新转场。
- 仅 `timing.trEnabled === true` 的工程启用转场（默认关闭，旧工程渲染不变）。

## [2.4.4] — 2026-12-31

- **破解版视觉能力（全屏截图运镜 + 转场）**：
  - 新增组件 `media.fullshot`（竖屏全屏截图）：整张网页截图 cover 铺满画布，按 `iw/ih` 计算真实平移余量，支持 `camera` 关键帧（at/x/y/zoom）全图运镜；顶部索引徽标 `index/total` + 来源 chip、大号标题（关键词 `highlight` 用 accent 高亮，`size` 三档）、可选副标题、accent 下划线入场；顶部/底部 scrim 保证字幕可读。
  - `registry.json`：新增 `layouts.presets.bleed`（铺满画布，隐藏竖屏玻璃面板与章节标签）与 `media.fullshot` 组件声明（含 propsSchema）。
  - `Compositor`：支持 `bleed` 版式（`layout: {preset:'bleed'}` / `bleed:true` / `full:true`），beat 渲染范围切到 `chrome`；新增 `transitionStyle()`，仅当 `timing.trEnabled === true` 时按 beat 的 `transition/trFrames` 渲染 push-left/push-right/push-up/zoom/whip/wipe/fade（默认关闭，旧工程渲染不变）。
  - `timeline.mjs`：`media.fullshot` 走截图媒体处理，并将组件声明的 `w/h` 回填为 `iw/ih`。
- 旧工程（v3/v4 无 bleed/无 `trEnabled`）渲染保持原样。

## [2.4.3] — 2026-12-28

- **v4（spec v3/v4 渲染）主题对齐暖米基准**：`DocReel` 新增语义色 token 表 `WARM_TOKENS`（暖米底 `#F5F0E6` / 纸面 `#FBF8F1` / 墨字 `#252525` / 品牌橙 `#F47732`）与 `applyDocTheme()`；`Compositor` 渲染时统一套用暖米 token 并注入渐变 CSS 变量；`components-v3` 的色值全部 token 化（图表、代码块、终端、标注、CTA 等）。
- `director.mjs` 新增 `V4_THEME=fcloop` 与 `V4_PALETTE`：`buildV4Spec` 强制 `meta.theme`、`visual_language.theme` 与 `visual_language.palette` 对齐暖米基准，忽略 LLM 输出；Engineer 生成 `gen.*` 组件时拿到暖米色板。
- 知识库同步：`knowledge/prompts/director-v4.md`、`engineer-component.md`、`knowledge/visual-language/principles.md` 固定暖米基准，禁止暗色底与紫色霓虹（终端/代码块除外）。
- 渲染路由：`FcVideo` 优先按 v3/v4（`beat.visual`）走 `Compositor`，旧 `FCLoopVideo` 仅对非 v3 工程生效。
- 网站在线出片 bridge 切到 v4：`fc produce --orientation=vertical`（AI Director v4）→ `fc run --noDeliver` → 回传成片与封面。

## [2.4.2] — 2026-12-28

- **字幕避开进度条**：竖屏字幕底边上抬 `bottom: 488 → 520`（字幕底边 y≈1400），不再与字幕带底部的进度条（y 1426–1432）重叠。

## [2.4.1] — 2026-12-28

- **竖屏手机界面适配**：`LAYOUT_AREAS.vertical.main` 由 `{x:54,y:230,w:972,h:1240}` 改为 `{x:54,y:230,w:972,h:966}`（y 230–1196），与 fcloop 手机安全区对齐；`registry.json`、知识库与提示词同步。
- 竖屏常驻 UI 重排：字幕移入 1196–1432 字幕带（bottom 488，左右留白 54 / 132，避开抖音右侧互动按钮列）；进度条收进字幕带底部（bottom 488，左右 54 / 132）；底部渐变改为 1196→1432；落款（brand.footer）由底部移到顶行右侧。横屏版式不变。
- 顶部不再默认显示 FC logo 与「含营销信息 / AI 生成」角标（`meta.brand.showLogo` / `meta.brand.showDisclosure` 显式置 true 才显示），符合 fcloop 视觉基准。

## [2.4.0] — 2026-12-28

- **FC AI Director · spec v4**：新增 `fc produce <article.md|-> <project>`。内容分析 → 五域知识库导演（创意方向 / 叙事 / 视觉语言 / 运镜 / 质量控制）→ spec v4 确定性校验与编译 → Remotion 工程师 LLM 生成 `gen.*` 动态组件 → 静态扫描 / esbuild 编译 / still 探针 / 自动降级 → `fc run` 出片。
- 新增 `knowledge/` 五域知识与版本化提示词（`director-v4.md`、`engineer-component.md`），`.claude/skills/` 七个 FC Skill 骨架。
- 每一次 LLM 调用落盘生产记录到工程 `scripts/director/attempts/`，汇总索引 `scripts/director/index.json`。
- spec v4 schema、`compileV4` 确定性编译、`fc spec migrate` v2/v3→v4；`generated_components` 清单 `scripts/generated-components.json` 与降级报告 `out/generated-report.json`；`quality_control.profile` 质量档位。
- **旧链路禁用**：`fc direct` 与 `fc create --engine=v3` 停止使用（源码保留为 legacy，命令直接报错并提示改用 `fc produce`）；`fc create` 仅保留 v2 文档流。

## 未发布（品牌升级 · 2026-12-27）

- 品牌统一：`package.json` 包名改为 `fcloop`，描述与 `homepage`（https://fcloop.com）更新；用户可见文案中的旧品牌字样替换为 **fcloop** / **自媒体内容生产系统**（demo 默认 spec、模板、骨架、场景封面/横屏场景/DocReel、CLI 帮助与测试断言）。
- 文档：新增 `README.md`（产品页结构）、`CONTRIBUTING.md`、`CHANGELOG.md` 与 `docs/assets/`（logo、演示 GIF、截图、封面、社交预览图）。
- 保持内部 `fc` 命令、`fc-*` 包名、spec 字段与目录结构不变，保证既有工程兼容。
- **QC 精简**：`fc qc` 门禁只保留 ① 合规文案（spec + `scripts/publish.json` 全部条目，缺 publish.json 仅 warn）与 ② 成片技检（分辨率/帧率/音轨/时长 ±0.35s/响度偏离 >3 LUFS/长静音）。素材许可、SEO、时间轴、声明、同质化检查不再阻断（函数源码保留，指纹仍静默登记台账）。
- **品牌色系统**：`meta.brandKit`（`{id,name,colors:{bg,surface,ink,accent}}`）驱动 fcloop 成片与封面换肤，其余色阶由 4 个核心色推导；内置 5 套预设（暖米橙 / 极简白蓝 / 森林绿 / 樱花粉 / 暗夜金），缺省/非法即默认暖米橙。fcloop 组件硬编码色值已全部 token 化。站点 `/app` 表单新增品牌色选择：多套自定义可保存（localStorage），每条视频选一套并记住上次选择。

## [2.3.0] — 2026-12-26

- **fc-kit v2.3.0**：文档流正式版 DocReel（`meta.docreel` 数据驱动）与 `vertical-doc` 模板。
- 文章直出链路默认走 `vertical-doc` 生成 `meta.docreel.shots`；默认 `brand` 置空，可隐藏品牌。
- `vertical-doc` 模板去掉营销品牌字样，`DocReel` 支持 `brand` 置空隐藏品牌。
- 文章分镜强制口播/引用逐字摘自原文，防止改写原文与数字。
- 基线改进：DocReel 章节/折行/终端表现与长句字号自适应。

## [2.2.0] — 2026-12-26

- **fc-kit v2.2.0**：文章→分镜→出片→交付包一条命令（`fc create`）；`fc direct` 接入 Pipeline v3 草稿。
- 新增横屏场景（`horizontal-deck`、`H*` 场景）与竖屏新模板 `vertical-paper`、`vertical-opinion`。
- 新增选题库（`fc topic`）、发布后指标（`fc metrics`）与语义层/合规模板。

## [2.1.0] — 2026-12-25

- **fc-kit v2.1.0**：拆分为 8 个包：`fc-spec` / `fc-scenes` / `fc-templates` / `fc-assets` / `fc-core` / `fc-cli` / `fc-brain` / `fc-studio`。
- 统一 CLI 入口 `fc` / `fcx`；修复 `artifact v1 captions[].beat` 为 beat id 字符串、`brand.name` 显式为空时隐藏 logo/名称。

## [2.0.0] — 2026-12-25

- **fc-kit v2.0.0**：唯一生产主版本。spec v2 声明式分镜、版本/依赖锁定（`deps.lock.json`）、阶段状态与指纹（可续跑/零重做）、批量隔离（`fc batch`）。
- Pipeline 阶段：assets → voice → build → preview → render → post → qc；`fc accept` 与 `fc selftest` 验收工具。

## Pipeline v3（2026-12-27，当前随 2.3.0 主线迭代）

- `fa0a9a0` Pipeline v3 MVP：组件化分镜（registry / Compositor）、LLM 内容分析 + 导演、素材声明与降级、QC/CLI 支持。
- `7403441` 修复 Compositor 末 beat 延续到 totalSec，修复尾部停留帧仅剩背景。
- `6a2d3c8` Phase 3 素材执行器：`screenshot`（Chrome headless）、`icon`（Lucide）、`ai_image`、`ai_video`（`kenburns` / `minimax` / `heygen`）；新增 `chart.line` / `chart.pie` / `anim.*` 组件与素材追溯强制 QC。
- `3fca72e` icon 栅格化时把 `currentColor` 替换为 `tone` 色；Chrome 截图支持透明底。
- `c44bacc` HeyGen 接入：`ai_video` 的 `heygen` provider（数字人无声 B-roll，建片→轮询→下载→静音裁切，按秒估算成本，不落 `video_page_url`）+ TTS `heygen` provider（`/v3/voices/speech`，词级时间轴）。
