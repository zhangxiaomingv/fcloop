# fcloop

<p>
  <img src="docs/assets/logo.png" alt="fcloop logo" width="220" />
</p>

**AI-powered content production system.**

**Turn ideas and articles into finished videos.**

**让内容持续生产，让创作形成循环。**

官方网站：<https://fcloop.com>

---

**fcloop（fcloop 自媒体内容生产系统）** 是一套面向自媒体创作者的内容生产引擎：用声明式的分镜 spec 描述一条视频，由自动化工作流完成配音、字幕、素材、画面合成、渲染、封面与质检，把创意和文章稳定地变成可发布的成片。

> 内部命令、包名与目录仍沿用历史代号 `fc`（如 `fc` CLI、`fc-*` 包），以保证既有工程与脚本完全兼容；对外品牌统一为 **fcloop**。

<p>
  <img src="docs/assets/social-preview.png" alt="fcloop — AI-powered content production system" width="720" />
</p>

## 演示

文章 → 成片，一条命令自动完成（竖屏 1080×1920，约 1 分钟成片在数分钟内交付）：

<p>
  <img src="docs/assets/demo.gif" alt="fcloop 成片演示" width="300" />
</p>

<p>
  <img src="docs/assets/screenshots.png" alt="fcloop 成片画面：钩子 / 数据图表 / 实拍素材 / CTA" width="900" />
</p>

<p>
  <img src="docs/assets/cover.png" alt="fcloop 自动生成封面" width="240" />
</p>

在线观看与实测对比见官网：[fcloop.com](https://fcloop.com) · [实录](https://fcloop.com/demo.html) · [对比](https://fcloop.com/compare.html)

## 核心特性

- **一条命令出片**：`fc create article.md` 串起「文章 → LLM 分镜与发布文案 → 配音 → 构建 → 渲染 → 封面 → QC → 交付包」，产物包含 `video.mp4`、`cover.png`、`script.md`、`subtitles.srt`、`publish.md`、`qc-report.json`、`manifest.json`。
- **声明式 Pipeline v2**：`scripts/spec.json`（spec v2）描述 beats / 场景 / 主题 / 转场；工程通过 `fc pin` 固定 kit 版本、commit 与 spec 版本，升级不破坏旧工程。
- **Pipeline v3 组件化分镜**：`fc direct` 走「内容分析 → 导演分镜 → 组件注册表 → Compositor 合成」，支持 `chart.line` / `chart.pie` / `anim.*` 等组件与素材声明、降级、强制素材追溯 QC。
- **多版式模板**：竖屏观点 `vertical-opinion`、竖屏文章 `vertical-paper`、文档流 `vertical-doc`（DocReel，`meta.docreel.shots` 驱动）、横屏演示 `horizontal-deck`。
- **多 TTS 供应商**：默认 `edge`（免密钥），可切 `qwen`、`doubao`、`heygen`；自动响度归一化到 -15 LUFS，支持 `pronounce.json` 多音字替换与词级时间轴对齐。
- **多素材执行器**：`screenshot`（Chrome headless）、`icon`（Lucide）、`ai_image`（默认 Pollinations，可切供应商）、`ai_video`（`kenburns` / `minimax` / `heygen` 数字人无声 B-roll），逐步缓存、可追溯许可。
- **阶段状态与指纹**：assets → voice → build → preview → render → post → qc 每阶段独立落盘、可续跑、可跳过；改引擎后重跑指纹失效阶段。
- **自动质检与验收**：`fc qc`（画面/字幕/配音/封面/合规）、`fc accept` 连跑两次验证零重做，`fc selftest` 验证续跑与并发安全。
- **批量与运营**：`fc batch` 批量出片（独立子进程 + 工程锁 + 失败隔离 + 同质化预检）；`fc topic` / `fc metrics` 管理选题与发布后数据周报、A/B 报告。
- **本地出片台**：`fc-studio` 提供本地 HTTP 服务，零配置直出（默认仅本机访问）。

## 工作流

```mermaid
flowchart LR
    A[创意 / 选题 / 文章] --> B{入口}
    B -->|fc create| C[LLM 分镜 + 发布文案]
    B -->|fc brief / fc article| C
    B -->|fc direct --engine v3| D[内容分析 → 导演分镜]
    C --> E[scripts/spec.json · spec v2]
    D --> V3[Pipeline v3 · 组件注册表 + Compositor]
    E --> F[assets 素材层]
    F --> G[voice 配音 + 响度归一化]
    G --> H[build 时间轴/字幕/转场/SFX/BGM]
    H --> I[preview 代表帧拼图]
    I --> J[render Remotion 渲染]
    V3 --> F
    J --> K[post 封面 + 0.8s 封面拼接 + 交付拷贝]
    K --> L[qc 自动质检门禁]
    L --> M[交付包 video/cover/script/srt/publish/qc/manifest]
```

## 技术架构

fcloop 是本地 monorepo（Node.js ESM，无构建步骤），基于 [Remotion](https://www.remotion.dev/) 4.0.549 + React 19 渲染视频，ffmpeg 负责音频归一化、裁切与封装。

| 包 | 职责 |
| --- | --- |
| `fc-spec` | spec v2 / v3 JSON Schema、校验、默认值与 v1→v2 迁移 |
| `fc-scenes` | Remotion 场景与组件：竖屏/横屏 v2 场景、v3 组件注册表、`Compositor`、`DocReel` |
| `fc-templates` | 模板数据（`vertical-opinion` / `vertical-paper` / `vertical-doc` / `horizontal-deck`）与工程骨架 |
| `fc-assets` | 品牌资产（logo）、Lucide 图标、音效与共享音频 |
| `fc-core` | Pipeline 引擎：assets / voice / build / preview / render / post / qc、v3、状态指纹、批量、TTS 与素材执行器脚本 |
| `fc-cli` | `fc` / `fcx` 命令行入口（薄 CLI 层） |
| `fc-brain` | LLM 层：选题库、brief、文章分镜、v3 分析与导演、语义/指标 |
| `fc-studio` | 本地出片台 HTTP 服务 |

关键文件：

- `fc-kit.json`：kit 版本、spec 版本、包映射与验收工程路径
- `deps.lock.json`：Node 版本与 Remotion 依赖版本锁
- `bin/fc.mjs`：CLI 入口
- `packages/fc-core/pipeline/`：Pipeline v2 各阶段与素材/配音执行器
- `packages/fc-core/src/`：版本/固定、文章直出、v3、批量与运营命令实现

## 快速开始

**环境要求**

- Node.js ≥ 24（开发验证版本 v24.24.0）
- `ffmpeg`、`ffprobe`（PATH 可用）
- Python 3（`tts.py` 仅用标准库；`edge` TTS 需安装 `edge-tts` CLI，如 `pipx install edge-tts`）
- 一个包含 Remotion 依赖的 `node_modules` 池：`remotion@4.0.549`、`@remotion/cli@4.0.549`、`react@19.1.0`、`react-dom@19.1.0`（可通过 `FC_NODE_MODULES` 或 `fc new --modules` 指定）
- Pipeline v3 的 `screenshot` 素材执行器需要 Chrome/Chromium（默认 `google-chrome`，可用 `FC_CHROME_BIN` 指定）

**安装与自检**

```bash
git clone https://github.com/zhangxiaomingv/fcloop.git
cd fcloop

# 1) 指定共享依赖池（池内需含上述 Remotion 依赖）
export FC_NODE_MODULES=/path/to/node_modules
node bin/fc.mjs setup

# 2) 运行测试（104 项）
npm test
```

> `fc setup` 会把本仓库 `node_modules` 链接到依赖池，并把 `node_modules/fc-scenes` 链接到 `packages/fc-scenes`。仓库默认不携带 `node_modules`。

**出第一条视频（文章直出）**

```bash
# 配置 LLM（任选其一：Anthropic 兼容端点 / 文章模型覆盖）
export ANTHROPIC_AUTH_TOKEN=...          # 或 ANTHROPIC_API_KEY
export ANTHROPIC_BASE_URL=...            # 可选
# 也可单独指定文章模型：FC_ARTICLE_API_KEY / FC_ARTICLE_BASE_URL / FC_ARTICLE_MODEL

node bin/fc.mjs create article.md \
  --workspace ./workspace --id my-first-video --out ./output
# 产物：./output/my-first-video/{video.mp4,cover.png,script.md,subtitles.srt,publish.md,qc-report.json,manifest.json}
```

**或者用 Pipeline v3（文章 → 分析 → 导演分镜 → 出片）**

```bash
node bin/fc.mjs direct article.md ./workspace/my-first-v3 --orientation=vertical
node bin/fc.mjs run ./workspace/my-first-v3
```

**或者从模板起步，手动改 spec**

```bash
node bin/fc.mjs new ./workspace/demo --template vertical-opinion --name "我的第一条视频"
node bin/fc.mjs run ./workspace/demo
```

> 提示：bash 内建命令 `fc` 会抢占同名命令，交互式终端请用 `fcx`（或 `node bin/fc.mjs` / `~/fc-kit/bin/fc.mjs`），脚本里用绝对路径。

## 安装与配置

### 环境变量

所有密钥只从环境变量或密钥文件读取，不写入工程。常用配置：

| 类别 | 变量 | 说明 |
| --- | --- | --- |
| 运行时 | `FC_NODE_MODULES` | 共享 Remotion `node_modules` 池路径 |
| 运行时 | `FC_CHROME_BIN` | Chrome/Chromium 可执行文件（v3 screenshot 素材） |
| 运行时 | `FC_DELIVER_DIR` / `FC_BUNDLE_DIR` | 交付目录覆盖 |
| 运行时 | `FC_RENDER_CONCURRENCY` / `FC_BATCH_JOBS` | 渲染并发 / 批量并发上限 |
| 运行时 | `FC_PROXY` | 下载素材时的代理 |
| LLM | `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_BASE_URL` / `ANTHROPIC_MODEL` | 默认 LLM 端点 |
| LLM | `FC_ARTICLE_API_KEY` / `FC_ARTICLE_BASE_URL` / `FC_ARTICLE_MODEL` / `FC_ARTICLE_THINKING` | 文章分镜独立模型覆盖 |
| LLM | `DEEPSEEK_API_KEY` | DeepSeek 兼容端点 |
| 配音 | `spec.meta.ttsProvider` / `--provider edge\|qwen\|doubao\|heygen` | 配音供应商（默认 `edge`） |
| 配音 | `QWEN_TTS_*` / `DOUBAO_*` | qwen / doubao TTS 配置（见 `packages/fc-core/scripts/tts.py`） |
| 配音 | `HEYGEN_API_KEY` / `HEYGEN_KEY_FILE` / `RELAY_KEY` / `HEYGEN_RELAY_KEY_FILE` / `HEYGEN_API_BASE` / `HEYGEN_TTS_URL` | HeyGen TTS（`/v3/voices/speech`）与数字人视频 |
| 素材 | `FC_AI_IMAGE_PROVIDER` / `FC_AI_IMAGE_MODEL` / `FC_AI_IMAGE_RETRIES` | 生图执行器（默认 Pollinations） |
| 素材 | `FC_AI_VIDEO_PROVIDER` / `FC_AI_VIDEO_COST_USD` | 视频素材执行器（`kenburns` / `minimax` / `heygen`） |
| 素材 | `FC_HEYGEN_AVATAR_ID` / `FC_HEYGEN_VOICE_ID` / `FC_HEYGEN_ENGINE` / `FC_HEYGEN_RESOLUTION` / `FC_HEYGEN_POLL_MS` / `FC_HEYGEN_TIMEOUT_MS` / `FC_HEYGEN_COST_USD_PER_SEC` | HeyGen 数字人视频参数与成本估算 |
| 素材 | `MINIMAX_API_KEY` / `MINIMAX_API_BASE` / `COVERR_API_KEY` / `PEXELS_API_KEY` | 其他素材源 |

### 工程与版本固定

- 每个工程有 `scripts/spec.json`（或 `scripts/spec.v3.json`）和 `fc.config.json`；`fc pin <project>` 将工程固定到当前 kit 版本/commit/specVersion。
- 修改 kit 引擎代码后，旧工程不会自动重跑已完成阶段；需要重跑时删除 `projects/<工程>/work/stages/*.json` 或对该阶段加 `--force`。
- 校验与查看状态：`fc status`、`fc version`、`fc spec validate <project>`、`fc scenes`、`fc scene list`。

## 使用教程

**1. 用模板快速起片**

```bash
node bin/fc.mjs template list
node bin/fc.mjs template show vertical-opinion
node bin/fc.mjs new ./workspace/demo --template vertical-paper --name "示例"
# 编辑 ./workspace/demo/scripts/spec.json 的 beats / meta
node bin/fc.mjs run ./workspace/demo
```

**2. 分阶段执行与续跑**

```bash
node bin/fc.mjs run <project> --from=post        # 从指定阶段续跑
node bin/fc.mjs run <project> --resume           # 跳过已完成/未变化阶段
node bin/fc.mjs voice <project> --provider heygen
node bin/fc.mjs preview <project>                # 代表帧拼图 out/preview/sheet.jpg
node bin/fc.mjs render <project> --concurrency=4
node bin/fc.mjs post <project>
node bin/fc.mjs qc <project> --frames --strict
node bin/fc.mjs bundle <project>                 # 打包交付目录
```

**3. Pipeline v3：组件化分镜**

```bash
node bin/fc.mjs scene list                       # 查看 v3 组件（id/类别/是否需素材/版式/动效）
node bin/fc.mjs scene show chart.line
node bin/fc.mjs direct article.md ./workspace/v3-demo --dry   # 只打印 spec 不写盘
node bin/fc.mjs direct article.md ./workspace/v3-demo
node bin/fc.mjs run ./workspace/v3-demo
```

**4. 批量与运营**

```bash
node bin/fc.mjs batch list.json --jobs=2 --resume --out=result.json
node bin/fc.mjs topic add "选题标题" --structure=opinion --hook=...
node bin/fc.mjs metrics record <project> --window=24h --views=... --retention=...
node bin/fc.mjs metrics report --days=7
node bin/fc.mjs metrics ab hook
```

**5. 合规声明**

在 `spec.meta.disclosure` 设置 `{"marketing": true, "ai": false}`，成片与封面会常驻「含营销信息」「AI 生成」标识。

## 路线图

- [x] v2.0 唯一生产主线：spec v2、版本/依赖锁定、阶段状态与指纹、批量隔离
- [x] v2.1 monorepo 拆分（8 包）与 CLI 统一入口
- [x] v2.2 文章直出 `fc create`、横屏场景、选题/指标/语义层
- [x] v2.3 文档流 DocReel 与 `vertical-doc` 模板
- [x] v3 MVP：组件注册表、Compositor、LLM 分析与导演、素材声明与降级、QC/CLI
- [x] v3 素材执行器：`screenshot` / `icon` / `ai_image` / `ai_video`（`kenburns` / `minimax` / `heygen`），素材追溯强制 QC
- [x] 多 TTS：`edge` / `qwen` / `doubao` / `heygen`
- [ ] 补齐 v3 组件库与竖屏模板
- [ ] 开源许可证确定与发布流程规范化（见下方 License）
- [ ] 官网与文档站持续更新（[fcloop.com](https://fcloop.com)）

## 贡献

欢迎提交 Issue 与 Pull Request，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。变更记录见 [CHANGELOG.md](CHANGELOG.md)。

- 保持 `fc` 内部命名兼容：新增功能优先扩展而非改名。
- 提交前运行 `npm test`（当前 104 项）。
- 不要提交 `node_modules`、`.state/`、`out/` 与任何密钥/`.env` 文件。
- 修改 spec/模板/场景时请补充对应测试。

## License

本项目仓库中目前**未包含 LICENSE 文件**，即尚未指定开源许可证；在许可证确定前默认保留所有权利。若你计划复用、分发或商用本项目代码，请先通过官网 [fcloop.com](https://fcloop.com) 或仓库 Issue 联系作者确认授权。

## 官方网站

- 官网：<https://fcloop.com>
- GitHub：<https://github.com/zhangxiaomingv/fcloop>
- 实录：<https://fcloop.com/demo.html> · 实测对比：<https://fcloop.com/compare.html>
