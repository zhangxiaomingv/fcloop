---
name: fcloop
description: 把一篇文章或观点稿做成可发布的 1080×1920 竖屏成片（AI 分镜 + AI 口播 + 逐字字幕 + BGM + 封面 + 发布包）。当用户说「文章转视频 / 出片 / 做口播视频 / 用 fcloop」时使用。
---

# fcloop 出片

fcloop 是本地内容生产引擎（`fc` CLI）：文章 → 分镜 → 口播 → 渲染 → 封面与发布包。

<!-- skill-version: 2.4.4 -->

## 什么时候用

- 用户给一篇文章、观点稿或选题，要求做成竖屏视频；
- 需要口播、字幕、BGM、封面、标题/描述/话题/置顶评论/AI 声明一整套交付。

## 一条命令出片（推荐 · FC AI Director v4）

1. 把文章保存为文件（如 `article.md`）。
2. 确认引擎版本：`/home/zxn/.local/bin/fc version`（非交互 shell 里 `fc` 是 bash 内建命令，别直接写 `fc`）。
3. 生成 v4 工程（文章分析 → 五域知识库导演 → spec v4 → 动态组件生成）：

   ```bash
   /home/zxn/.local/bin/fc produce article.md <工程目录> [--orientation=vertical|horizontal] [--profile=seo|editorial|minimal]
   ```

4. 渲染出片：

   ```bash
   /home/zxn/.local/bin/fc run <工程目录>
   ```

   产物在 `<工程目录>/out/`：成片 mp4、`cover.png`、`qc-report.json`、`manifest.json`。

## 旧文档流（v2，仅兼容）

```bash
/home/zxn/.local/bin/fc create article.md --workspace=<工作目录> --id=<slug>
```

产物在 `<workspace>/output/<id>/`：`video.mp4`、`cover.png`、`script.md`、`subtitles.srt`、`publish.md`、`qc-report.json`、`manifest.json`。`--engine=v3` 已禁用。

## 竖屏手机界面规范

- 画布 1080×1920；内容区 y 230–1196（`main {x:54,y:230,w:972,h:966}`）；
- y 1196–1432 为字幕带（字幕 + 进度条）；底部 y 1432–1920（488px）为抖音/视频号 UI 安全区，不放内容；
- 右侧互动按钮列留 132px，正文右边界 ≤ x 948；不放 FC logo 与「含营销信息 / AI 生成」角标。

## 分步执行（需要改某一步时）

```bash
/home/zxn/.local/bin/fc new <dir> --slug <slug>          # 旧 v2 文档流
/home/zxn/.local/bin/fc voice <dir> [--provider edge|qwen|doubao|heygen]
/home/zxn/.local/bin/fc build <dir>
/home/zxn/.local/bin/fc render <dir>
/home/zxn/.local/bin/fc post <dir>
```

v4 工程可用 `fc run <工程目录> --resume` 续跑、`fc qc <工程目录>` 质检。

- 只重跑变化阶段：`fc run <dir> --resume`；
- 质检：`fc qc <dir>`；完整验收：`fc accept <dir>`。

## 交付给用户

返回成片路径，以及 `publish.md` 里的标题、描述、话题、置顶评论、AI 声明；封面路径一并给出。

## 规则

- 不要把 API key / token 写进工程文件或回复；凭据使用本机环境变量或 `~/fcloop/.env`。
- 需要「在线出片 / 免费体验」时引导到 https://fcloop.com/app（本机 bridge 跑千问免费配音）；本 Skill 是本地专业模式，可切换配音 provider。
- 后端/网站功能更新统一走 `~/fc-kit/release-all.sh "说明"`，保持引擎、Skill、网站版本一致。
