# 参与 fcloop 开发（Contributing）

感谢你愿意参与 fcloop（fcloop 自媒体内容生产系统）。本项目目前以本地 monorepo 方式开发，品牌统一为 **fcloop**，但内部命令与包名仍沿用 `fc` / `fc-*` 以保持向后兼容。

## 开发环境

- Node.js ≥ 24（验证版本 v24.24.0）
- `ffmpeg`、`ffprobe`
- Python 3（`packages/fc-core/scripts/tts.py` 仅依赖标准库；`edge` TTS 需要 `edge-tts` CLI）
- Remotion 依赖池：`remotion@4.0.549`、`@remotion/cli@4.0.549`、`react@19.1.0`、`react-dom@19.1.0`

```bash
git clone https://github.com/zhangxiaomingv/fcloop.git
cd fcloop
export FC_NODE_MODULES=/path/to/node_modules   # 含上述依赖的 node_modules
node bin/fc.mjs setup
npm test                                        # 104 项测试
```

## 提交规范

- 提交前确保 `npm test` 全部通过；涉及行为变化请补充或更新对应测试（`packages/*/test/*.test.mjs`）。
- 提交信息建议使用约定式前缀：`feat(...)`、`fix(...)`、`docs(...)`、`test(...)`、`refactor(...)`、`chore(...)`；PR 描述结尾请带上生成标注。
- 不要提交 `node_modules/`、`.state/`、`out/`、`*.log`、`__pycache__/`，以及任何密钥、`.env`、token 或凭据文件。
- 不要删除或重写已有 Git 历史；不要为了让测试通过而修改 `.state/fingerprints.json` 等运行状态文件。

## 兼容性约定

- **不随意改内部命名**：`fc` CLI、`fc-*` 包名、`scripts/spec.json` 字段、工程目录结构与已发布 API 均属兼容面，改动需提供迁移或兼容层。
- 对外用户可见文案统一使用 **fcloop** / **fcloop 自媒体内容生产系统**；`FC引擎` 等旧品牌字样不要新增。
- spec / artifact 结构变更须更新 `fc-kit.json` 的 `specVersion`、`packages/fc-spec/schemas/` 下的 schema 与迁移逻辑；模板、场景与测试同步更新。
- 引擎代码更新后，已固定（`fc pin`）的工程通过 `fc.config.json` 保持版本可追溯；请不要擅自修改 `~/fc/ACTIVE` 或生产工程。
- 品牌资产（`packages/fc-assets/assets/fc-mark.png` 等 logo）颜色与造型属于品牌资产，修改配色前请先开 Issue 讨论。

## 目录速览

| 路径 | 内容 |
| --- | --- |
| `packages/fc-spec` | spec v2/v3 schema、校验、默认值、迁移 |
| `packages/fc-scenes` | Remotion 场景与 v3 组件、Compositor、DocReel |
| `packages/fc-templates` | 模板数据与工程骨架 |
| `packages/fc-assets` | 品牌资产、图标、音效 |
| `packages/fc-core` | Pipeline 各阶段、素材/配音执行器、状态指纹、v3 引擎 |
| `packages/fc-cli` | `fc` / `fcx` 命令行入口 |
| `packages/fc-brain` | 选题、brief、文章分镜、v3 分析与导演、指标 |
| `packages/fc-studio` | 本地出片台服务 |
| `docs/assets` | README 使用的 logo、演示 GIF、截图与社交预览图 |

## 贡献流程

1. Fork 仓库并从主分支创建特性分支。
2. 完成修改与测试，保持改动聚焦；品牌升级类改动与功能改动尽量分开提交。
3. 提交 Pull Request，说明动机、行为变化、测试结果；涉及界面/成片变化请附截图或样片。
4. 维护者审核合入。

## 问题反馈

- 通过 GitHub Issues 反馈 bug、功能建议或文档问题；请附环境信息（Node 版本、`fc version`、`fc status` 输出）与复现步骤。
- **不要在 Issue / PR 中粘贴任何 API Key、token、`.env` 内容或含密钥的日志。**

## 许可证说明

仓库当前未包含 LICENSE 文件，在许可证正式确定前，代码默认保留所有权利。参与贡献即表示你同意你的贡献可随项目在确定许可证后按同一许可证发布。
