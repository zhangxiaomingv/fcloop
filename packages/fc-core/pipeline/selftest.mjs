// FC Pipeline v2 — 可重复构建自检（P0-3）：指定阶段续跑 / 中断恢复 / 批量失败隔离 / 资源控制 / 并发安全 / 版本守卫
// 以已通过 fc accept 的工程为基线，复制到临时工作区跑破坏性用例，绝不改动基线交付文件。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn, spawnSync} from 'node:child_process';
import {KIT, KIT_BIN, ensureDir, exists, log, readJson, resolveProject, sleep, writeJson} from './common.mjs';
import {loadSpec} from '../../fc-spec/src/index.mjs';
import {atomicWriteJson, invalidateFrom, readState, sha256File, STAGE_ORDER} from './state.mjs';
import {kitIdentity} from './kit.mjs';

const FC_BIN = KIT_BIN;
const KIT_META = readJson(path.join(KIT, 'fc-kit.json'), {});
const BAD_KW = '__FC_SELFTEST_NO_SUCH_KW__';

function runFc(args, {logFile, timeout = 60 * 60 * 1000, env} = {}) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [FC_BIN, ...args], {cwd: KIT, encoding: 'utf8', timeout, maxBuffer: 128 * 1024 * 1024, env: {...process.env, ...(env || {})}});
  const text = `${r.stdout || ''}${r.stderr || ''}`;
  if (logFile) {
    ensureDir(path.dirname(logFile));
    fs.writeFileSync(logFile, text);
  }
  return {ok: !r.error && r.status === 0, status: r.status, signal: r.signal, error: r.error ? String(r.error.message || r.error) : null, sec: +((Date.now() - t0) / 1000).toFixed(1), text, log: logFile || null};
}

function spawnDetached(args, logFile) {
  ensureDir(path.dirname(logFile));
  const fd = fs.openSync(logFile, 'w');
  const child = spawn(process.execPath, [FC_BIN, ...args], {cwd: KIT, detached: true, stdio: ['ignore', fd, fd], env: {...process.env}});
  fs.closeSync(fd);
  const done = new Promise((resolve) => {
    child.on('error', () => {});
    child.on('close', (code, signal) => resolve({code, signal}));
  });
  return {child, pid: child.pid, done, logFile};
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function killTree(pid) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {}
  try {
    process.kill(pid, 'SIGKILL');
  } catch {}
}

async function waitFor(fn, timeoutMs, poll = 200) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      if (fn()) return true;
    } catch {}
    if (Date.now() > deadline) return false;
    await sleep(poll);
  }
}

const COPY_DIRS = [];
let COPY_BASE = null;

function copyProject(base, name) {
  // 工程副本放 ~/ 下一级：node_modules 软链（指向共享池）与 fc-scenes 裸模块名解析保持一致
  const dst = `${COPY_BASE}-${name}`;
  COPY_DIRS.push(dst);
  fs.rmSync(dst, {recursive: true, force: true});
  ensureDir(path.dirname(dst));
  const r = spawnSync('cp', ['-a', base, dst], {encoding: 'utf8'});
  if (r.status !== 0) throw new Error(`cp -a 失败 (${name}): ${(r.stderr || '').slice(0, 300)}`);
  try {
    fs.unlinkSync(path.join(dst, '.fc', 'lock'));
  } catch {}
  return dst;
}

function listFiles(dir, re) {
  const out = [];
  if (!exists(dir)) return out;
  const walk = (d) => {
    for (const n of fs.readdirSync(d).sort()) {
      const f = path.join(d, n);
      const st = fs.lstatSync(f);
      if (st.isDirectory()) walk(f);
      else if (!re || re.test(n)) out.push(f);
    }
  };
  walk(dir);
  return out;
}

function voiceFiles(root) {
  return [...listFiles(path.join(root, 'audio', 'vo')), ...listFiles(path.join(root, 'public', 'audio'), /^vo\d+_norm\.mp3$/)].sort();
}

function snapTree(paths) {
  const out = {};
  const files = [];
  for (const p of paths) {
    let st;
    try {
      st = fs.statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) files.push(...listFiles(p));
    else files.push(p);
  }
  for (const f of files) {
    const st = fs.statSync(f);
    out[f] = {sha: sha256File(f), size: st.size, mtimeMs: Math.round(st.mtimeMs), ino: st.ino};
  }
  return out;
}

function sameSnap(a, b) {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) return false;
  return ka.every((k) => a[k].sha === b[k].sha && a[k].size === b[k].size && a[k].mtimeMs === b[k].mtimeMs);
}

function tmpLeftovers(root) {
  const bad = [];
  const walk = (dir, depth = 0) => {
    if (!exists(dir) || depth > 4) return;
    for (const name of fs.readdirSync(dir)) {
      if (name === 'node_modules' || name === '.git' || name === '.fc') continue;
      const f = path.join(dir, name);
      let st;
      try {
        st = fs.statSync(f);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (name === '_tmp' || /^\.preview-/.test(name)) bad.push(path.relative(root, f) + '/');
        else walk(f, depth + 1);
      } else if (/\.(tmp-\d+-[0-9a-f]+|part-\d+)(\.|$)/.test(name) || /\.tmp-\d+/.test(name)) {
        bad.push(path.relative(root, f));
      }
    }
  };
  walk(root);
  return bad;
}

function allStagesDone(root) {
  const st = readState(root).stages || {};
  return STAGE_ORDER.every((s) => st[s]?.status === 'done');
}

function stageStatus(root, s) {
  return readState(root).stages?.[s]?.status || null;
}

function injectBadSfx(root) {
  const f = path.join(root, 'scripts', 'spec.json');
  const orig = fs.readFileSync(f, 'utf8');
  const spec = JSON.parse(orig);
  const b = spec.beats[0];
  b.sfx = [...(b.sfx || []), {kw: BAD_KW}];
  writeJson(f, spec);
  return orig;
}

function restoreSpec(root, orig) {
  fs.writeFileSync(path.join(root, 'scripts', 'spec.json'), orig);
}

function deliveryState(root, deliverDir) {
  const spec = readJson(path.join(root, 'scripts', 'spec.json'));
  const dv = spec.meta?.deliver;
  const manifest = readJson(path.join(root, 'out', 'manifest.json'), null);
  if (!dv?.file) return {complete: false, reason: 'spec 无 deliver'};
  const final = path.join(deliverDir, dv.file);
  const cover = dv.cover ? path.join(deliverDir, dv.cover) : null;
  const checks = {
    finalExists: exists(final),
    coverExists: !cover || exists(cover),
    finalShaMatches: !!manifest?.sha256?.final && exists(final) && sha256File(final) === manifest.sha256.final,
    coverShaMatches: !cover || (!!manifest?.sha256?.cover && exists(cover) && sha256File(cover) === manifest.sha256.cover),
    manifestListsDeliver: !!manifest?.delivered?.some((p) => path.resolve(p) === path.resolve(final)),
  };
  return {complete: Object.values(checks).every(Boolean), checks, final, cover};
}

function maxOverlap(recs) {
  const ev = [];
  for (const r of recs) {
    if (!r || r.skipped) continue;
    ev.push({t: r.startedAt, d: 1});
    ev.push({t: r.endedAt, d: -1});
  }
  ev.sort((a, b) => a.t - b.t || a.d - b.d);
  let cur = 0;
  let max = 0;
  for (const e of ev) {
    cur += e.d;
    if (cur > max) max = cur;
  }
  return max;
}

function overlapPairs(recs) {
  let n = 0;
  const live = recs.filter((r) => r && !r.skipped);
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const ov = Math.min(live[i].endedAt, live[j].endedAt) - Math.max(live[i].startedAt, live[j].startedAt);
      if (ov > 500) n++;
    }
  }
  return n;
}

function recFor(recs, root) {
  return (recs || []).find((r) => r && path.resolve(r.project || '') === path.resolve(root));
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

export async function runSelftest(baseArg, flags = {}) {
  const base = resolveProject(baseArg || KIT_META.acceptance?.vertical);
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const work = path.join('/tmp', `fc-selftest-${stamp}-${process.pid}`);
  COPY_BASE = path.join(os.homedir(), `.fc-selftest-${stamp}-${process.pid}`);
  COPY_DIRS.length = 0;
  const logDir = path.join(work, 'logs');
  const deliverRoot = path.join(work, 'deliver');
  ensureDir(logDir);
  ensureDir(deliverRoot);
  const kit = kitIdentity();
  const cpus = os.cpus().length;
  const t0 = Date.now();
  const checks = [];
  const mode = flags.keep ? 'keep' : 'rm';

  function check(id, ok, detail = '') {
    const pass = !!ok;
    checks.push({id, ok: pass, detail: String(detail).slice(0, 700)});
    log(`  ${pass ? '✔' : '✗'} [${id}] ${detail}`);
    return pass;
  }

  log(`selftest: base=${base} · work=${work}`);

  // ---- 0. 基线必须是已验收、全阶段完成的工程 ----
  let baseReady = false;
  try {
    const rep = readJson(path.join(base, 'out', 'accept-report.json'), null);
    const spec = loadSpec(base, {quiet: true});
    const slug = spec.meta?.slug;
    const cfg = readJson(path.join(base, 'fc.config.json'), {});
    const pinOk = cfg.kit && cfg.kit.version === kit.version && cfg.kit.commit === kit.commit && cfg.kit.specVersion === kit.specVersion;
    baseReady = !!(rep?.ok && allStagesDone(base) && exists(path.join(base, 'out', `${slug}-final.mp4`)) && pinOk);
    check('base.ready', baseReady, `accept-report.ok=${rep?.ok} stages=${allStagesDone(base)} pin=${pinOk}; kit ${kit.version}/${kit.commit.slice(0, 10)}/spec v${kit.specVersion}`);
  } catch (e) {
    check('base.ready', false, e.message);
  }
  if (!baseReady) {
    const report = {ok: false, kit, base, workdir: work, startedAt: new Date(t0).toISOString(), finishedAt: new Date().toISOString(), elapsedSec: +((Date.now() - t0) / 1000).toFixed(1), cpus, checks};
    finish(report, stamp);
    return report;
  }

  // ---- 1. 版本守卫：工程 pin 不一致时禁止运行 ----
  log('\n== 1. 版本守卫 ==');
  try {
    const p = copyProject(base, 'p_pin');
    const cfgFile = path.join(p, 'fc.config.json');
    const origCfg = fs.readFileSync(cfgFile, 'utf8');
    const cfg = JSON.parse(origCfg);
    cfg.kit.commit = '0'.repeat(40);
    writeJson(cfgFile, cfg);
    const st = runFc(['status', p], {logFile: path.join(logDir, 'pin-status.log')});
    check('version.status_mismatch', st.text.includes('kit commit 不一致'), 'fc status 显示 pin 不一致');
    const r = runFc(['run', p, '--resume', `--deliverDir=${path.join(deliverRoot, 'pin')}`], {logFile: path.join(logDir, 'pin-run.log')});
    check('version.pin_guard', !r.ok && r.text.includes('版本/依赖一致性校验失败') && r.text.includes('kit commit 不一致'), `exit=${r.status} · 未放行不同生产规范`);
    fs.writeFileSync(cfgFile, origCfg);
    const st2 = runFc(['status', p], {logFile: path.join(logDir, 'pin-status2.log')});
    check('version.restored', st2.text.includes('mismatch: 无'), '恢复 pin 后 mismatch 无');
  } catch (e) {
    check('version.pin_guard', false, e.message);
  }

  // ---- 2. 失败后从指定阶段续跑（同一份 spec 不重复 TTS/下载/覆盖） ----
  log('\n== 2. 指定阶段失败与续跑 ==');
  try {
    const p = copyProject(base, 'p_stage');
    const d = path.join(deliverRoot, 'p_stage');
    const voBefore = snapTree(voiceFiles(p));
    const orig = injectBadSfx(p);
    const r1 = runFc(['run', p, '--resume', `--deliverDir=${d}`], {logFile: path.join(logDir, 'stage-fail.log')});
    check('stage.fail_exit', !r1.ok && r1.status === 1, `exit=${r1.status} ${r1.sec}s`);
    check('stage.fail_at_build', r1.text.includes('sfx 关键词') && r1.text.includes(BAD_KW), 'build 报 sfx 关键词未在字幕中出现');
    check('stage.fail_stage_state', stageStatus(p, 'build') === 'failed', `state.build=${stageStatus(p, 'build')}`);
    check('stage.fail_cache_hit', r1.text.includes('assets 已是最新') && r1.text.includes('voice 已是最新') && !r1.text.includes('TTS 合成'), 'assets/voice 命中缓存，未调用 TTS');
    const voMid = snapTree(voiceFiles(p));
    check('stage.fail_voice_untouched', sameSnap(voBefore, voMid), `${Object.keys(voBefore).length} 个配音文件 sha+mtime 未变`);
    const failLeftovers = tmpLeftovers(p);
    check('stage.fail_no_leftovers', failLeftovers.length === 0, failLeftovers.join(', ') || '无临时残留');

    restoreSpec(p, orig);
    const r2 = runFc(['run', p, '--from=build', `--deliverDir=${d}`], {logFile: path.join(logDir, 'stage-resume.log')});
    check('stage.resume_exit', r2.ok, `exit=${r2.status} ${r2.sec}s`);
    check('stage.resume_skips_earlier', r2.text.includes('跳过 assets') && r2.text.includes('跳过 voice'), '--from=build 跳过 assets/voice');
    check('stage.resume_no_tts', !r2.text.includes('TTS 合成') && !r2.text.includes('新合成'), '续跑未重新合成配音');
    const voAfter = snapTree(voiceFiles(p));
    check('stage.resume_voice_untouched', sameSnap(voBefore, voAfter), `${Object.keys(voBefore).length} 个配音文件 sha+mtime 未变`);
    check('stage.resume_all_done', allStagesDone(p), '7 个阶段均 done');
    const del = deliveryState(p, d);
    check('stage.resume_delivery', del.complete, JSON.stringify(del.checks));
    const left2 = tmpLeftovers(p);
    check('stage.resume_no_leftovers', left2.length === 0, left2.join(', ') || '无临时残留');
  } catch (e) {
    check('stage.resume_exit', false, e.message);
  }

  // ---- 3. 渲染中断（SIGKILL）后恢复 ----
  log('\n== 3. 中断恢复 ==');
  try {
    const p = copyProject(base, 'p_kill');
    const d = path.join(deliverRoot, 'p_kill');
    const slug = loadSpec(p, {quiet: true}).meta?.slug;
    const voBefore = snapTree(voiceFiles(p));
    const run = spawnDetached(['run', p, '--from=render', `--deliverDir=${d}`], path.join(logDir, 'kill-run.log'));
    const lockFile = path.join(p, '.fc', 'lock');
    const running = await waitFor(() => exists(lockFile) && stageStatus(p, 'render') === 'running', 60000, 200);
    const holder = readJson(lockFile, null);
    check('interrupt.lock_and_running', running && holder?.pid === run.pid, `lock pid=${holder?.pid} render=${stageStatus(p, 'render')}`);
    const renderTmpLog = () => listFiles(path.join(p, 'out'), /^render\.tmp-.*\.log$/)[0];
    const progressed = await waitFor(() => {
      const f = renderTmpLog();
      return f && /Rendered [1-9]\d*\//.test(readText(f));
    }, 90000, 300);
    const tmpBefore = tmpLeftovers(p);
    check('interrupt.in_flight_tmp', progressed && tmpBefore.length > 0, `${progressed ? '渲染进度进行中' : '未观察到渲染进度'} · ${tmpBefore.join(', ') || '无临时文件'}`);
    killTree(run.pid);
    await Promise.race([run.done, sleep(8000)]);
    await waitFor(() => !pidAlive(run.pid), 8000, 150);
    check('interrupt.stale_lock', exists(lockFile) && readJson(lockFile, null)?.pid === run.pid, 'SIGKILL 后留下 stale 锁');
    check('interrupt.stale_state', stageStatus(p, 'render') === 'running', `state.render=${stageStatus(p, 'render')}`);
    check('interrupt.tmp_on_disk', tmpLeftovers(p).length > 0, tmpLeftovers(p).join(', '));

    const r = runFc(['run', p, '--resume', `--deliverDir=${d}`], {logFile: path.join(logDir, 'kill-resume.log')});
    check('interrupt.resume_exit', r.ok, `exit=${r.status} ${r.sec}s`);
    check(
      'interrupt.resume_cache_hits',
      r.text.includes('assets 已是最新') && r.text.includes('voice 已是最新') && r.text.includes('build 已是最新') && r.text.includes('preview 已是最新'),
      'assets/voice/build/preview 全部命中缓存'
    );
    check('interrupt.resume_no_tts', !r.text.includes('TTS 合成') && !r.text.includes('新合成'), '恢复过程未重新合成配音');
    check('interrupt.resume_render_post', r.text.includes('render 完成') && r.text.includes('post 完成'), '重跑 render → post');
    check('interrupt.resume_cleaned', r.text.includes('已清理') && tmpLeftovers(p).length === 0, `清理日志=${r.text.includes('已清理')} 残留=${tmpLeftovers(p).length}`);
    check('interrupt.lock_released', !exists(lockFile), '.fc/lock 已释放');
    check('interrupt.voice_untouched', sameSnap(voBefore, snapTree(voiceFiles(p))), `${Object.keys(voBefore).length} 个配音文件 sha+mtime 未变`);
    check('interrupt.all_done', allStagesDone(p), '7 个阶段均 done');
    const del = deliveryState(p, d);
    check('interrupt.delivery', del.complete, JSON.stringify(del.checks));
  } catch (e) {
    check('interrupt.resume_exit', false, e.message);
  }

  // ---- 4. fc batch：失败隔离 + 任务恢复 ----
  log('\n== 4. batch 失败隔离与恢复 ==');
  let pGood = null;
  let dGood = null;
  let goodSnap = null;
  try {
    pGood = copyProject(base, 'p_good');
    dGood = path.join(deliverRoot, 'p_good');
    // 预热参数与 batch --jobs=2 子进程一致（FC_RENDER_CONCURRENCY 与 --allowSimilar 都进阶段指纹）
    const batchJobs2 = Math.min(2, Math.max(1, cpus));
    const warm = runFc(['run', pGood, '--allowSimilar', `--deliverDir=${dGood}`], {
      logFile: path.join(logDir, 'batch-good-warm.log'),
      env: {FC_RENDER_CONCURRENCY: String(Math.max(1, Math.floor(cpus / batchJobs2)))},
    });
    check('batch.good_warm', warm.ok, `exit=${warm.status} ${warm.sec}s`);
    goodSnap = snapTree([path.join(pGood, 'out'), dGood]);

    const pBad = copyProject(base, 'p_bad');
    const dBad = path.join(deliverRoot, 'p_bad');
    invalidateFrom(pBad, 'build');
    const origBad = injectBadSfx(pBad);
    const list = path.join(work, 'batch-iso.json');
    writeJson(list, [
      {project: pGood, name: 'good', flags: {deliverDir: dGood}},
      {project: pBad, name: 'bad', flags: {deliverDir: dBad}},
    ]);
    const res1File = path.join(work, 'batch-iso-res1.json');
    const b1 = runFc(['batch', list, '--jobs=2', '--allowSimilar', `--out=${res1File}`], {logFile: path.join(logDir, 'batch-iso-run1.log')});
    const res1 = readJson(res1File, []);
    const rGood = recFor(res1, pGood);
    const rBad = recFor(res1, pBad);
    check('batch.iso_exit', !b1.ok && b1.status === 1, `exit=${b1.status} ${b1.sec}s`);
    check('batch.iso_records', res1.length === 2 && !!rGood && !!rBad, `${res1.length} 条记录`);
    check('batch.iso_good_ok', !!rGood?.ok, `good ok=${rGood?.ok} ${rGood?.sec}s`);
    check('batch.iso_bad_fail', rBad && !rBad.ok && rBad.code === 1 && /sfx 关键词/.test(rBad.tail || ''), `bad ok=${rBad?.ok} code=${rBad?.code} tail=${(rBad?.tail || '').split('\n').pop()}`);
    check('batch.iso_bad_log', !!rBad?.log && exists(rBad.log), rBad?.log || '无日志');
    check('batch.iso_good_unchanged', sameSnap(goodSnap, snapTree([path.join(pGood, 'out'), dGood])), '同一批次内失败项目未影响已完成项目产物（sha+mtime 不变）');
    check('batch.iso_bad_not_delivered', !deliveryState(pBad, dBad).complete, `state.build=${stageStatus(pBad, 'build')} deliver.complete=false`);

    restoreSpec(pBad, origBad);
    const res2File = path.join(work, 'batch-iso-res2.json');
    const b2 = runFc(['batch', list, '--jobs=2', '--resume', '--allowSimilar', `--out=${res2File}`], {logFile: path.join(logDir, 'batch-iso-run2.log')});
    const res2 = readJson(res2File, []);
    const g2 = recFor(res2, pGood);
    const b2rec = recFor(res2, pBad);
    const badLog = readText(b2rec?.log);
    check('batch.recover_exit', b2.ok && b2.status === 0, `exit=${b2.status} ${b2.sec}s`);
    check('batch.recover_both_ok', !!g2?.ok && !!b2rec?.ok, `good=${g2?.ok} bad=${b2rec?.ok} bad=${b2rec?.sec}s`);
    check('batch.recover_no_tts', !badLog.includes('TTS 合成') && !badLog.includes('新合成'), '恢复运行未重新合成配音');
    check('batch.recover_pipeline', badLog.includes('render 完成') && badLog.includes('post 完成') && badLog.includes('QC 通过'), '坏项目从 build 继续至 QC 通过');
    check('batch.recover_delivery', deliveryState(pBad, dBad).complete, JSON.stringify(deliveryState(pBad, dBad).checks));
    check('batch.recover_bad_done', allStagesDone(pBad) && tmpLeftovers(pBad).length === 0, `allDone=${allStagesDone(pBad)} leftovers=${tmpLeftovers(pBad).length}`);
    check('batch.recover_good_unchanged', sameSnap(goodSnap, snapTree([path.join(pGood, 'out'), dGood])), '恢复批次未改动原本成功的项目');
  } catch (e) {
    check('batch.recover_exit', false, e.message);
  }

  // ---- 5. fc batch：资源控制（并发上限 + 子进程 render concurrency + 真实并发重叠） ----
  log('\n== 5. batch 资源控制 ==');
  try {
    const roots = [1, 2, 3].map((i) => copyProject(base, `p_r${i}`));
    const mk = (roots2, jobs, outName) => {
      const listFile = path.join(work, `batch-res-${outName}.json`);
      writeJson(listFile, roots2.map((r, i) => ({project: r, name: `r${i + 1}`, flags: {from: 'preview', to: 'preview', deliverDir: path.join(deliverRoot, `r${i + 1}`)}})));
      const rf = path.join(work, `batch-res-${outName}-res.json`);
      const run = runFc(['batch', listFile, `--jobs=${jobs}`, '--allowSimilar', `--out=${rf}`], {logFile: path.join(logDir, `batch-res-${outName}.log`)});
      return {run, res: readJson(rf, [])};
    };
    const a = mk(roots, 2, 'j2');
    const expJobs = Math.min(2, Math.max(1, cpus));
    const expConc = Math.max(1, Math.floor(cpus / expJobs));
    check('batch.res.exit', a.run.ok && a.res.length === 3 && a.res.every((r) => r.ok), `exit=${a.run.status} ok=${a.res.filter((r) => r.ok).length}/3`);
    check('batch.res.jobs_clamped_msg', a.run.text.includes(`并发 jobs=${expJobs}`), a.run.text.match(/并发 jobs=\d+（CPU \d+）/)?.[0] || '未找到并发日志');
    check('batch.res.render_concurrency', a.res.every((r) => r.renderConcurrency === expConc), `jobs=${expJobs} → 每子进程 FC_RENDER_CONCURRENCY=${expConc}（CPU=${cpus}）`);
    const ovA = maxOverlap(a.res);
    check('batch.res.max_overlap', ovA === expJobs, `同时运行上限=${ovA}（期望 ${expJobs}）`);
    check('batch.res.real_parallel', overlapPairs(a.res) >= 1, `时间区间重叠项目对=${overlapPairs(a.res)}`);

    const b = mk(roots.slice(0, 2), 999, 'j999');
    const clamped = Math.min(999, Math.max(1, cpus));
    const expConc1 = Math.max(1, Math.floor(cpus / clamped));
    check('batch.res.jobs_upper_clamp', b.run.ok && b.run.text.includes(`并发 jobs=${clamped}`), `--jobs=999 → ${b.run.text.match(/并发 jobs=\d+/)?.[0]}`);
    check('batch.res.concurrency_one', b.res.every((r) => r.renderConcurrency === expConc1), `每子进程 FC_RENDER_CONCURRENCY=${b.res[0]?.renderConcurrency}（期望 ${expConc1}）`);
    check('batch.res.overlap_bounded', maxOverlap(b.res) === Math.min(2, clamped), `重叠=${maxOverlap(b.res)}（期望 ${Math.min(2, clamped)}）`);
  } catch (e) {
    check('batch.res.exit', false, e.message);
  }

  // ---- 6. fc batch / 锁：并发安全（重复工程 / 交付冲突 / 同工程并发锁） ----
  log('\n== 6. 并发安全 ==');
  try {
    if (pGood && dGood) {
      const snapBefore = snapTree([path.join(pGood, 'out'), dGood]);
      const dupList = path.join(work, 'batch-dup.json');
      writeJson(dupList, [
        {project: pGood, flags: {deliverDir: dGood}},
        {project: pGood, flags: {deliverDir: dGood}},
      ]);
      const dupOut = path.join(work, 'batch-dup-res.json');
      const dup = runFc(['batch', dupList, '--jobs=2', '--allowSimilar', `--out=${dupOut}`], {logFile: path.join(logDir, 'batch-dup.log')});
      const dupRes = readJson(dupOut, []);
      check('safety.dup_root', !dup.ok && dupRes.length === 2 && dupRes.every((r) => !r.ok && /重复工程/.test(r.error || '')), dupRes.map((r) => r.error).join(' | '));
      check('safety.dup_untouched', sameSnap(snapBefore, snapTree([path.join(pGood, 'out'), dGood])), '重复工程未执行、产物未变');

      const pd1 = copyProject(base, 'p_d1');
      const pd2 = copyProject(base, 'p_d2');
      const shared = path.join(deliverRoot, 'conflict');
      const dvList = path.join(work, 'batch-dv.json');
      writeJson(dvList, [
        {project: pd1, flags: {deliverDir: shared, from: 'post', to: 'post'}},
        {project: pd2, flags: {deliverDir: shared, from: 'post', to: 'post'}},
      ]);
      const dvOut = path.join(work, 'batch-dv-res.json');
      const dv = runFc(['batch', dvList, '--jobs=2', '--allowSimilar', `--out=${dvOut}`], {logFile: path.join(logDir, 'batch-dv.log')});
      const dvRes = readJson(dvOut, []);
      check('safety.deliver_conflict', !dv.ok && dvRes.length === 2 && dvRes.every((r) => !r.ok && /交付文件冲突/.test(r.error || '')), dvRes.map((r) => r.error).join(' | '));
      check('safety.deliver_untouched', !exists(shared), `共享交付目录未创建/未写入: ${shared}`);
    } else check('safety.dup_root', false, '依赖 p_good 缺失');

    const pLock = copyProject(base, 'p_lock');
    const dLock = path.join(deliverRoot, 'p_lock');
    const hold = spawnDetached(['run', pLock, '--from=render', `--deliverDir=${dLock}`], path.join(logDir, 'lock-hold.log'));
    const lockFile = path.join(pLock, '.fc', 'lock');
    const locked = await waitFor(() => exists(lockFile) && stageStatus(pLock, 'render') === 'running', 60000, 150);
    const second = runFc(['run', pLock, '--resume', `--deliverDir=${dLock}`], {logFile: path.join(logDir, 'lock-second.log')});
    check('safety.lock_busy', locked && !second.ok && second.status === 1 && second.text.includes('工程锁 被进程'), `exit=${second.status} ${second.sec}s ${second.text.trim().split('\n').pop()?.slice(0, 80)}`);
    check('safety.lock_fail_fast', second.sec < 5, `${second.sec}s 内拒绝`);
    check('safety.lock_holder_alive', pidAlive(hold.pid), `持锁进程 ${hold.pid} 未被打断`);
    killTree(hold.pid);
    await Promise.race([hold.done, sleep(8000)]);
    await waitFor(() => !pidAlive(hold.pid), 8000, 150);
  } catch (e) {
    check('safety.lock_busy', false, e.message);
  }

  // ---- 架构边界 & 包级测试（v2.1.0 拆分后） ----
  try {
    const {checkArchitecture} = await import('../src/arch.mjs');
    const arch = checkArchitecture({kitRoot: KIT});
    check('arch.boundaries', arch.ok, `扫描 ${arch.files} 文件，包 ${arch.packages.length}，违规 ${arch.violations.length + arch.projectViolations.length}${arch.violations[0] ? ' 例: ' + JSON.stringify(arch.violations[0]) : ''}`);
  } catch (e) {
    check('arch.boundaries', false, e.message);
  }
  try {
    const testFiles = [];
    for (const pkg of fs.readdirSync(path.join(KIT, 'packages'))) {
      const dir = path.join(KIT, 'packages', pkg, 'test');
      if (!exists(dir)) continue;
      for (const f of fs.readdirSync(dir)) if (f.endsWith('.test.mjs')) testFiles.push(path.join(dir, f));
    }
    const r = spawnSync(process.execPath, ['--test', ...testFiles], {cwd: KIT, encoding: 'utf8', timeout: 300000});
    const out = `${r.stdout || ''}\n${r.stderr || ''}`;
    const m = out.match(/(?:#|ℹ) pass (\d+)[\s\S]*?(?:#|ℹ) fail (\d+)/);
    check('packages.tests', r.status === 0 && testFiles.length > 0, `${testFiles.length} 个测试文件 · pass=${m ? m[1] : '?'} fail=${m ? m[2] : '?'}${r.status === 0 ? '' : ' 输出尾部: ' + out.slice(-300).replace(/\s+/g, ' ')}`);
  } catch (e) {
    check('packages.tests', false, e.message);
  }

  const passed = checks.filter((c) => c.ok).length;
  const report = {
    ok: passed === checks.length && checks.length > 0,
    kit,
    base,
    workdir: work,
    copies: [...COPY_DIRS],
    startedAt: new Date(t0).toISOString(),
    finishedAt: new Date().toISOString(),
    elapsedSec: +((Date.now() - t0) / 1000).toFixed(1),
    cpus,
    summary: {passed, total: checks.length},
    checks,
    workdirKept: mode === 'keep' || passed !== checks.length,
  };
  finish(report, stamp, mode === 'rm' && report.ok);
  return report;
}

function finish(report, stamp, removeWork = false) {
  const dir = path.join(KIT, '.state', 'selftest', stamp);
  ensureDir(dir);
  const file = path.join(dir, 'report.json');
  atomicWriteJson(file, report);
  atomicWriteJson(path.join(KIT, '.state', 'selftest', 'latest.json'), report);
  // 保留小体积日志副本，大工作区（工程副本）成功后删除
  const srcLogs = path.join(report.workdir, 'logs');
  if (exists(srcLogs)) fs.cpSync(srcLogs, path.join(dir, 'logs'), {recursive: true, force: true});
  if (removeWork) {
    fs.rmSync(report.workdir, {recursive: true, force: true});
    for (const d of report.copies || []) fs.rmSync(d, {recursive: true, force: true});
    report.workdirKept = false;
    atomicWriteJson(file, report);
    atomicWriteJson(path.join(KIT, '.state', 'selftest', 'latest.json'), report);
  }
  log(`\n${report.ok ? '自检通过' : '自检失败'}：${report.summary.passed}/${report.summary.total} 项 → ${file}`);
  if (report.workdirKept && exists(report.workdir)) log(`工作区保留: ${report.workdir}`);
}
