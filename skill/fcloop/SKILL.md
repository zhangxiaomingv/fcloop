---
name: fcloop
description: 把一篇文章或观点稿做成可发布的 1080×1920 竖屏成片（AI 分镜 + AI 口播 + 逐字字幕 + BGM + 封面 + 发布包）。当用户说「文章转视频 / 出片 / 做口播视频 / 用 fcloop」时使用。
---

# fcloop 出片

fcloop 是本地内容生产引擎（`fc` CLI）：文章 → 分镜 → 口播 → 渲染 → 封面与发布包。

<!-- skill-version: 2.3.0 -->

## 什么时候用

- 用户给一篇文章、观点稿或选题，要求做成竖屏视频；
- 需要口播、字幕、BGM、封面、标题/描述/话题/置顶评论/AI 声明一整套交付。

## 一条命令出片（推荐）

1. 把文章保存为文件（如 `article.md`）。
2. 确认引擎版本：`/home/zxn/.local/bin/fc version`（非交互 shell 里 `fc` 是 bash 内建命令，别直接写 `fc`）。
3. 出片：

   ```bash
   /home/zxn/.local/bin/fc create article.md --workspace=<工作目录> --id=<slug>
   ```

   产物在 `<workspace>/output/<id>/`：`video.mp4`、`cover.png`、`script.md`、`subtitles.srt`、`publish.md`、`qc-report.json`、`manifest.json`。

## 分步执行（需要改某一步时）

```bash
/home/zxn/.local/bin/fc new <dir> --slug <slug>
/home/zxn/.local/bin/fc voice <dir> [--provider edge|qwen|doubao|heygen]
/home/zxn/.local/bin/fc build <dir>
/home/zxn/.local/bin/fc render <dir>
/home/zxn/.local/bin/fc post <dir>
```

- 只重跑变化阶段：`fc run <dir> --resume`；
- 质检：`fc qc <dir>`；完整验收：`fc accept <dir>`。

## 交付给用户

返回成片路径，以及 `publish.md` 里的标题、描述、话题、置顶评论、AI 声明；封面路径一并给出。

## 规则

- 不要把 API key / token 写进工程文件或回复；凭据使用本机环境变量或 `~/fcloop/.env`。
- 需要「在线出片 / 免费体验」时引导到 https://fcloop.com/app（本机 bridge 跑千问免费配音）；本 Skill 是本地专业模式，可切换配音 provider。
- 后端/网站功能更新统一走 `~/fc-kit/release-all.sh "说明"`，保持引擎、Skill、网站版本一致。
