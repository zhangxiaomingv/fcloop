// fc create：一条命令 文章 → 分镜/发布文案(LLM) → 配音 → 构建 → 渲染 → 封面 → QC → 交付包
import fs from 'node:fs';
import path from 'node:path';
import {readArticleFile, articleToProject} from './article.mjs';
import {articleToV3Project} from './v3.mjs';
import {runProject} from './ops.mjs';
import {runBundle, publishFromSpec} from '../pipeline/bundle.mjs';
import {ensureDir, log, readJson} from '../pipeline/common.mjs';

/** 在 output 目录里分配下一个 project-NNN 编号（扫已有目录取最大 +1） */
export function allocateProjectId(outRoot, prefix = 'project') {
  ensureDir(outRoot);
  let max = 0;
  let re = new RegExp(`^${prefix}-(\\d+)$`);
  for (const name of fs.readdirSync(outRoot)) {
    const m = name.match(re);
    if (m) max = Math.max(max, Number(m[1]));
  }
  const id = `${prefix}-${String(max + 1).padStart(3, '0')}`;
  if (fs.existsSync(path.join(outRoot, id))) throw new Error(`交付目录已存在: ${path.join(outRoot, id)}`);
  return id;
}

/**
 * fc create：读文章 → LLM 生成 brief+spec+publish → 跑完整 pipeline（不另投桌面）→ 打包交付目录
 * 产物：<workspace>/output/<id>/{video.mp4,cover.png,script.md,subtitles.srt,publish.md,qc-report.json,manifest.json}
 */
export async function createFromArticle(articleArg, flags = {}, {logFn = log} = {}) {
  if (!articleArg || articleArg === true) throw new Error('用法: fc create <article.md|-> [--workspace=] [--id=project-001] [--orientation=vertical|horizontal] [--model=] [--template=] [--force]');
  const t0 = Date.now();
  const workspace = path.resolve(flags.workspace && flags.workspace !== true ? String(flags.workspace) : process.cwd());
  const outName = flags.out && flags.out !== true ? String(flags.out) : 'output';
  const workName = flags.work && flags.work !== true ? String(flags.work) : 'projects';
  const outRoot = path.isAbsolute(outName) ? outName : path.join(workspace, outName);
  const workRoot = path.isAbsolute(workName) ? workName : path.join(workspace, workName);
  const id = flags.id && flags.id !== true ? String(flags.id) : allocateProjectId(outRoot);
  const workDir = path.join(workRoot, id);
  const deliverDir = path.join(outRoot, id);
  if (fs.existsSync(deliverDir) && !flags.force) throw new Error(`交付目录已存在: ${deliverDir}（换个 --id 或加 --force）`);

  const article = readArticleFile(String(articleArg));
  if (!article.trim()) throw new Error(`文章内容为空: ${articleArg}`);
  logFn(`fc create ${id} · 文章 ${article.length} 字 · 工作目录 ${workDir}`);

  const engine = flags.engine === 'v3' ? 'v3' : 'v2';
  const genOpts = {
    orientation: flags.orientation && flags.orientation !== true ? String(flags.orientation) : undefined,
    source: flags.source && flags.source !== true ? String(flags.source) : '',
    title: flags.title && flags.title !== true ? String(flags.title) : '',
    model: flags.model && flags.model !== true ? String(flags.model) : undefined,
    log: logFn,
  };
  let gen;
  if (engine === 'v3') {
    logFn('\n== 文章 → 内容分析 → 组件化分镜 / 发布文案（LLM · v3）==');
    gen = await articleToV3Project(workDir, article, genOpts);
    logFn(`✔ v3 spec 已写入: ${gen.project.specFile}（analysis: scripts/content-analysis.json · plan: scripts/director-plan.json）`);
  } else {
    logFn('\n== 文章 → 分镜 / 发布文案（LLM）==');
    gen = await articleToProject(workDir, article, {...genOpts, template: flags.template && flags.template !== true ? String(flags.template) : undefined, allowMedia: !!flags.allowMedia});
    logFn(`✔ spec 已写入: ${gen.project.specFile}`);
  }
  if (engine === 'v3') {
    // 把 --allowMedia 之类的 v2 选项忽略，v3 素材声明由 director 规划
  }

  const runFlags = {
    force: !!flags.force,
    provider: flags.provider,
    frames: flags.frames,
    skip: flags.skip,
    from: flags.from,
    to: flags.to,
    resume: flags.resume,
    allowMismatch: flags.allowMismatch,
    allowKitMismatch: flags.allowKitMismatch,
    noDeliver: true,
    bundleDir: deliverDir,
  };
  // 清掉 undefined，避免 parseArgs 里布尔 true 之类的值被误读
  for (const k of Object.keys(runFlags)) if (runFlags[k] === undefined) delete runFlags[k];
  const run = await runProject(workDir, runFlags);

  const spec = readJson(path.join(workDir, 'scripts', 'spec.json'), null);
  if (!spec) throw new Error('缺少 scripts/spec.json（brief 写入失败）');
  const bundle = runBundle(workDir, spec, {bundleDir: deliverDir, force: !!flags.force});
  const publish = publishFromSpec(workDir, spec);
  const sec = +((Date.now() - t0) / 1000).toFixed(1);
  logFn(`\n✔ fc create 完成（${sec}s）→ ${deliverDir}`);
  return {
    ok: !!run.ok,
    id,
    workspace,
    article: path.resolve(String(articleArg)) === '-' ? '(stdin)' : path.resolve(String(articleArg)),
    workDir,
    outputDir: deliverDir,
    title: spec.meta?.title || gen.brief?.title || '',
    engine,
    slug: spec.meta?.slug,
    qcOk: run.qc?.ok ?? null,
    runSec: run.sec,
    sec,
    publish,
    files: ['video.mp4', 'cover.png', 'script.md', 'subtitles.srt', 'publish.md', 'qc-report.json', 'manifest.json'].filter((f) => fs.existsSync(path.join(deliverDir, f))),
    manifest: bundle,
  };
}
