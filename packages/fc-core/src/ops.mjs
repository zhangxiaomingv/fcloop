// fc-core 操作层：CLI / fc-studio / 程序化 API 共用的全部副作用操作
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {
  KIT,
  KIT_ASSETS,
  KIT_BIN,
  KIT_SCENES,
  ensureDir,
  exists,
  log,
  os,
  readJson,
  resolveProject,
  slugify,
  warn,
  writeJson,
} from '../pipeline/common.mjs';
import {loadSpec, SPEC_VERSION, warnSpec} from '../../fc-spec/src/index.mjs';
import {getTemplate, applyTemplate, SKELETON_DIR} from '../../fc-templates/src/index.mjs';
import {runAssets} from '../pipeline/assets.mjs';
import {runVoice} from '../pipeline/voice.mjs';
import {runBuild} from '../pipeline/timeline.mjs';
import {runPreview, runRender, runPost} from '../pipeline/render.mjs';
import {runQc} from '../pipeline/qc.mjs';
import {runBundle} from '../pipeline/bundle.mjs';
import {runAcceptance} from '../pipeline/accept.mjs';
import {runSelftest} from '../pipeline/selftest.mjs';
import {compareFingerprints, fingerprint} from '../pipeline/diversity.mjs';
import {
  checkDeps,
  kitIdentity,
  kitMismatch,
  lockedPackageJson,
  pinProject,
  verifyProject,
} from '../pipeline/kit.mjs';
import {
  STAGE_ORDER,
  failStage,
  invalidateFrom,
  readState,
  withProjectLockAsync,
} from '../pipeline/state.mjs';

export const STAGES = [...STAGE_ORDER];

export function versionInfo() {
  const id = kitIdentity();
  return {kit: KIT, ...id, node: process.version, deps: readJson(path.join(KIT, 'deps.lock.json'), {})};
}

export function projectStatus(rootArg) {
  const root = resolveProject(rootArg);
  const cfg = readJson(path.join(root, 'fc.config.json'), {});
  const id = kitIdentity();
  const mismatch = kitMismatch(root);
  const state = readState(root);
  return {
    project: root,
    kit: id,
    pinned: cfg.kit || null,
    mismatch,
    stages: STAGE_ORDER.map((s) => {
      const st = state.stages?.[s];
      return st ? {...st, stage: s} : {stage: s, status: null, fingerprint: null};
    }),
  };
}

export function pinProjects(args) {
  if (!args.length) throw new Error('用法: fc pin <project> [project...]');
  const out = [];
  for (const a of args) {
    const root = resolveProject(a);
    const id = pinProject(root);
    log(`已固定 ${root} → kit ${id.version} / ${id.commit.slice(0, 10)} / spec v${id.specVersion}`);
    out.push({project: root, ...id});
  }
  return out;
}

function ensureScenesModule(modDst) {
  const link = path.join(modDst, 'fc-scenes');
  if (exists(link)) return;
  try {
    fs.symlinkSync(KIT_SCENES, link, 'dir');
    log(`已链接 fc-scenes → ${KIT_SCENES}`);
  } catch (e) {
    warn(`未能链接 fc-scenes 模块（${e.message}），请手动建 ${link} → ${KIT_SCENES}`);
  }
}

export async function newProject(args, flags = {}) {
  if (!args[0]) throw new Error('用法: fc new <dir> [--template <id>] [--name 标题] [--slug fc-demo] [--modules <node_modules>]');
  const dir = path.resolve(args[0]);
  if (exists(dir) && fs.readdirSync(dir).length) throw new Error(`目录非空: ${dir}`);
  fs.cpSync(SKELETON_DIR, dir, {recursive: true});
  // 依赖锁定版本写入 package.json
  writeJson(path.join(dir, 'package.json'), lockedPackageJson('fc-video'));

  const specFile = path.join(dir, 'scripts', 'spec.json');
  const cfgFile = path.join(dir, 'fc.config.json');
  const cfg = readJson(cfgFile, {});
  let spec;
  let template = null;
  if (flags.template) {
    template = String(flags.template);
    const tpl = getTemplate(template);
    const slug = flags.slug || slugify(path.basename(dir)) || undefined;
    spec = applyTemplate(tpl, {name: flags.name || undefined, slug});
    if (slug) cfg.slug = slug;
  } else {
    spec = readJson(specFile);
    if (spec.specVersion === undefined) spec.specVersion = SPEC_VERSION;
    if (flags.name) {
      spec.meta.title = flags.name;
      spec.meta.deliverName = `fcloop_${flags.name}`;
    }
    if (flags.slug) {
      spec.meta.slug = flags.slug;
      cfg.slug = flags.slug;
    }
  }
  writeJson(specFile, spec);
  writeJson(cfgFile, cfg);

  // 静态素材池
  const pub = path.join(dir, 'public');
  ensureDir(path.join(pub, 'sfx'));
  ensureDir(path.join(pub, 'audio'));
  ensureDir(path.join(pub, 'img'));
  if (exists(path.join(KIT_ASSETS, 'fc-mark.png'))) fs.copyFileSync(path.join(KIT_ASSETS, 'fc-mark.png'), path.join(pub, 'fc-mark.png'));
  const sfxDir = path.join(KIT_ASSETS, 'sfx');
  if (exists(sfxDir)) for (const f of fs.readdirSync(sfxDir)) fs.copyFileSync(path.join(sfxDir, f), path.join(pub, 'sfx', f));
  const bgm = path.join(KIT_ASSETS, 'audio', 'bgm.m4a');
  if (exists(bgm)) fs.copyFileSync(bgm, path.join(pub, 'audio', 'bgm.m4a'));

  // 共享 node_modules（Remotion）+ fc-scenes 模块链接
  const modSrc = flags.modules || process.env.FC_NODE_MODULES || '/home/zxn/carfilm-remotion/node_modules';
  const modDst = path.join(dir, 'node_modules');
  if (!exists(modDst)) {
    if (exists(modSrc)) {
      fs.symlinkSync(modSrc, modDst, 'dir');
      log(`已链接 node_modules → ${modSrc}`);
    } else warn(`未找到共享 node_modules（${modSrc}），请自行 npm install 或传 --modules`);
  }
  if (exists(modDst)) ensureScenesModule(modDst);

  // 固定 kit 版本
  cfg.kit = kitIdentity();
  writeJson(cfgFile, cfg);
  const depErrs = checkDeps(dir);
  if (depErrs.length) warn(`依赖锁定尚未满足（出片前须修复）:\n  - ${depErrs.join('\n  - ')}`);
  log(`工程已创建: ${dir}（kit ${cfg.kit.version} / ${String(cfg.kit.commit).slice(0, 10)} / spec v${cfg.kit.specVersion}）`);
  console.log(`  下一步: 编辑 scripts/spec.json，然后  fc run ${dir}`);
  return {dir, template, slug: spec.meta?.slug || null, kit: cfg.kit};
}

// ---------- 阶段执行 ----------

async function execStage(stage, root, flags) {
  if (stage === 'assets') {
    const spec = loadSpec(root);
    return runAssets(root, spec, flags);
  }
  if (stage === 'voice') {
    const spec = loadSpec(root);
    return runVoice(root, spec, flags);
  }
  if (stage === 'build') {
    const spec = loadSpec(root);
    warnSpec(spec);
    return runBuild(root, spec, flags);
  }
  if (stage === 'preview') return runPreview(root, loadSpec(root, {quiet: true}), flags);
  if (stage === 'render') return runRender(root, loadSpec(root, {quiet: true}), flags);
  if (stage === 'post') return runPost(root, loadSpec(root, {quiet: true}), flags);
  if (stage === 'qc') return runQc(root, loadSpec(root, {quiet: true}), flags);
  throw new Error(`未知阶段: ${stage}`);
}

/** 单阶段：校验 kit 固定 + 工程锁 + 执行 */
export async function runStage(stage, rootArg, flags = {}) {
  if (!STAGE_ORDER.includes(stage)) throw new Error(`未知阶段: ${stage}`);
  const root = resolveProject(rootArg);
  verifyProject(root, flags);
  return withProjectLockAsync(root, () => execStage(stage, root, flags), {timeoutMs: Number(flags.wait || 0)});
}

/** 全流程：assets→voice→build→preview→render→post→qc */
export async function runProject(rootArg, flags = {}) {
  const root = resolveProject(rootArg);
  verifyProject(root, flags);
  return withProjectLockAsync(root, () => runPipeline(root, flags), {timeoutMs: Number(flags.wait || 0)});
}

async function runPipeline(root, flags) {
  const STEPS = STAGE_ORDER;
  const skip = new Set(String(flags.skip || '').split(',').filter(Boolean));
  const ctx = {force: !!flags.force};
  const t0 = Date.now();
  let fromIdx = 0;
  let toIdx = STEPS.length - 1;
  if (flags.from) {
    fromIdx = STEPS.indexOf(flags.from);
    if (fromIdx < 0) throw new Error(`--from=${flags.from} 未知，可选: ${STEPS.join(', ')}`);
  }
  if (flags.to) {
    toIdx = STEPS.indexOf(flags.to);
    if (toIdx < 0) throw new Error(`--to=${flags.to} 未知，可选: ${STEPS.join(', ')}`);
  }
  if (toIdx < fromIdx) throw new Error(`--to=${flags.to} 早于 --from=${flags.from}`);
  if (flags.from) {
    invalidateFrom(root, flags.from);
    log(`--from=${flags.from}：已清除 ${flags.from} 及之后阶段的状态`);
  }
  if (flags.resume) {
    const st = readState(root).stages || {};
    const done = STEPS.filter((s) => st[s]?.status === 'done');
    const todo = STEPS.filter((s) => st[s]?.status !== 'done');
    log(`--resume：已完成 [${done.join(', ') || '无'}]，待执行/继续 [${todo.join(', ') || '无'}]`);
  }
  log(`▶ fc run ${root}${skip.size ? ` (skip: ${[...skip].join(',')})` : ''}`);
  const spec = loadSpec(root);
  warnSpec(spec);
  const steps = {
    assets: () => runAssets(root, spec, ctx),
    voice: () => runVoice(root, spec, {...ctx, provider: flags.provider}),
    build: () => runBuild(root, spec, flags),
    preview: () => runPreview(root, spec, flags),
    render: () => runRender(root, spec, flags),
    post: () => runPost(root, spec, flags),
    qc: () => runQc(root, spec, {...flags, frames: flags.frames ?? true}),
  };
  const results = {};
  let ok = true;
  let skipped = [];
  for (let i = 0; i < STEPS.length; i++) {
    const s = STEPS[i];
    if (i < fromIdx || i > toIdx) {
      if (i < fromIdx) log(`— 跳过 ${s}（--from=${flags.from}）`);
      continue;
    }
    if (skip.has(s)) {
      log(`— 跳过 ${s}`);
      skipped.push(s);
      continue;
    }
    log(`\n== ${s} ==`);
    let res;
    try {
      res = await steps[s]();
    } catch (e) {
      const cur = readState(root).stages?.[s];
      if (cur?.status === 'running') failStage(root, s, e);
      throw e;
    }
    results[s] = res;
    if (s === 'qc' && res && !res.ok) {
      ok = false;
      process.exitCode = 1;
      warn('QC 未通过，流程结束但成片已产出（见 out/qc-report.json）');
    }
  }
  const sec = +((Date.now() - t0) / 1000).toFixed(1);
  log(`\n✔ fc run 完成，用时 ${sec.toFixed(0)}s`);
  return {ok, sec, root, stages: results, skipped, qc: results.qc || null};
}

/** 环境准备：kit/node_modules → 共享依赖池，共享池内 fc-scenes → packages/fc-scenes */
export function setupEnv(flags = {}) {
  const pool = flags.modules || process.env.FC_NODE_MODULES || '/home/zxn/carfilm-remotion/node_modules';
  const kitNM = path.join(KIT, 'node_modules');
  const out = {ok: true, kit: KIT, modulesPool: pool, poolExists: exists(pool), kitLink: null, scenesLink: null, messages: []};
  if (!exists(pool)) {
    out.ok = false;
    out.messages.push(`未找到共享 node_modules 依赖池: ${pool}`);
    warn(out.messages[out.messages.length - 1]);
    return out;
  }
  if (!exists(kitNM)) {
    fs.symlinkSync(pool, kitNM, 'dir');
    log(`已链接 ${kitNM} → ${pool}`);
  } else {
    let st;
    try {
      st = fs.lstatSync(kitNM);
    } catch {}
    if (st && st.isSymbolicLink()) {
      const target = fs.readlinkSync(kitNM);
      if (path.resolve(KIT, target) !== path.resolve(pool)) {
        out.ok = false;
        out.messages.push(`${kitNM} 已指向 ${target}（期望 ${pool}）`);
        warn(out.messages[out.messages.length - 1]);
      }
    } else {
      out.ok = false;
      out.messages.push(`${kitNM} 不是符号链接，无法链接共享依赖池`);
      warn(out.messages[out.messages.length - 1]);
    }
  }
  const scenesLink = path.join(kitNM, 'fc-scenes');
  if (!exists(scenesLink)) {
    try {
      fs.symlinkSync(KIT_SCENES, scenesLink, 'dir');
      log(`已链接 ${scenesLink} → ${KIT_SCENES}`);
    } catch (e) {
      out.ok = false;
      out.messages.push(`未能链接 fc-scenes: ${e.message}`);
      warn(out.messages[out.messages.length - 1]);
      return out;
    }
  }
  try {
    out.kitLink = fs.lstatSync(kitNM).isSymbolicLink() ? fs.readlinkSync(kitNM) : null;
    out.scenesLink = fs.lstatSync(scenesLink).isSymbolicLink() ? fs.readlinkSync(scenesLink) : null;
  } catch {}
  if (out.ok) log(`环境就绪: node_modules → ${out.kitLink || pool} · fc-scenes → ${out.scenesLink || KIT_SCENES}`);
  return out;
}

/** 交付打包：out/ + scripts/ → output/<id>/{video.mp4,cover.png,script.md,subtitles.srt,publish.md,qc-report.json,manifest.json} */
export async function bundleProject(rootArg, flags = {}) {
  const root = resolveProject(rootArg);
  verifyProject(root, flags);
  const spec = loadSpec(root);
  return runBundle(root, spec, flags);
}

export async function acceptProject(rootArg, flags = {}) {
  const root = resolveProject(rootArg);
  verifyProject(root, flags);
  return runAcceptance(root, flags);
}

export async function selftestProject(baseArg, flags = {}) {
  return runSelftest(baseArg, flags);
}

// ---------- 批量 ----------

function batchChildArgs(flags, it) {
  const f = {...flags, ...(it.flags || {})};
  const args = [];
  for (const k of ['force', 'allowSimilar', 'allowKitMismatch', 'resume', 'noDeliver', 'frames', 'strict']) {
    if (f[k]) args.push(`--${k}`);
  }
  for (const k of ['provider', 'from', 'to', 'concurrency', 'crf', 'deliverDir']) {
    if (f[k] !== undefined && f[k] !== true && f[k] !== false) args.push(`--${k}=${f[k]}`);
  }
  return args;
}

function batchName(root, it, i) {
  return `${String(i + 1).padStart(2, '0')}-${slugify(it.name || path.basename(root)) || 'project'}`;
}

function batchLogTail(file, n = 8) {
  try {
    return fs.readFileSync(file, 'utf8').trim().split('\n').slice(-n).join('\n');
  } catch {
    return '';
  }
}

export async function runBatch(listArg, flags = {}) {
  if (!listArg) throw new Error('用法: fc batch <list.json>');
  const raw = readJson(path.resolve(listArg));
  const list = Array.isArray(raw) ? raw : raw.projects || [];
  if (!list.length) throw new Error('batch 列表为空');
  const maxJobs = Math.max(1, Math.min(Number(flags.jobs ?? process.env.FC_BATCH_JOBS ?? 2), Math.max(1, os.cpus().length)));
  const entries = list.map((x, i) => {
    const it = typeof x === 'string' ? {project: x} : x;
    let root = null;
    let preError = null;
    try {
      root = resolveProject(it.project);
    } catch (e) {
      preError = e.message;
    }
    return {i, it, root, fp: null, preError};
  });

  // 预检 1：工程可读、kit 固定一致、spec 合法
  for (const en of entries) {
    if (en.preError) continue;
    try {
      verifyProject(en.root, {allowKitMismatch: !!flags.allowKitMismatch});
      en.fp = fingerprint(loadSpec(en.root, {quiet: true}));
    } catch (e) {
      en.preError = e.message.split('\n')[0];
    }
  }
  // 预检 2：同一工程重复 / 同一交付文件冲突（并发写同一路径必须阻断）
  const byRoot = new Map();
  const byDeliver = new Map();
  for (const en of entries) {
    if (!en.root) continue;
    if (!byRoot.has(en.root)) byRoot.set(en.root, []);
    byRoot.get(en.root).push(en);
    try {
      const spec = loadSpec(en.root, {quiet: true});
      const dv = spec.meta?.deliver;
      if (dv?.file && !flags.noDeliver) {
        const ov = en.it.flags?.deliverDir ?? flags.deliverDir;
        const dir = (ov || dv.dir || '~/桌面/video').replace(/^~(?=\/)/, process.env.HOME || '');
        const abs = path.resolve(path.isAbsolute(dir) ? dir : path.join(en.root, dir), dv.file);
        if (!byDeliver.has(abs)) byDeliver.set(abs, []);
        byDeliver.get(abs).push(en);
      }
    } catch {}
  }
  for (const [root, list2] of byRoot) {
    if (list2.length > 1) list2.forEach((en) => (en.preError = en.preError || `batch 中重复工程: ${root}`));
  }
  for (const [file, list2] of byDeliver) {
    if (list2.length > 1) list2.forEach((en) => (en.preError = en.preError || `batch 中交付文件冲突: ${file}`));
  }

  // 同质化预检：批量清单内部两两比对（标题/封面/文案/模板+配音+素材）
  const valid = entries.filter((e) => e.fp);
  const blocks = [];
  const warns = [];
  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      const res = compareFingerprints(valid[i].fp, valid[j].fp);
      for (const x of res.issues) {
        const downgraded = x.level === 'block' && flags.allowSimilar;
        const level = downgraded ? 'warn' : x.level;
        const msg = `[${valid[i].i + 1}]${path.basename(valid[i].root)} ↔ [${valid[j].i + 1}]${path.basename(valid[j].root)}：${x.msg}`;
        (level === 'block' ? blocks : warns).push(downgraded ? `已放行：${msg}` : msg);
      }
    }
  }
  if (warns.length) {
    warn(`批量同质化提醒 ${warns.length} 处：`);
    warns.forEach((w) => console.log(`  ! ${w}`));
  }
  if (blocks.length) {
    console.error(`✗ 批量同质化阻断 ${blocks.length} 处：`);
    blocks.forEach((b) => console.error(`  ✗ ${b}`));
    console.error('同一模板/封面/配音/文案不能批量发布（抖音 AI 滥用治理）。请给每条改文案、封面、theme/voice 或素材后重跑，或加 --allowSimilar 人工确认放行。');
    process.exitCode = 1;
    return [];
  }

  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);
  const logDir = path.join(KIT, '.state', 'batch', stamp);
  ensureDir(logDir);
  const results = new Array(entries.length).fill(null);
  const t0 = Date.now();
  let next = 0;
  log(`batch: ${entries.length} 个项目，并发 jobs=${maxJobs}（CPU ${os.cpus().length}），日志 ${logDir}`);

  const FC_BIN = process.env.FC_BIN || KIT_BIN;

  async function runOne(en) {
    const name = batchName(en.root || en.it.project || 'invalid', en.it, en.i);
    const t = Date.now();
    if (en.preError) {
      console.error(`✗ [${en.i + 1}/${entries.length}] ${en.root ? path.basename(en.root) : en.it.project} 预检失败: ${en.preError}`);
      results[en.i] = {project: en.root || en.it.project, ok: false, error: en.preError, sec: 0, skipped: true, startedAt: t, endedAt: t};
      return;
    }
    const logFile = path.join(logDir, `${name}.log`);
    const args = [FC_BIN, 'run', en.root, ...batchChildArgs(flags, en.it)];
    log(`\n######## [${en.i + 1}/${entries.length}] ${en.it.name || path.basename(en.root)} ########`);
    const fd = fs.openSync(logFile, 'w');
    const childEnv = {...process.env, FC_BATCH: '1'};
    if (!flags.concurrency) childEnv.FC_RENDER_CONCURRENCY = String(Math.max(1, Math.floor(os.cpus().length / maxJobs)));
    const child = spawn(process.execPath, args, {stdio: ['ignore', fd, fd], env: childEnv});
    fs.closeSync(fd);
    const {code, signal, err} = await new Promise((resolve) => {
      child.on('error', (err) => resolve({code: null, signal: null, err}));
      child.on('close', (code, signal) => resolve({code, signal}));
    });
    const endedAt = Date.now();
    const sec = +((endedAt - t) / 1000).toFixed(1);
    const ok = !err && code === 0;
    const renderConcurrency = childEnv.FC_RENDER_CONCURRENCY ? Number(childEnv.FC_RENDER_CONCURRENCY) : null;
    const rec = {project: en.root, ok, code, signal: signal || null, sec, log: logFile, startedAt: t, endedAt, renderConcurrency};
    if (!ok) {
      rec.error = err ? String(err.message || err) : `exit ${code}${signal ? ` signal ${signal}` : ''}`;
      const tail = batchLogTail(logFile, 6);
      if (tail) rec.tail = tail;
      console.error(`✗ ${path.basename(en.root)} 失败 (${rec.error}, ${sec}s) → ${logFile}`);
      if (tail) console.error(tail.split('\n').map((l) => '    ' + l).join('\n'));
    } else {
      log(`✔ ${path.basename(en.root)} 完成 (${sec}s) → ${logFile}`);
    }
    results[en.i] = rec;
  }

  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= entries.length) return;
      await runOne(entries[i]);
    }
  }
  await Promise.all(Array.from({length: Math.min(maxJobs, entries.length)}, () => worker()));

  const ordered = results.filter(Boolean);
  console.log('\n==== batch 汇总 ====');
  ordered.forEach((r) => console.log(`${r.ok ? '✔' : '✗'} ${path.basename(r.project)}  ${r.sec}s${r.error ? '  ' + r.error.split('\n')[0] : ''}`));
  console.log(`总用时 ${((Date.now() - t0) / 1000).toFixed(0)}s · 成功 ${ordered.filter((r) => r.ok).length}/${ordered.length}`);
  if (flags.out) writeJson(path.resolve(flags.out), ordered);
  if (ordered.some((r) => !r.ok)) process.exitCode = 1;
  return ordered;
}
