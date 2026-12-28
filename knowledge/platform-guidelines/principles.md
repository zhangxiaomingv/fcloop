# 平台规范（Platform Guidelines）

知识库版本：v1（2026-12）。以抖音/视频号等国内短视频平台通用审核规则为准。

## 1. 合规红线（任何 quality profile 都必须阻断）

- 禁止绝对化用语：`最 / 最优 / 最佳 / 顶级 / 绝对 / 100% / 国家级 / 唯一 / 第一` 等（`qc.mjs` 的合规词表为准）。
- 禁止站外导流：网址/域名、`微信`、`二维码`、`私信领`、`点击链接`、`加群`。
- 禁止营销品牌名堆砌；只写通用引导（关注我 / 先收藏这一条）。
- AI 生成声明：成片最后一个 CTA 必须明示「这条视频全程由 AI 生成」；发布文案 `description` 必须含「AI」声明。
- 不允许伪造事实/数字；原文没有的数据不得出现在口播或画面。

## 2. SEO 与发布包（默认 seo profile）

- `meta.search.keyword`：2–12 字，优先原文出现过的词。
- 标题必须包含 keyword：`meta.title = keyword｜标题`（当原标题不含 keyword 时自动拼接）。
- 首屏（第一个 beat 的 text/props）必须包含 keyword；`captions.emphasis` 必须包含 keyword。
- `meta.save.reason`：15–25 字收藏理由，必须存在。
- 末尾必须是带收藏/关注的 `card.cta`；`meta.search`/`meta.save`/`meta.series` 任一存在时，最后 beat 必须是该 CTA。
- `meta.series` 形如 `{name, episode:"S01E01", total, next?}`，episode 需匹配 `^S\d{2}E\d{2}$`。
- 发布包（publish.json）：`titles[0]` 含 keyword，`description` 80–150 字含 keyword 与 AI 声明，`hashtags` 4–8 个，`pinnedComment` 引导收藏/关注。

## 3. 封面 / 片头

- 封面是正片第一帧前的 0.8 秒静音大字帧（拼在正片前），不需要另传封面图。
- 封面标题/副标题要能脱离视频独立看懂；当前版本默认 `showLogo:false`、不显示右上角栏目标签（以 `meta` 配置为准）。

## 4. 平台差异备忘

- 抖音：发布权限对营销类内容收紧；成片交付后由用户人工发布，不做模拟登录/自动发布。
- 视频号：支持单账号定时发布。
- 不要使用任何绕过审核的表述（谐音、拆字、拼音替代禁用词会被判违规）。

## 5. 账号定位（当前产品方向）

- 「文章 → 视频」演示 + 教学型账号：展示 AI 全流程出片，片尾引导「想学 AI 出片，关注我」。
- 不装作真人实拍；明确说明由 AI 完成。
