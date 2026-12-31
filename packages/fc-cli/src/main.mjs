#!/usr/bin/env node
// fcloop / fc Pipeline v2 统一入口（薄 CLI 层）：fc <cmd> <project> [--flags] [--json]
// 所有业务逻辑在 fc-core / fc-spec / fc-templates；本文件只做参数解析、打印与退出码。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseArgs, log, warn, resolveProject} from '../../fc-core/pipeline/common.mjs';
import {
  STAGES,
  versionInfo,
  projectStatus,
  pinProjects,
  newProject,
  setupEnv,
  runStage,
  runProject,
  bundleProject,
  createFromArticle,
  runBatch,
  acceptProject,
  selftestProject,
  addTopic,
  listTopics,
  pickTopic,
  getTopic,
  topicToArticle,
  useTopic,
  topicToBrief,
  importTopics,
  listIndustries,
  getIndustry,
  resolveIndustry,
  industryPromptBlock,
  topicComplianceHints,
  fetchTopics,
  HOT_SOURCES,
  briefProject,
  briefFromTopic,
  parseBriefJson,
  promptTemplate,
  STRUCTURE_NAMES,
  STRUCTURES,
  recordMetrics,
  weeklyReport,
  abReport,
  abPlan,
  metricsOverview,
  articleToBrief,
  articleToProject,
  articleToV3Project,
  articleToDirectorV4Project,
  articleToScript,
  writeScriptFiles,
  scriptEmphasis,
  deFillTranscript,
  transcribeMedia,
  isMediaFile,
  buildMediaIndex,
  resolveMediaLibrary,
  autoDetectMediaLibrary,
  writeBriefFile,
  readArticleFile,
  ARTICLE_DEFAULTS,
} from '../../fc-core/src/api.mjs';
import {
  SCENE_NAMES,
  COMPONENTS,
  COMPONENT_BY_ID,
  LAYOUT_PRESETS,
  LAYOUT_AREAS,
  MOTION_IN,
  MOTION_OUT,
  ASSET_KINDS,
  ASSET_ROLES,
  REGISTRY_THEMES,
  REGISTRY_TRANSITIONS,
  QUALITY_PROFILE_IDS,
  resolveQualityProfile,
} from '../../fc-spec/src/index.mjs';
import {specValidate, specMigrate, specSchema} from '../../fc-spec/src/commands.mjs';
import {listTemplates, getTemplate} from '../../fc-templates/src/index.mjs';

const HELP = `fc / fcx — fcloop 自媒体内容生产系统（fc 引擎 · Pipeline v2，声明式 spec → 一条命令出成片）
（bash 内建命令 fc 会抢占同名命令，交互里请用 fcx 或 ~/fc-kit/bin/fc.mjs；脚本里用绝对路径）

用法: fcx <command> <project-dir> [flags]    全局加 --json 输出机器可读结果（日志走 stderr）

  生产主版本：fcloop ${versionInfo().version} · spec v${versionInfo().specVersion}（版本/commit/依赖锁定见 fc version）

  fc new <dir> [--template <id>] [--name 标题] [--slug fc-demo] [--modules <node_modules>]
                             新建工程脚手架（fc-templates/skeleton，自动固定 kit 版本）
  fc pin <project> [project...]  把工程固定到当前 kit 版本/commit/specVersion（并补齐 specVersion）
  fc status [project]        查看 kit/pin/依赖/阶段状态（不改任何东西；无参数打印版本）
  fc version                 打印生产主版本 identity 与依赖锁定
  fc setup                   检查/链接共享 node_modules 与 fc-scenes 模块
  fc scenes                  列出可用场景名
  fc scene list [--json]     列出 spec v3 组件（id/名称/类别/是否需要素材/版式/动效）
  fc scene show <id>         打印一个 v3 组件的注册表定义（propsSchema/defaults/requiresAssets/amount）

  fc spec validate <p>       校验 scripts/spec.json（v2/v3/v4 schema + 场景/主题/转场语义）
  fc spec migrate  <p> [--write] [--to=v4]  旧 v1 / vo_spec → spec v2（默认；--to=v3|v4 升到对应版本；仅报告，--write 原子写回）
  fc spec schema   [v1|v2|v3|v4|artifact]  打印 JSON Schema
  fc template list           列出 spec 数据模板
  fc template show <id>      打印模板详情（含 spec）

  fc topic list [--status new|used|archived] [--structure <s>] [--industry=<id>]   选题库列表（按热度+新鲜度打分排序；--industry 加行业相关度分）
  fc topic add <标题|JSON> [--structure= --hook= --searchKeyword= --saveReason= --evidence= "证据｜来源" ...]
  fc topic import <file|-> [--format csv|json] [--upsert]   批量导入选题（CSV/JSON）
  fc topic pick [--structure= --tag= --minHeat=] [--industry=<id>] [--includeUsed] [--asBrief]   按打分挑一个待做选题（行业包加分 + 合规提示，仅提示不阻断）
  fc topic fetch [--industry=<id>] [--source=zhihu,baidu,toutiao,bilibili] [--limit=N] [--minMatch=] [--expand] [--maxExpand=5] [--timeout=ms] [--dry] [--json]
                              抓热榜 → 按行业关键词筛选打分 → 写入选题库（同 id 自动更新；--expand 用 LLM 改写成借势行业选题）
  fc topic use <id> <project>   标记选题已使用
  fc industry list [--json]   列出行业包（industries/<id>/industry.json）
  fc industry show [id]       打印行业包（定位/人群/痛点/钩子公式/内容矩阵/合规提示；默认 fcloop）
  fc brief <project> --from <brief.json|-> [--orientation=] [--template=] [--dry]
  fc brief <project> --topic <id> [--structure= --title= --hook= --searchKeyword= --saveReason=] [--dry]
                              brief → 合法 spec v2 写入 scripts/spec.json（工程不存在自动 fc new；旧 spec 备份 spec.bak.json）
                              必填 evidence/saveReason/searchKeyword；多结构: ${STRUCTURE_NAMES.join('|')}
  fc brief --prompt          打印给 LLM 用的分镜 brief 提示词模板（beats 自由分镜 + 场景目录 + 校验要求）
  fc article --from <article.txt|-> [--out brief.json] [--project <dir>] [--orientation=vertical|horizontal]
             [--model= --source= --title= --defaults=<json> --maxAttempts=3 --allowMedia] [--dry]
                             文章 → LLM 生成分镜 brief（beats）→ 校验（scene/text/props + AI 声明 CTA）→ brief.json；
                             给 --project 则顺手写 spec（工程不存在自动 fc new；默认存 <project>/scripts/brief.json）
                             LLM: FC_ARTICLE_API_KEY/FC_ARTICLE_BASE_URL（缺省用 ANTHROPIC_AUTH_TOKEN/ANTHROPIC_BASE_URL）
  fc create  <article.md|-> [--workspace=<dir>] [--id=project-001] [--out=output] [--work=projects]
                             [--engine=v2] [--orientation=vertical|horizontal] [--model= --source= --title= --template=] [--force]
                             一条命令自动出片：文章 → LLM 分镜+发布文案 → 配音 → 构建 → 渲染 → 封面 → QC → 交付包
                             （旧 --engine=v3 已禁用；新的 FC AI Director 用 fc produce）
                             → <workspace>/output/<id>/{video.mp4,cover.png,script.md,subtitles.srt,publish.md,qc-report.json,manifest.json}
  fc produce <article.md|-> <project> [--topic=<id>] [--orientation=vertical|horizontal] [--model= --source= --title= --defaults=<json>] [--profile=seo|editorial|minimal] [--industry=<id>] [--dry]
                             （--topic=<id> 时从选题库取题：先由 LLM 按行业包写成 article.md，再进 Director v4）
                             文章 → FC AI Director（spec v4：创意方向/叙事/视觉语言/分镜 + 动态组件 gen.* 自动生成/同步/降级）→ 写入工程
                             工程不存在/空目录自动 fc new；之后 fc run <project> 出片；--dry 只打印 spec 不写盘
  fc produce ... [--no-rewrite] [--run]  默认先跑 scriptwriter 把文章改写成口播稿（scripts/script.json|md）再交导演；--no-rewrite 跳过改写；--run 出 spec 后直接出片
  fc ingest <video|transcript.txt> <project> [--media= --orientation= --title= --model= --asrModel=small|medium] [--run]
                             视频/文章 → faster-whisper 本机转写 → 去口水 → scriptwriter 改写成口播稿 → Director v4 出 spec（--run 直接出片）
  fc media index <dir> [--out=<index.json>] [--dry]   扫描本地素材库（视频/图片）→ 写 <dir>/index.json（ffprobe 取时长/分辨率，文件名转 id/标签）
  fc media list <dir|index.json>   列出素材库条目（id/标题/标签/时长/画幅/路径）
  fc produce ... [--media=<dir|index.json>]  把本地素材库交给导演挑镜头（不给时自动探测文章/工程旁的 footage/ 或 media/）
  fc direct <article|-> <project>   [已禁用] 旧 Pipeline v3 单次直出链路；请改用 fc produce
  fc bundle  <p> [--bundleDir=<dir>]  把已出片工程打包成交付目录（不改视频；默认 <cwd>/output/<工程名>）

  fc assets  <p> [--force]   素材层：下载/缓存/裁图 + 许可清单（同一素材不重复下载）
  fc voice   <p> [--force] [--provider edge|qwen|doubao|heygen]
                             TTS + 自动响度归一化（文本/音色/语速变化才重做）
  fc build   <p>             时间轴/字幕/转场/SFX/BGM 包络 → src/data.generated.json
  fc preview <p> [--beat a,b]  渲染代表帧 + 拼图 → out/preview/sheet.jpg
  fc render  <p> [--concurrency=4] [--crf=20]  Remotion 渲染 raw 成片（原子落盘，可续跑）
  fc post    <p> [--noDeliver] [--deliverDir=<dir>]  封面 still + 0.8s 封面拼接 + 交付拷贝 + manifest（原子落盘）
  fc qc      <p> [--frames] [--review] [--reviewStrict] [--strict] [--final path] [--allowSimilar]  自动质检（非 0 即门禁失败；--review 抽帧拼图送多模态 LLM 审片，问题默认只提醒）
  fc accept  <p>             完整验收：连跑两次验证零重做/零覆盖 + 视觉/字幕/配音/封面/BGM/QC/交付 → out/accept-report.json
  fc selftest [base]         可重复构建自检：指定阶段续跑/中断恢复/批量失败隔离/资源控制/并发安全/版本守卫
  fc run     <p> [--force] [--from=<stage>] [--to=<stage>] [--resume] [--skip=a,b]
                             全流程：assets→voice→build→preview→render→post→qc
                             --from=post 从指定阶段续跑；--resume 跳过已完成/未变化阶段
  fc batch <list.json> [--jobs=2] [--resume] [--force] [--allowSimilar] [--out=result.json]
                             批量：list = ["/path/a", {"project":"/path/b","flags":{}}] 或 {projects:[...]}
                             每项目独立子进程 + 独立工程锁；失败隔离；--jobs 控制并发上限
                             批量前同质化预检 + 重复工程/重复交付文件预检
  fc metrics record [<project>] --window=24h|3d|7d [--title= --template= --structure= --hook= --cover= --duration=]
                     [--views= --retention= --completion= --likes= --comments= --favorites= --shares= --follows= --searchShare=]
                     [--published= --variant=A --abType=hook|cover --note=]   录入发布后指标（写回 .state/metrics.json；同 id 覆盖）
  fc metrics report [--days=7] [--window=7d]   周报：按模板/结构/hook/封面/时长聚合 + 头部/尾部片
  fc metrics ab [hook|cover]                   A/B 变体报告（每组 ≥3 条给胜出建议）
  fc metrics plan <project> [--out=]           生成 3 版 hook + 3 版封面方案 → out/ab-plan.json
  合规：spec.meta.disclosure = {marketing: true, ai: false} → 成片/封面常驻「含营销信息」「AI 生成」
`;

function cmdSpec(sub, flags) {
  const sc = sub[0];
  if (sc === 'validate') {
    if (!sub[1]) throw new Error('用法: fc spec validate <project-dir>');
    const root = resolveProject(sub[1]);
    const res = specValidate(root);
    if (res.ok) {
      console.log(`✔ spec 校验通过（v${res.version}${res.version === 4 ? '（scenes）' : ''}，${res.beats} beats，场景: ${res.scenes.join(', ')}）`);
      res.warnings.forEach((w) => warn(w));
    } else {
      res.errors.forEach((e) => console.error(`  ✗ ${e}`));
      if (res.migrate) console.error(`  提示: 运行 fc spec migrate ${root} --write`);
      process.exitCode = 1;
    }
    return res;
  }
  if (sc === 'migrate') {
    if (!sub[1]) throw new Error('用法: fc spec migrate <project-dir> [--write] [--to=v4]');
    const root = resolveProject(sub[1]);
    const res = specMigrate(root, {write: !!flags.write, to: flags.to});
    if (!res.ok) {
      res.errors.forEach((e) => console.error(`  ✗ ${e}`));
      process.exitCode = 1;
      return res;
    }
    const head =
      res.report.fromVersion === res.report.toVersion
        ? `spec 已是 v${res.report.toVersion}`
        : `spec 已迁移 v${res.report.fromVersion} → v${res.report.toVersion}`;
    log(`${head}${res.written ? `（已写入 ${res.file}）` : res.changed ? '（未写入；加 --write 落盘）' : ''}`);
    res.report.changes.forEach((c) => log(`  - ${c}`));
    return res;
  }
  if (sc === 'schema') {
    const res = specSchema(sub[1]);
    if (!res.ok) {
      res.errors.forEach((e) => console.error(`  ✗ ${e}`));
      process.exitCode = 1;
      return res;
    }
    if (res.schema) console.log(JSON.stringify(res.schema, null, 2));
    else console.log(res.schemas.join('\n'));
    return res;
  }
  throw new Error('用法: fc spec <validate|migrate|schema> ...');
}

function cmdTemplate(sub) {
  const sc = sub[0] || 'list';
  if (sc === 'list') {
    const templates = listTemplates();
    for (const t of templates) {
      console.log(`${t.id.padEnd(18)} ${String(t.orientation || '').padEnd(10)} ${String(t.theme || '').padEnd(7)} ${t.name} — ${t.description}`);
    }
    return {templates};
  }
  if (sc === 'show') {
    if (!sub[1]) throw new Error('用法: fc template show <id>');
    const tpl = getTemplate(sub[1]);
    console.log(JSON.stringify(tpl, null, 2));
    return tpl;
  }
  throw new Error('用法: fc template <list|show <id>>');
}

async function cmdTopic(sub, flags) {
  const sc = sub[0] || 'list';
  if (sc === 'list') {
    const industry = resolveIndustry(flags.industry);
    const topics = listTopics({status: flags.status, structure: flags.structure, tag: flags.tag, all: !!flags.all, industry});
    if (flags.json) return {topics};
    if (!topics.length) console.log('选题库为空（fc topic add 或 fc topic import 添加）');
    for (const t of topics) {
      console.log(`${t.id.padEnd(18)} ${String(t.structure).padEnd(8)} ${String(t.status).padEnd(8)} heat=${String(t.heat).padEnd(4)} score=${String(t.score).padEnd(6)}${industry ? ` 行业+${t.industryBonus}` : ''} ${t.title}${t.searchKeyword ? `  [搜:${t.searchKeyword}]` : ''}`);
    }
    return {topics};
  }
  if (sc === 'add') {
    let input;
    const first = sub[1];
    if (first && String(first).trim().startsWith('{')) {
      try {
        input = JSON.parse(first);
      } catch (e) {
        throw new Error(`topic JSON 解析失败: ${e.message}`);
      }
    } else {
      input = {title: sub.slice(1).join(' ').trim() || flags.title};
      for (const k of ['id', 'structure', 'hook', 'audience', 'goal', 'painPoint', 'searchKeyword', 'saveReason', 'evidence', 'hotWord', 'heat', 'source', 'tags', 'note', 'orientation', 'status']) {
        if (flags[k] !== undefined && flags[k] !== true) input[k] = flags[k];
      }
    }
    const res = addTopic(input, {update: !!flags.upsert});
    log(`${res.updated ? '已更新' : '已添加'}选题 ${res.topic.id}（${res.topic.structure} / ${res.topic.title}）`);
    return res;
  }
  if (sc === 'import') {
    const file = sub[1];
    if (!file) throw new Error('用法: fc topic import <file|-> [--format csv|json] [--upsert]');
    const text = file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(file), 'utf8');
    const format = flags.format || (file !== '-' && file.toLowerCase().endsWith('.csv') ? 'csv' : 'json');
    const items = format === 'json' ? parseBriefJson(text) : text;
    const res = importTopics(items, {format, upsert: !!flags.upsert});
    log(`导入完成: 共 ${res.total} 条，新增 ${res.added}，更新 ${res.updated}，失败 ${res.errors.length}`);
    res.errors.forEach((e) => warn(`第 ${e.index + 1} 行: ${e.error}`));
    return res;
  }
  if (sc === 'pick') {
    const industry = resolveIndustry(flags.industry);
    const topic = pickTopic({structure: flags.structure, tag: flags.tag, minHeat: flags.minHeat, includeUsed: !!flags.includeUsed, industry});
    if (!topic) {
      warn('没有符合条件的可用选题（试试放宽 --structure / --includeUsed，或先 fc topic add）');
      return {topic: null};
    }
    if (flags.asBrief) {
      const brief = topicToBrief(topic);
      console.log(JSON.stringify(brief, null, 2));
      return {topic, brief};
    }
    if (!flags.json) {
      console.log(`${topic.id}  ${topic.structure}  heat=${topic.heat}  score=${topic.score}`);
      console.log(`  标题: ${topic.title}`);
      if (topic.hook) console.log(`  钩子: ${typeof topic.hook === 'string' ? topic.hook : topic.hook.text || JSON.stringify(topic.hook)}`);
      if (topic.searchKeyword) console.log(`  搜索词: ${topic.searchKeyword}`);
      if (topic.saveReason) console.log(`  收藏理由: ${topic.saveReason}`);
      if (topic.evidence?.length) console.log(`  证据: ${topic.evidence.map((e) => `${e.text}｜${e.source || '（缺来源）'}`).join('；')}`);
      if (topic.reason?.industry) console.log(`  行业: ${topic.reason.industry}（相关度 +${topic.reason.industryBonus}）`);
      if (topic.reason?.complianceHints?.length) for (const h of topic.reason.complianceHints) console.log(`  提示: ${h}`);
      console.log(`  下一步: fc brief <project> --topic ${topic.id}`);
    }
    return {topic};
  }
  if (sc === 'fetch') {
    const industry = resolveIndustry(flags.industry, {fallback: 'fcloop'});
    const sources = flags.source && flags.source !== true ? String(flags.source).split(',').map((x) => x.trim()).filter(Boolean) : industry.hotSources || Object.keys(HOT_SOURCES);
    log(`行业包: ${industry.id}（${industry.name}）· 热点源: ${sources.join(', ')}`);
    const res = await fetchTopics({
      industry,
      sources,
      limit: flags.limit ? Number(flags.limit) : 0,
      minMatch: flags.minMatch !== undefined && flags.minMatch !== true ? Number(flags.minMatch) : 8,
      timeoutMs: flags.timeout ? Number(flags.timeout) : 10000,
      expand: !!flags.expand,
      maxExpand: flags.maxExpand ? Number(flags.maxExpand) : 5,
      dryRun: !!flags.dry,
    });
    for (const e of res.errors) warn(`源 ${e.source}: ${e.error}`);
    if (!flags.json) {
      console.log(`抓取 ${res.total} 条，行业匹配 ${res.matched} 条${flags.dry ? '（dry，未入库）' : `，新增 ${res.added}，更新 ${res.updated}`}`);
      for (const t of res.topics) {
        console.log(`${String(t.id).padEnd(22)} ${String(t.structure).padEnd(8)} heat=${String(t.heat).padEnd(4)} ${t.matchScore ? `行业+${t.matchScore} ` : ''}${t.title}  [${t.source || ''}${t.hotWord ? `·${t.hotWord}` : ''}]`);
      }
      for (const h of res.hints) console.log(`  提示 ${h.title}: ${h.hints.join('；')}`);
      if (!res.topics.length) console.log('没有匹配到行业相关热点（可放宽 --minMatch / 换 --source；或 --dry 看看各源抓到多少条）');
    }
    return res;
  }
  if (sc === 'use') {
    const id = sub[1];
    if (!id) throw new Error('用法: fc topic use <id> <project>');
    const t = useTopic(id, {project: sub[2] ? path.resolve(sub[2]) : undefined});
    log(`选题 ${t.id} 已标记 used（第 ${t.useCount} 次）`);
    return {topic: t};
  }
  throw new Error('用法: fc topic <list|add|import|fetch|pick|use> ...');
}

function cmdIndustry(sub, flags) {
  const sc = sub[0] || 'list';
  if (sc === 'list') {
    const items = listIndustries();
    if (!flags.json) {
      if (!items.length) console.log(`没有行业包（目录 ${path.join(process.cwd(), 'industries')}；可新建 industries/<id>/industry.json）`);
      for (const it of items) console.log(`${it.id.padEnd(14)} ${it.name}  ${it.category ? `[${it.category}]` : ''}  ${it.positioning || ''}`);
    }
    return {industries: items};
  }
  if (sc === 'show') {
    const ind = resolveIndustry(sub[1] || flags.id, {fallback: 'fcloop'});
    if (!flags.json) {
      console.log(`行业包: ${ind.id}（${ind.name}）`);
      console.log(`定位: ${ind.positioning}`);
      if (ind.audience) console.log(`人群: ${ind.audience}`);
      if (ind.pains?.length) console.log(`痛点: ${ind.pains.join('；')}`);
      if (ind.sellingPoints?.length) console.log(`卖点: ${ind.sellingPoints.join('；')}`);
      if (ind.forbiddenPositioning?.length) console.log(`禁用定位: ${ind.forbiddenPositioning.join('、')}`);
      if (ind.searchKeywords?.length) console.log(`搜索词: ${ind.searchKeywords.join('、')}`);
      if (ind.hotSources?.length) console.log(`热点源: ${ind.hotSources.join(', ')}`);
      if (ind.contentMatrix?.length) for (const c of ind.contentMatrix) console.log(`  栏目 ${c.column}｜${c.share}｜${c.duration || ''}｜${c.desc || ''}`);
      if (ind.hookFormulas?.length) for (const h of ind.hookFormulas) console.log(`  钩子 [${h.name}] ${h.template}${h.example ? `  例：${h.example}` : ''}`);
      if (ind.structures) console.log(`结构倾向: ${Object.entries(ind.structures).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' ')}`);
      if (ind.complianceHints?.length) for (const c of ind.complianceHints) console.log(`  提示: ${c}`);
    }
    return {industry: ind};
  }
  throw new Error('用法: fc industry <list|show> [id]');
}

async function cmdBrief(args, flags) {
  if (flags.prompt) {
    console.log(promptTemplate());
    return {prompt: promptTemplate(), structures: STRUCTURE_NAMES};
  }
  if (!args[0]) throw new Error('用法: fc brief <project> (--from <brief.json|-> | --topic <id>) [--dry]；fc brief --prompt');
  if (flags.topic && flags.from) throw new Error('不要同时传 --topic 和 --from');
  if (!flags.topic && !flags.from) throw new Error('缺少 --from <brief.json|-> 或 --topic <id>（fc brief --prompt 可打印提示词模板）');
  const projectDir = args[0];
  const overrides = {};
  for (const k of ['title', 'structure', 'hook', 'searchKeyword', 'saveReason', 'audience', 'goal', 'orientation']) {
    if (flags[k] !== undefined && flags[k] !== true) overrides[k] = flags[k];
  }
  let res;
  if (flags.topic) {
    const {orientation, ...ov} = overrides;
    res = await briefFromTopic(projectDir, String(flags.topic), {orientation: orientation || flags.orientation, template: flags.template, dry: !!flags.dry, overrides: ov});
  } else {
    let text;
    if (flags.from === '-') text = fs.readFileSync(0, 'utf8');
    else {
      const file = path.resolve(String(flags.from));
      if (!fs.existsSync(file)) throw new Error(`找不到 brief 文件: ${file}`);
      text = fs.readFileSync(file, 'utf8');
    }
    const brief = {...parseBriefJson(text), ...overrides};
    res = await briefProject(projectDir, brief, {orientation: flags.orientation, template: flags.template, dry: !!flags.dry});
  }
  if (res.dry) {
    console.log(JSON.stringify(res.spec, null, 2));
    return res;
  }
  log(`${res.created ? '已新建工程并写入' : '已写入'} spec: ${res.specFile}`);
  log(`标题=${res.title} · 结构=${res.structure}(${STRUCTURES[res.structure]?.label || ''}) · 搜索词=${res.keyword} · beats: ${res.beats.join(' → ')}`);
  if (res.backup) log(`旧 spec 已备份: ${res.backup}`);
  if (res.topic) log(`选题 ${res.topic.id} 已标记 used`);
  console.log(`  下一步: fc run ${res.dir}`);
  return res;
}

async function cmdArticle(args, flags) {
  if (!flags.from) throw new Error('用法: fc article --from <article.txt|-> [--out brief.json] [--project <dir>] [--orientation=] [--model=] [--source=] [--dry]');
  const article = readArticleFile(String(flags.from));
  if (!article.trim()) throw new Error(`文章内容为空: ${flags.from}`);
  let defaults = {};
  if (flags.defaults) {
    const f = path.resolve(String(flags.defaults));
    if (!fs.existsSync(f)) throw new Error(`找不到 defaults 文件: ${f}`);
    defaults = JSON.parse(fs.readFileSync(f, 'utf8'));
  }
  const opts = {
    orientation: flags.orientation ? String(flags.orientation) : undefined,
    template: flags.template,
    model: flags.model ? String(flags.model) : undefined,
    source: flags.source !== undefined && flags.source !== true ? String(flags.source) : '',
    title: flags.title !== undefined && flags.title !== true ? String(flags.title) : '',
    defaults,
    maxTokens: flags.maxTokens ? Number(flags.maxTokens) : undefined,
    maxAttempts: flags.maxAttempts ? Number(flags.maxAttempts) : 3,
    allowMedia: !!flags.allowMedia,
    dry: !!flags.dry,
    log: (m) => log(m),
  };
  const projectDir = flags.project && flags.project !== true ? String(flags.project) : null;
  let res;
  if (projectDir) res = await articleToProject(projectDir, article, opts);
  else res = await articleToBrief(article, opts);

  const outFile = flags.out && flags.out !== true ? String(flags.out) : projectDir ? path.join(path.resolve(projectDir), 'scripts', 'brief.json') : null;
  const brief = res.brief;
  if (outFile && !flags.dry) {
    const abs = writeBriefFile(outFile, brief);
    log(`brief 已写入: ${abs}`);
  }
  if (res.project?.dry) {
    console.log(JSON.stringify(res.project.spec, null, 2));
    return res;
  }
  if (!projectDir && !outFile) console.log(JSON.stringify(brief, null, 2));

  log(`标题=${brief.title} · 结构=${brief.structure || 'opinion'}(${STRUCTURES[brief.structure || 'opinion']?.label || ''}) · 搜索词=${brief.searchKeyword}`);
  log(`beats: ${(brief.beats || []).map((b) => `${b.scene}${b.id ? `(${b.id})` : ''}`).join(' → ')}`);
  log(`model=${res.model} · 尝试=${res.attempts} 次${res.usage?.output_tokens ? ` · 输出 ${res.usage.output_tokens} tokens` : ''}`);
  if (res.project && !res.project.dry) {
    log(`spec 已写入: ${res.project.specFile}`);
    if (res.project.backup) log(`旧 spec 已备份: ${res.project.backup}`);
    console.log(`  下一步: fc run ${res.project.dir}`);
  } else if (!projectDir) {
    console.log(`  下一步: fc brief <project> --from ${outFile || 'brief.json'}`);
  }
  return res;
}

async function cmdDirect(args, flags) {
  throw new Error('fc direct 已禁用：旧 Pipeline v3 单次直出链路停止使用；请改用 fc produce <article.md|-> <project>（FC AI Director · spec v4）');
}

async function cmdDirectLegacy(args, flags) {
  const article = args[0];
  const projectDir = args[1];
  if (!article || article === true || !projectDir || projectDir === true) {
    throw new Error('用法: fc direct <article.md|-> <project> [--orientation=] [--model=] [--source=] [--title=] [--defaults=] [--profile=seo|editorial|minimal] [--dry]');
  }
  const text = readArticleFile(String(article));
  if (!text.trim()) throw new Error(`文章内容为空: ${article}`);
  let defaults = {};
  if (flags.defaults) {
    const f = path.resolve(String(flags.defaults));
    if (!fs.existsSync(f)) throw new Error(`找不到 defaults 文件: ${f}`);
    defaults = JSON.parse(fs.readFileSync(f, 'utf8'));
  }
  if (flags.profile !== undefined && flags.profile !== true) {
    const prof = resolveQualityProfile({quality_control: {profile: String(flags.profile)}});
    defaults = {...defaults, quality_control: {...(defaults.quality_control || {}), profile: prof.id}};
  } else if (defaults.quality_control?.profile) {
    resolveQualityProfile(defaults);
  }
  const opts = {
    orientation: flags.orientation ? String(flags.orientation) : undefined,
    model: flags.model ? String(flags.model) : undefined,
    source: flags.source !== undefined && flags.source !== true ? String(flags.source) : '',
    title: flags.title !== undefined && flags.title !== true ? String(flags.title) : '',
    defaults,
    maxTokens: flags.maxTokens ? Number(flags.maxTokens) : undefined,
    maxAttempts: flags.maxAttempts ? Number(flags.maxAttempts) : 3,
    dry: !!flags.dry,
    log: (m) => log(m),
  };
  const res = await articleToV3Project(String(projectDir), text, opts);
  const spec = res.spec;
  log(`标题=${spec.meta?.title} · 结构=${spec.meta?.structure || 'opinion'} · 搜索词=${spec.meta?.search?.keyword || ''} · 档位=${spec.quality_control?.profile || 'seo'}`);
  if (spec.quality_control?.profile) log(`quality profile: ${spec.quality_control.profile}（可选 ${QUALITY_PROFILE_IDS.join(', ')}）`);
  log(`beats: ${res.project.beats ? res.project.beats.map((c, i) => `${c}#${spec.beats[i]?.id || i + 1}`).join(' → ') : (spec.beats || []).map((b) => b.visual?.component || b.scene).join(' → ')}`);
  log(`model=${res.model} · 分析 ${res.analystAttempts || 1} 次 · 分镜 ${res.attempts} 次${res.usage?.output_tokens ? ` · 输出 ${res.usage.output_tokens} tokens` : ''}`);
  if (flags.dry || res.project.dry) {
    console.log(JSON.stringify(spec, null, 2));
    return res;
  }
  log(`v3 spec 已写入: ${res.project.specFile}`);
  if (res.project.backup) log(`旧 spec 已备份: ${res.project.backup}`);
  log(`content-analysis.json: ${path.join(res.project.dir, 'scripts', 'content-analysis.json')}`);
  log(`director-plan.json:    ${path.join(res.project.dir, 'scripts', 'director-plan.json')}`);
  console.log(`  下一步: fc run ${res.project.dir}`);
  return res;
}

async function cmdMedia(args, flags) {
  const action = args[0];
  const input = args[1];
  if (!action || action === 'help' || !['index', 'list'].includes(action)) {
    throw new Error('用法: fc media index <dir> [--out=index.json] [--dry] | fc media list <dir|index.json>');
  }
  if (!input || input === true) throw new Error('缺少素材目录或 index.json');
  if (action === 'index') {
    const idx = buildMediaIndex(String(input), {write: !flags.dry, out: flags.out && flags.out !== true ? String(flags.out) : null});
    log(`素材库索引: ${idx.indexFile} · ${idx.entries.length} 条${flags.dry ? '（dry，未写入）' : ''}`);
    for (const e of idx.entries) console.log(`  ${e.id} | ${e.title} | ${e.kind} ${e.duration}s ${e.w}x${e.h} ${e.orientation}`);
    return idx;
  }
  const lib = resolveMediaLibrary(String(input));
  log(`素材库: ${lib.source} · ${lib.entries.length} 条`);
  for (const e of lib.entries) {
    console.log(`${e.id} | ${e.title} | ${(e.tags || []).join(',')} | ${e.kind} | ${e.duration}s | ${e.orientation} ${e.w}x${e.h} | ${e.path}`);
  }
  return {source: lib.source, count: lib.entries.length, entries: lib.entries};
}

async function cmdIngest(args, flags) {
  const input = args[0];
  const projectDir = args[1];
  if (!input || input === true || !projectDir || projectDir === true) {
    throw new Error('用法: fc ingest <video|transcript.txt> <project> [--media=<dir|index.json>] [--orientation=vertical|horizontal] [--title=] [--model=] [--asrModel=small|medium] [--no-rewrite] [--run]');
  }
  const inAbs = path.resolve(String(input));
  if (!fs.existsSync(inAbs)) throw new Error(`找不到输入文件: ${inAbs}`);
  const dirAbs = path.resolve(String(projectDir));
  // cmdProduce 要求工程目录为空（首次创建），所以转写/口播稿先写到临时目录，出完 spec 再并入工程 scripts/
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-ingest-'));
  const scriptsDir = path.join(stageDir, 'scripts');
  fs.mkdirSync(scriptsDir, {recursive: true});
  const isMedia = isMediaFile(inAbs);
  let sourceText = '';
  if (isMedia) {
    const asrModel = flags.asrModel && flags.asrModel !== true ? String(flags.asrModel) : 'small';
    const asrInfo = await transcribeMedia(inAbs, {model: asrModel, outFile: path.join(scriptsDir, 'transcript.json'), log: (m) => log(m)});
    sourceText = String(asrInfo.text || '');
    if (!sourceText.trim()) throw new Error(`语音识别没有识别到文字: ${inAbs}`);
    fs.writeFileSync(path.join(scriptsDir, 'transcript.txt'), sourceText + '\n');
    log(`转写稿: ${asrInfo.segments?.length || 0} 段 · 时长 ${asrInfo.duration || '?'}s · model=${asrInfo.model}（${scriptsDir}）`);
  } else {
    sourceText = readArticleFile(inAbs);
    if (!sourceText.trim()) throw new Error(`输入内容为空: ${inAbs}`);
    fs.writeFileSync(path.join(scriptsDir, 'transcript.txt'), sourceText + '\n');
  }
  const de = deFillTranscript(sourceText);
  const defilled = de.text || sourceText;
  fs.writeFileSync(path.join(scriptsDir, 'defilled.txt'), defilled + '\n');
  if (de.removed.length) {
    log(`去口水: 删掉 ${de.removed.length} 类（${de.removed.slice(0, 8).join('、')}${de.removed.length > 8 ? '…' : ''}）`);
  }
  const ori = flags.orientation && flags.orientation !== true ? String(flags.orientation) : 'vertical';
  const scriptRes = await articleToScript(defilled, {
    model: flags.model ? String(flags.model) : undefined,
    title: flags.title !== undefined && flags.title !== true ? String(flags.title) : '',
    sourceKind: isMedia ? 'transcript' : 'article',
    orientation: ori,
    log: (m) => log(m),
  });
  for (const w of scriptRes.warnings || []) log(`口播稿提醒: ${w}`);
  const sf = writeScriptFiles(stageDir, scriptRes, {title: '', sourceKind: isMedia ? 'transcript' : 'article', model: scriptRes.model});
  let mediaArg = flags.media !== undefined && flags.media !== true ? String(flags.media).trim() : '';
  if (!mediaArg) {
    mediaArg = autoDetectMediaLibrary([path.dirname(inAbs), dirAbs]) || '';
    if (mediaArg) log(`素材库: 自动发现 ${mediaArg}`);
  }
  const passFlags = {...flags, 'no-rewrite': true, orientation: ori};
  delete passFlags.media;
  if (mediaArg) passFlags.media = mediaArg;
  try {
    const res = await cmdProduce([sf.mdFile, dirAbs], passFlags);
    const dst = path.join(dirAbs, 'scripts');
    fs.mkdirSync(dst, {recursive: true});
    for (const f of ['transcript.json', 'transcript.txt', 'defilled.txt', 'script.json', 'script.md']) {
      const src = path.join(scriptsDir, f);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dst, f));
    }
    log(`转写稿/口播稿已并入: ${dst}（transcript.txt · defilled.txt · script.md）`);
    return res;
  } finally {
    try {
      fs.rmSync(stageDir, {recursive: true, force: true});
    } catch {}
  }
}

async function cmdProduce(args, flags) {
  const topicId = flags.topic !== undefined && flags.topic !== true ? String(flags.topic).trim() : '';
  const article = topicId ? null : args[0];
  const projectDir = topicId ? args[0] : args[1];
  if ((!topicId && (!article || article === true)) || !projectDir || projectDir === true) {
    throw new Error('用法: fc produce <article.md|-> <project> [--topic=<id>] [--orientation=] [--model=] [--source=] [--title=] [--defaults=] [--profile=seo|editorial|minimal] [--industry=<id>] [--dry]');
  }
  // 行业包（--industry 或 FC_INDUSTRY）：口径注入 analyst/director prompt，合规提示仅作提示不阻断
  let industry = null;
  let industryBlock = '';
  if ((flags.industry !== undefined && flags.industry !== true) || process.env.FC_INDUSTRY || topicId) {
    industry = resolveIndustry(flags.industry, {fallback: topicId ? 'fcloop' : ''});
    industryBlock = industryPromptBlock(industry);
    log(`行业包: ${industry.id}（${industry.name}）· 已注入导演/分析提示（不阻断）`);
  }
  let text = '';
  let topic = null;
  if (topicId) {
    topic = getTopic(topicId);
    const gen = await topicToArticle(topic, industry, {model: flags.model ? String(flags.model) : undefined});
    text = gen.article;
    log(`选题: ${topic.id} · ${topic.title}（结构=${gen.structure}）`);
    log(`已按选题生成原稿: ${gen.article.replace(/\s+/g, '').length} 字 · 搜索词=${gen.keyword} · model=${gen.model || '-'}`);
  } else {
    text = readArticleFile(String(article));
    if (!text.trim()) throw new Error(`文章内容为空: ${article}`);
  }
  let defaults = {};
  if (flags.defaults) {
    const f = path.resolve(String(flags.defaults));
    if (!fs.existsSync(f)) throw new Error(`找不到 defaults 文件: ${f}`);
    defaults = JSON.parse(fs.readFileSync(f, 'utf8'));
  }
  if (flags.profile !== undefined && flags.profile !== true) {
    const prof = resolveQualityProfile({quality_control: {profile: String(flags.profile)}});
    defaults = {...defaults, quality_control: {...(defaults.quality_control || {}), profile: prof.id}};
  } else if (defaults.quality_control?.profile) {
    resolveQualityProfile(defaults);
  }
  const oriForScript = flags.orientation && flags.orientation !== true ? String(flags.orientation) : defaults.orientation || ARTICLE_DEFAULTS.orientation || 'vertical';
  const doRewrite = !(flags['no-rewrite'] || flags.noRewrite) && !['0', 'false', 'off'].includes(String(flags.rewrite ?? '').toLowerCase());
  let scriptRes = null;
  if (doRewrite) {
    scriptRes = await articleToScript(text, {
      model: flags.model ? String(flags.model) : undefined,
      title: flags.title !== undefined && flags.title !== true ? String(flags.title) : '',
      sourceKind: topicId ? 'topic' : 'article',
      orientation: oriForScript,
      log: (m) => log(m),
    });
    text = scriptRes.script.voiceover;
    const em = [...new Set([...(ARTICLE_DEFAULTS.captions?.emphasis || []), ...(defaults.captions?.emphasis || []), ...scriptEmphasis(scriptRes)])];
    defaults = {...defaults, captions: {...(defaults.captions || {}), emphasis: em}};
    for (const w of scriptRes.warnings || []) log(`口播稿提醒: ${w}`);
  }
  const minGenerated = industry && Number(industry.genComponentsMin) > 1 ? Number(industry.genComponentsMin) : 1;
  const minScreenshots = industry && Number(industry.minScreenshots) > 0 ? Number(industry.minScreenshots) : 0;
  const minInfoScenes = industry && Number(industry.minInfoScenes) > 0 ? Number(industry.minInfoScenes) : 0;
  const shotCatalog = industry?.materialShots?.length ? industry.materialShots : null;
  let mediaArg = flags.media !== undefined && flags.media !== true ? String(flags.media).trim() : '';
  if (!mediaArg) {
    const near = [];
    if (!topicId && article && article !== true) near.push(path.dirname(path.resolve(String(article))));
    near.push(path.resolve(String(projectDir)));
    mediaArg = autoDetectMediaLibrary(near) || '';
    if (mediaArg) log(`素材库: 自动发现 ${mediaArg}`);
  }
  const opts = {
    orientation: flags.orientation ? String(flags.orientation) : undefined,
    model: flags.model ? String(flags.model) : undefined,
    engineerModel: flags.engineerModel ? String(flags.engineerModel) : undefined,
    source: flags.source !== undefined && flags.source !== true ? String(flags.source) : topic?.source || '',
    title: flags.title !== undefined && flags.title !== true ? String(flags.title) : '',
    industry: industryBlock,
    minGenerated,
    minScreenshots,
    minInfoScenes,
    shotCatalog,
    mediaLibrary: mediaArg || null,
    defaults,
    maxTokens: flags.maxTokens ? Number(flags.maxTokens) : undefined,
    maxAttempts: flags.maxAttempts ? Number(flags.maxAttempts) : 5,
    maxEngineerAttempts: flags.maxEngineerAttempts ? Number(flags.maxEngineerAttempts) : 2,
    dry: !!flags.dry,
    log: (m) => log(m),
  };
  const res = await articleToDirectorV4Project(String(projectDir), text, opts);
  if (industry) {
    const hints = topicComplianceHints({title: res.spec?.meta?.title || '', searchKeyword: res.spec?.meta?.search?.keyword || '', saveReason: res.spec?.meta?.save?.reason || ''}, industry);
    if (hints.length) {
      res.industryHints = hints;
      for (const h of hints) warn(`提示: ${h}`);
    }
  }
  if (!flags.dry && !res.project?.dry) {
    // 口播稿落盘：scripts/script.json + scripts/script.md（导演逐字使用的口播稿）
    const dirAbs = path.resolve(String(projectDir));
    if (scriptRes && res.project?.dir) {
      const sf = writeScriptFiles(res.project.dir, scriptRes, {title: res.spec?.meta?.title || '', sourceKind: topicId ? 'topic' : 'article', model: scriptRes.model});
      if (sf) log(`口播稿已写入: ${sf.mdFile}（结构化: ${sf.jsonFile}）`);
    }
    // 选题模式：把生成的原文与来源落在工程目录，便于回溯与重跑
    if (topicId) {
      const articlePath = path.join(dirAbs, 'article.md');
      if (!fs.existsSync(articlePath)) {
        fs.mkdirSync(dirAbs, {recursive: true});
        fs.writeFileSync(articlePath, text + '\n');
        log(`原稿已保存: ${articlePath}`);
      }
      fs.writeFileSync(path.join(dirAbs, 'scripts', 'topic.json'), JSON.stringify({topic, keyword: res.spec?.meta?.search?.keyword || '', industry: industry?.id || ''}, null, 2) + '\n');
      try {
        useTopic(topicId, {project: dirAbs, slug: res.spec?.meta?.slug});
      } catch (e) {
        warn(`标记选题已用失败（不影响成片）: ${e.message}`);
      }
    }
  }
  const spec = res.spec;
  log(`FC AI Director v4 · 标题=${spec.meta?.title} · 结构=${spec.meta?.structure || 'opinion'} · 搜索词=${spec.meta?.search?.keyword || ''} · 档位=${spec.quality_control?.profile || 'seo'}`);
  log(`叙事: ${spec.narrative?.structure || '-'} · 幕数=${spec.narrative?.acts?.length || 0} · 视觉主题=${spec.visual_language?.theme || '-'}`);
  const scenes = spec.scenes || [];
  const genIds = (res.generatedRequests || []).map((r) => r.id);
  log(`scenes: ${scenes.map((s) => s.visual?.component || s.scene).join(' → ')}`);
  if (genIds.length) log(`动态组件: ${genIds.join(', ')}`);
  log(`model=${res.model} · 分析 ${res.analystAttempts || 1} 次 · 导演 ${res.attempts} 次${res.usage?.output_tokens ? ` · 输出 ${res.usage.output_tokens} tokens` : ''}`);
  if (flags.dry || res.project?.dry) {
    console.log(JSON.stringify(spec, null, 2));
    return res;
  }
  log(`v4 spec 已写入: ${res.project.specFile}`);
  if (res.project.backup) log(`旧 spec 已备份: ${res.project.backup}`);
  for (const g of res.project.generated || []) log(`生成组件 ${g.id}: ${g.status}${g.reason ? `（${g.reason}）` : ''}`);
  if (res.project.generated?.length) log(`生成组件清单: ${path.join(res.project.dir, 'scripts', 'generated-components.json')}`);
  if (res.attemptsInfo) log(`LLM 调用记录: ${res.attemptsInfo.files.length} 个文件 · 索引 ${res.attemptsInfo.index}`);
  if (flags.run) {
    log('开始出片（--run）…');
    const rf = {};
    for (const k of ['from', 'to', 'skip', 'resume', 'force']) if (flags[k] !== undefined) rf[k] = flags[k];
    const runRes = await runProject(res.project.dir, rf);
    return {...res, run: runRes};
  }
  console.log(`  下一步: fc run ${res.project.dir}`);
  return res;
}

function cmdScene(args, flags) {
  const sub = args[0] || 'list';
  if (sub === 'list') {
    const list = COMPONENTS.map((c) => ({
      id: c.id,
      category: c.category || '',
      orientations: c.orientation || [],
      requiresAssets: Array.isArray(c.requiresAssets) ? c.requiresAssets : [],
      summary: c.summary || '',
    }));
    if (flags.json) return {scenes: list};
    console.log(`spec v3 组件（${list.length}）:`);
    for (const c of list) {
      console.log(`  ${c.id.padEnd(18)} ${String(c.category).padEnd(6)} ${(c.requiresAssets.length ? `需素材(${c.requiresAssets.join('|')})` : '').padEnd(22)} ${c.summary}`);
    }
    console.log(`\n版式预设: ${Object.keys(LAYOUT_PRESETS).join(', ')}`);
    console.log(`动效: in=[${MOTION_IN.join(',')}] out=[${MOTION_OUT.join(',')}]`);
    console.log(`主题: ${REGISTRY_THEMES.join(', ')} · 转场: ${REGISTRY_TRANSITIONS.join(', ')}`);
    console.log(`素材 kind: ${ASSET_KINDS.join(', ')} · role: ${ASSET_ROLES.join(', ')}`);
    return {scenes: list, layouts: LAYOUT_PRESETS, layoutAreas: LAYOUT_AREAS, motionIn: MOTION_IN, motionOut: MOTION_OUT, themes: REGISTRY_THEMES, transitions: REGISTRY_TRANSITIONS, assetKinds: ASSET_KINDS, assetRoles: ASSET_ROLES};
  }
  if (sub === 'show') {
    const id = args[1];
    if (!id) throw new Error('用法: fc scene show <component-id>');
    const c = COMPONENT_BY_ID[id];
    if (!c) throw new Error(`未知组件: ${id}（fc scene list 查看可用组件）`);
    console.log(JSON.stringify(c, null, 2));
    return c;
  }
  throw new Error('用法: fc scene <list|show <id>>');
}

async function cmdCreate(args, flags) {
  const article = args[0];
  if (!article || article === true) throw new Error('用法: fc create <article.md|-> [--workspace=] [--id=project-001] [--orientation=] [--model=] [--template=] [--force]');
  if (flags.engine && flags.engine !== true && String(flags.engine) === 'v3') throw new Error('fc create --engine=v3 已禁用：旧 Pipeline v3 出片链路停止使用；请改用 fc produce <article.md|-> <project>（FC AI Director · spec v4）');
  if (flags.engine && flags.engine !== true && !['v2'].includes(String(flags.engine))) throw new Error(`未知 --engine=${flags.engine}（可选 v2）`);
  const res = await createFromArticle(article, flags, {logFn: (m) => log(m)});
  log(`id=${res.id} · 标题=${res.title} · 引擎=${res.engine || 'v2'} · QC=${res.qcOk ? '通过' : '未通过'} · 用时 ${res.sec}s`);
  log(`交付目录: ${res.outputDir}`);
  for (const f of res.files) console.log(`  - ${f}`);
  if (res.qcOk === false) process.exitCode = 1;
  return res;
}

function printStatus(st) {
  console.log(`project: ${st.project}`);
  console.log(`kit:     ${st.kit.version} / ${st.kit.commit} / spec v${st.kit.specVersion}`);
  console.log(`pinned:  ${st.pinned ? `${st.pinned.version} / ${String(st.pinned.commit).slice(0, 10)} / spec v${st.pinned.specVersion}` : '（未 pin）'}`);
  console.log(`mismatch: ${st.mismatch.length ? st.mismatch.join(' | ') : '无'}`);
  console.log('stages:');
  for (const s of st.stages) {
    if (!s.status) console.log(`  ${s.stage.padEnd(7)} -`);
    else console.log(`  ${s.stage.padEnd(7)} ${s.status}  fp=${String(s.fingerprint || '').slice(0, 10)}${s.error ? '  ' + String(s.error).split('\n')[0] : ''}`);
  }
}

let jsonOut = null;

function printSummaryTable(title, rows, cols) {
  if (!rows || !rows.length) return;
  console.log(`  ${title}:`);
  for (const r of rows) {
    console.log(`    ${String(r.key).slice(0, 28).padEnd(28)} n=${r.count} 综合=${r.compositeScore} 留存=${r.fiveSecRetention} 完播=${r.completionRate} 收藏率=${r.favoriteRate} 搜索=${r.searchShare} 播放=${r.views}`);
  }
}

function cmdMetrics(sub, flags) {
  const action = sub[0] || 'report';
  if (action === 'record') {
    const project = sub[1] ? resolveProject(sub[1]) : undefined;
    const alias = {retention: 'fiveSecRetention', completion: 'completionRate'};
    let metrics = {};
    if (flags.metrics) {
      if (flags.metrics === true) throw new Error('--metrics 需要 JSON 字符串');
      metrics = JSON.parse(String(flags.metrics));
    }
    for (const [k, v] of Object.entries(flags)) {
      const mk = alias[k] || k;
      if (['views', 'fiveSecRetention', 'completionRate', 'likes', 'comments', 'favorites', 'shares', 'follows', 'searchShare'].includes(mk) && v !== true && v !== undefined) metrics[mk] = v;
    }
    const input = {metrics};
    if (project) input.project = project;
    const map = {title: 'title', slug: 'slug', template: 'template', structure: 'structure', hook: 'hook', cover: 'cover', duration: 'durationSec', durationSec: 'durationSec', published: 'publishedAt', publishedAt: 'publishedAt', window: 'window', variant: 'variant', abType: 'abType', note: 'note', id: 'id'};
    for (const [k, dst] of Object.entries(map)) {
      if (flags[k] !== undefined && flags[k] !== true) input[dst] = flags[k];
    }
    const res = recordMetrics(input);
    const e = res.entry;
    console.log(`✔ 已录入 ${e.id}（${res.created ? '新增' : '更新'}）`);
    console.log(`  ${e.title || '-'} · ${e.window} · 模板 ${e.template || '-'} · 结构 ${e.structure || '-'}${e.abType ? ` · ${e.abType}=${e.variant}` : ''}`);
    console.log(`  播放 ${e.metrics.views} · 5s留存 ${(e.metrics.fiveSecRetention * 100).toFixed(1)}% · 完播 ${(e.metrics.completionRate * 100).toFixed(1)}% · 收藏率 ${(e.metrics.favoriteRate * 100).toFixed(1)}% · 搜索占比 ${(e.metrics.searchShare * 100).toFixed(1)}% · 综合分 ${e.metrics.compositeScore}`);
    return res;
  }
  if (action === 'report') {
    const days = flags.days !== undefined ? Number(flags.days) : 7;
    const rep = weeklyReport({days, window: flags.window && flags.window !== true ? String(flags.window) : null});
    console.log(`周报 ${rep.from.slice(0, 10)} → ${rep.to.slice(0, 10)}：${rep.count} 条（累计 ${rep.recordedTotal} 条）`);
    printSummaryTable('按模板', rep.summaries.template);
    printSummaryTable('按结构', rep.summaries.structure);
    printSummaryTable('按时长', rep.summaries.duration);
    printSummaryTable('按 hook 开头', rep.summaries.hook);
    printSummaryTable('按封面', rep.summaries.cover);
    if (rep.top.length) {
      console.log('  最佳:');
      for (const t of rep.top) console.log(`    ${t.title || t.id}  综合=${t.compositeScore} 播放=${t.metrics?.views}`);
    }
    if (rep.bottom.length) {
      console.log('  待改进:');
      for (const t of rep.bottom) console.log(`    ${t.title || t.id}  综合=${t.compositeScore} 播放=${t.metrics?.views}`);
    }
    return rep;
  }
  if (action === 'ab') {
    const type = sub[1] || (flags.type && flags.type !== true ? String(flags.type) : 'hook');
    const rep = abReport(type);
    console.log(`A/B ${rep.type}：${rep.count} 条`);
    for (const v of rep.variants) console.log(`  变体 ${v.variant}: n=${v.count} 综合=${v.compositeScore} 留存=${v.fiveSecRetention} 完播=${v.completionRate} 收藏率=${v.favoriteRate}`);
    console.log(`  建议: ${rep.recommendation}`);
    return rep;
  }
  if (action === 'plan') {
    if (!sub[1]) throw new Error('用法: fc metrics plan <project> [--out=]');
    const project = resolveProject(sub[1]);
    const res = abPlan(project, {out: flags.out && flags.out !== true ? String(flags.out) : null});
    console.log(`✔ A/B 方案已生成: ${res.file}`);
    for (const [type, list] of Object.entries(res.plan.variants)) {
      console.log(`  ${type}:`);
      for (const v of list) console.log(`    ${v.id} [${v.label}] ${v.text || (v.lines || []).join(' / ')}`);
    }
    return res;
  }
  if (action === 'overview') {
    return metricsOverview({days: flags.days !== undefined ? Number(flags.days) : 30});
  }
  throw new Error(`未知 metrics 子命令: ${action}（record|report|ab|plan|overview）`);
}

async function main() {
  const {_: args, flags} = parseArgs(process.argv.slice(2));
  if (flags.json) {
    jsonOut = process.stdout.write.bind(process.stdout);
    console.log = (...a) => process.stderr.write(a.map((x) => (typeof x === 'string' ? x : String(x))).join(' ') + '\n');
  }
  const done = (v) => {
    if (jsonOut) jsonOut(JSON.stringify(v ?? null) + '\n');
    return v;
  };
  const cmd = args[0];
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(HELP);
    return done({help: true});
  }
  if (cmd === 'version') {
    const info = versionInfo();
    console.log(JSON.stringify(info, null, 2));
    return done(info);
  }
  if (cmd === 'new') return done(await newProject(args.slice(1), flags));
  if (cmd === 'pin') return done(pinProjects(args.slice(1)));
  if (cmd === 'status') {
    if (args[1] !== undefined) {
      const st = projectStatus(args[1]);
      printStatus(st);
      return done(st);
    }
    const info = versionInfo();
    console.log(JSON.stringify(info, null, 2));
    return done(info);
  }
  if (cmd === 'setup') return done(setupEnv(flags));
  if (cmd === 'scenes') {
    console.log(SCENE_NAMES.join('\n'));
    return done({scenes: SCENE_NAMES});
  }
  if (cmd === 'spec') return done(cmdSpec(args.slice(1), flags));
  if (cmd === 'template') return done(cmdTemplate(args.slice(1), flags));
  if (cmd === 'topic') return done(await cmdTopic(args.slice(1), flags));
  if (cmd === 'industry') return done(cmdIndustry(args.slice(1), flags));
  if (cmd === 'brief') return done(await cmdBrief(args.slice(1), flags));
  if (cmd === 'article') return done(await cmdArticle(args.slice(1), flags));
  if (cmd === 'create') return done(await cmdCreate(args.slice(1), flags));
  if (cmd === 'media') return done(await cmdMedia(args.slice(1), flags));
  if (cmd === 'ingest') return done(await cmdIngest(args.slice(1), flags));
  if (cmd === 'produce') return done(await cmdProduce(args.slice(1), flags));
  if (cmd === 'direct') return done(await cmdDirect(args.slice(1), flags));
  if (cmd === 'scene') return done(cmdScene(args.slice(1), flags));
  if (cmd === 'bundle') return done(await bundleProject(args[1], flags));
  if (cmd === 'metrics') return done(cmdMetrics(args.slice(1), flags));
  if (cmd === 'batch') return done(await runBatch(args[1], flags));
  if (cmd === 'accept') {
    const rep = await acceptProject(args[1], flags);
    if (rep && rep.ok === false) process.exitCode = 1;
    return done(rep);
  }
  if (cmd === 'selftest') {
    const rep = await selftestProject(args[1], flags);
    if (!rep.ok) process.exitCode = 1;
    return done(rep);
  }
  if (cmd === 'run') return done(await runProject(args[1], flags));
  if (STAGES.includes(cmd)) {
    const res = await runStage(cmd, args[1], flags);
    if (cmd === 'qc' && res && res.ok === false) process.exitCode = 1;
    return done(res);
  }
  console.error(`未知命令: ${cmd}\n`);
  console.log(HELP);
  process.exitCode = 2;
  return done({ok: false, error: `未知命令: ${cmd}`});
}

main().catch((e) => {
  const msg = e?.message || String(e);
  console.error('✗ ' + msg);
  if (jsonOut) jsonOut(JSON.stringify({ok: false, error: msg}) + '\n');
  process.exitCode = 1;
});
