#!/usr/bin/env node
// FC Pipeline v2 统一入口：fc <cmd> <project> [--flags]
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {KIT, KIT_ASSETS, ensureDir, exists, loadConfig, log, os, parseArgs, readJson, resolveProject, run, slugify, warn, writeJson} from '../pipeline/common.mjs';
import {loadSpec, SCENE_NAMES, warnSpec} from '../pipeline/spec.mjs';
import {runAssets} from '../pipeline/assets.mjs';
import {runVoice} from '../pipeline/voice.mjs';
import {runBuild} from '../pipeline/timeline.mjs';
import {runPreview, runRender, runPost} from '../pipeline/render.mjs';
import {runQc} from '../pipeline/qc.mjs';
import {runAcceptance} from '../pipeline/accept.mjs';
import {runSelftest} from '../pipeline/selftest.mjs';
import {compareFingerprints, fingerprint} from '../pipeline/diversity.mjs';
import {checkDeps, kitCommit, kitIdentity, kitMismatch, kitVersion, KIT_META, lockedPackageJson, pinProject, SPEC_VERSION, verifyProject} from '../pipeline/kit.mjs';
import {STAGE_ORDER, failStage, invalidateFrom, readState, withProjectLockAsync} from '../pipeline/state.mjs';

const SELF = fileURLToPath(import.meta.url);

const HELP = `fc / fcx — FC Pipeline v2（声明式 spec → 一条命令出成片）
（bash 内建命令 fc 会抢占同名命令，交互里请用 fcx 或 ~/fc-kit/bin/fc.mjs；脚本里用绝对路径）

用法: fcx <command> <project-dir> [flags]

  生产主版本：fc-kit ${KIT_META.version} · spec v${SPEC_VERSION}（版本/commit/依赖锁定见 fc version）

  fc new <dir> [--name 标题] [--slug fc-demo] [--modules <node_modules>]
                             新建工程脚手架（templates/project，自动固定 kit 版本）
  fc pin <project>           把工程固定到当前 kit 版本/commit/specVersion（并补齐 specVersion）
  fc status <project>        查看 kit/pin/依赖/阶段状态（不改任何东西）
  fc version                 打印生产主版本 identity 与依赖锁定

  fc assets  <p> [--force]   素材层：下载/缓存/裁图 + 许可清单（同一素材不重复下载）
  fc voice   <p> [--force] [--provider edge|qwen|doubao]
                             TTS + 自动响度归一化（文本/音色/语速变化才重做）
  fc build   <p>             时间轴/字幕/转场/SFX/BGM 包络 → src/data.generated.json
  fc preview <p> [--beat a,b]  渲染代表帧 + 拼图 → out/preview/sheet.jpg
  fc render  <p> [--concurrency=4] [--crf=20]  Remotion 渲染 raw 成片（原子落盘，可续跑）
  fc post    <p> [--noDeliver] [--deliverDir=<dir>]  封面 still + 0.8s 封面拼接 + 交付拷贝 + manifest（原子落盘）
  fc qc      <p> [--frames] [--strict] [--final path] [--allowSimilar]  自动质检（非 0 即门禁失败）
  fc accept  <p>             完整验收：连跑两次验证零重做/零覆盖 + 视觉/字幕/配音/封面/BGM/QC/交付 → out/accept-report.json
  fc selftest [base]         可重复构建自检：指定阶段续跑/中断恢复/批量失败隔离/资源控制/并发安全/版本守卫
  fc run     <p> [--force] [--from=<stage>] [--to=<stage>] [--resume] [--skip=a,b]
                             全流程：assets→voice→build→preview→render→post→qc
                             --from=post 从指定阶段续跑；--resume 跳过已完成/未变化阶段
  fc batch <list.json> [--jobs=2] [--resume] [--force] [--allowSimilar] [--out=result.json]
                             批量：list = ["/path/a", {"project":"/path/b","flags":{}}] 或 {projects:[...]}
                             每项目独立子进程 + 独立工程锁；失败隔离；--jobs 控制并发上限
                             批量前同质化预检 + 重复工程/重复交付文件预检
  合规：spec.meta.disclosure = {marketing: true, ai: false} → 成片/封面常驻「含营销信息」「AI 生成」
`;

const STEPS = STAGE_ORDER;

function cmdVersion() {
  const id = kitIdentity();
  console.log(JSON.stringify({kit: KIT, ...id, node: process.version, deps: readJson(path.join(KIT, 'deps.lock.json'), {})}, null, 2));
  return id;
}

function cmdNew(args, flags) {
  const dir = path.resolve(args[0] || '');
  if (!args[0]) throw new Error('用法: fc new <dir>');
  const tpl = path.join(KIT, 'templates', 'project');
  if (exists(dir) && fs.readdirSync(dir).length) throw new Error(`目录非空: ${dir}`);
  fs.cpSync(tpl, dir, {recursive: true});
  // Root.tsx 里指向 kit 组件的相对路径
  const rootFile = path.join(dir, 'src', 'Root.tsx');
  let rel = path.relative(path.join(dir, 'src'), path.join(KIT, 'src')).split(path.sep).join('/');
  if (!rel.startsWith('.')) rel = './' + rel;
  fs.writeFileSync(rootFile, fs.readFileSync(rootFile, 'utf8').replaceAll('__KIT_REL__', rel));
  // 依赖锁定版本写入 package.json
  writeJson(path.join(dir, 'package.json'), lockedPackageJson('fc-video'));
  // spec 占位替换
  const specFile = path.join(dir, 'scripts', 'spec.json');
  const spec = readJson(specFile);
  if (spec.specVersion === undefined) spec.specVersion = SPEC_VERSION;
  if (flags.name) spec.meta.title = flags.name;
  if (flags.slug) {
    spec.meta.slug = flags.slug;
    const cfgFile = path.join(dir, 'fc.config.json');
    const cfg = readJson(cfgFile, {});
    cfg.slug = flags.slug;
    writeJson(cfgFile, cfg);
  }
  if (flags.name) spec.meta.deliverName = `FC引擎_${flags.name}`;
  writeJson(specFile, spec);
  // 静态素材池
  const pub = path.join(dir, 'public');
  ensureDir(path.join(pub, 'sfx'));
  ensureDir(path.join(pub, 'audio'));
  ensureDir(path.join(pub, 'img'));
  if (exists(path.join(KIT_ASSETS, 'fc-mark.png'))) fs.copyFileSync(path.join(KIT_ASSETS, 'fc-mark.png'), path.join(pub, 'fc-mark.png'));
  for (const f of fs.readdirSync(path.join(KIT_ASSETS, 'sfx'))) fs.copyFileSync(path.join(KIT_ASSETS, 'sfx', f), path.join(pub, 'sfx', f));
  fs.copyFileSync(path.join(KIT_ASSETS, 'audio', 'bgm.m4a'), path.join(pub, 'audio', 'bgm.m4a'));
  // 共享 node_modules（Remotion）
  const modSrc = flags.modules || process.env.FC_NODE_MODULES || '/home/zxn/carfilm-remotion/node_modules';
  const modDst = path.join(dir, 'node_modules');
  if (!exists(modDst)) {
    if (exists(modSrc)) {
      fs.symlinkSync(modSrc, modDst, 'dir');
      log(`已链接 node_modules → ${modSrc}`);
    } else warn(`未找到共享 node_modules（${modSrc}），请自行 npm install 或传 --modules`);
  }
  // 固定 kit 版本
  const cfgFile = path.join(dir, 'fc.config.json');
  const cfg = readJson(cfgFile, {});
  cfg.kit = kitIdentity();
  writeJson(cfgFile, cfg);
  const depErrs = checkDeps(dir);
  if (depErrs.length) warn(`依赖锁定尚未满足（出片前须修复）:\n  - ${depErrs.join('\n  - ')}`);
  log(`工程已创建: ${dir}（kit ${cfg.kit.version} / ${String(cfg.kit.commit).slice(0, 10)} / spec v${cfg.kit.specVersion}）`);
  console.log(`  下一步: 编辑 scripts/spec.json，然后  fc run ${dir}`);
  return {dir};
}

function cmdPin(args) {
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

function cmdStatus(args) {
  if (args.length && args[0] !== undefined && args[0] !== 'status') {
    const root = resolveProject(args[0]);
    const cfg = readJson(path.join(root, 'fc.config.json'), {});
    const id = kitIdentity();
    const mm = kitMismatch(root);
    const state = readState(root);
    console.log(`project: ${root}`);
    console.log(`kit:     ${id.version} / ${id.commit} / spec v${id.specVersion}`);
    console.log(`pinned:  ${cfg.kit ? `${cfg.kit.version} / ${String(cfg.kit.commit).slice(0, 10)} / spec v${cfg.kit.specVersion}` : '（未 pin）'}`);
    console.log(`mismatch: ${mm.length ? mm.join(' | ') : '无'}`);
    console.log(`stages:`);
    for (const s of STEPS) {
      const st = state.stages?.[s];
      if (!st) console.log(`  ${s.padEnd(7)} -`);
      else console.log(`  ${s.padEnd(7)} ${st.status}  fp=${String(st.fingerprint || '').slice(0, 10)}${st.error ? '  ' + st.error.split('\n')[0] : ''}`);
    }
    return;
  }
  cmdVersion();
}

async function cmdAssets(root, flags) {
  const spec = loadSpec(root);
  return runAssets(root, spec, flags);
}
function cmdVoice(root, flags) {
  const spec = loadSpec(root);
  return runVoice(root, spec, flags);
}
function cmdBuild(root, flags) {
  const spec = loadSpec(root);
  warnSpec(spec);
  return runBuild(root, spec, flags);
}
function cmdPreview(root, flags) {
  const spec = loadSpec(root, {quiet: true});
  return runPreview(root, spec, flags);
}
function cmdRender(root, flags) {
  const spec = loadSpec(root, {quiet: true});
  return runRender(root, spec, flags);
}
function cmdPost(root, flags) {
  const spec = loadSpec(root, {quiet: true});
  return runPost(root, spec, flags);
}
function cmdQc(root, flags) {
  const spec = loadSpec(root, {quiet: true});
  return runQc(root, spec, flags);
}

async function cmdRun(root, flags) {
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
  for (let i = 0; i < STEPS.length; i++) {
    const s = STEPS[i];
    if (i < fromIdx || i > toIdx) {
      if (i < fromIdx) log(`— 跳过 ${s}（--from=${flags.from}）`);
      continue;
    }
    if (skip.has(s)) {
      log(`— 跳过 ${s}`);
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
    if (s === 'qc' && res && !res.ok) {
      process.exitCode = 1;
      warn('QC 未通过，流程结束但成片已产出（见 out/qc-report.json）');
    }
  }
  log(`\n✔ fc run 完成，用时 ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}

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

async function cmdBatch(listArg, flags) {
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

  async function runOne(en) {
    const name = batchName(en.root || en.it.project || 'invalid', en.it, en.i);
    const t = Date.now();
    if (en.preError) {
      console.error(`✗ [${en.i + 1}/${entries.length}] ${en.root ? path.basename(en.root) : en.it.project} 预检失败: ${en.preError}`);
      results[en.i] = {project: en.root || en.it.project, ok: false, error: en.preError, sec: 0, skipped: true, startedAt: t, endedAt: t};
      return;
    }
    const logFile = path.join(logDir, `${name}.log`);
    const args = [SELF, 'run', en.root, ...batchChildArgs(flags, en.it)];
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
  ordered.forEach((r, i) => console.log(`${r.ok ? '✔' : '✗'} ${path.basename(r.project)}  ${r.sec}s${r.error ? '  ' + r.error.split('\n')[0] : ''}`));
  console.log(`总用时 ${((Date.now() - t0) / 1000).toFixed(0)}s · 成功 ${ordered.filter((r) => r.ok).length}/${ordered.length}`);
  if (flags.out) writeJson(path.resolve(flags.out), ordered);
  if (ordered.some((r) => !r.ok)) process.exitCode = 1;
  return ordered;
}

async function main() {
  const argv = process.argv.slice(2);
  const {_: args, flags} = parseArgs(argv);
  const cmd = args[0];
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(HELP);
    return;
  }
  if (cmd === 'new') return cmdNew(args.slice(1), flags);
  if (cmd === 'pin') return cmdPin(args.slice(1));
  if (cmd === 'status') return cmdStatus(args.slice(1));
  if (cmd === 'version') return cmdVersion();
  if (cmd === 'batch') return cmdBatch(args[1], flags);
  if (cmd === 'accept') {
    const root = resolveProject(args[1]);
    verifyProject(root, flags);
    return runAcceptance(root, flags);
  }
  if (cmd === 'selftest') {
    const rep = await runSelftest(args[1], flags);
    if (!rep.ok) process.exitCode = 1;
    return rep;
  }
  if (cmd === 'scenes') {
    console.log(SCENE_NAMES.join('\n'));
    return;
  }
  const root = resolveProject(args[1]);
  const table = {
    assets: cmdAssets,
    voice: cmdVoice,
    build: cmdBuild,
    preview: cmdPreview,
    render: cmdRender,
    post: cmdPost,
    qc: cmdQc,
    run: cmdRun,
  };
  const fn = table[cmd];
  if (!fn) {
    console.error(`未知命令: ${cmd}\n`);
    console.log(HELP);
    process.exitCode = 2;
    return;
  }
  verifyProject(root, flags);
  return withProjectLockAsync(root, () => fn(root, flags), {timeoutMs: Number(flags.wait || 0)});
}

main().catch((e) => {
  console.error('✗ ' + (e?.message || e));
  process.exitCode = 1;
});
