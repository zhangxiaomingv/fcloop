// fc-studio — 瘦 HTTP 服务：只读 fc-core API，不持有工程状态/锁；执行 = spawn `fc run`
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {KIT, KIT_BIN, STAGES, defaultProjectsRoot, listProjects, getProject} from '../../fc-core/src/api.mjs';

export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 8790;

const BOOL_FLAGS = ['force', 'allowSimilar', 'allowKitMismatch', 'resume', 'noDeliver', 'frames', 'strict'];
const PROVIDERS = ['edge', 'qwen', 'doubao'];

/** 校验 POST /run 的 flags（白名单 + 类型）；返回 {flags, error} */
export function validateRunFlags(input) {
  if (input === undefined || input === null) input = {};
  if (typeof input !== 'object' || Array.isArray(input)) return {error: '请求体必须是 JSON 对象'};
  const flags = {};
  for (const [k, v] of Object.entries(input)) {
    if (BOOL_FLAGS.includes(k)) {
      if (typeof v !== 'boolean') return {error: `${k} 必须是 boolean`};
      if (v) flags[k] = true;
    } else if (k === 'provider') {
      if (!PROVIDERS.includes(v)) return {error: `provider 可选: ${PROVIDERS.join(', ')}`};
      flags.provider = v;
    } else if (k === 'from' || k === 'to') {
      if (!STAGES.includes(v)) return {error: `${k} 可选: ${STAGES.join(', ')}`};
      flags[k] = v;
    } else if (k === 'concurrency') {
      if (!Number.isInteger(v) || v < 1 || v > 64) return {error: 'concurrency 必须是 1..64 的整数'};
      flags.concurrency = v;
    } else if (k === 'crf') {
      if (!Number.isInteger(v) || v < 1 || v > 51) return {error: 'crf 必须是 1..51 的整数'};
      flags.crf = v;
    } else if (k === 'deliverDir') {
      if (typeof v !== 'string' || !v.trim() || v.includes('\0')) return {error: 'deliverDir 必须是非空路径字符串'};
      flags.deliverDir = v;
    } else {
      return {error: `未知参数: ${k}（允许: ${[...BOOL_FLAGS, 'provider', 'from', 'to', 'concurrency', 'crf', 'deliverDir'].join(', ')}）`};
    }
  }
  if (flags.from && flags.to && STAGES.indexOf(flags.to) < STAGES.indexOf(flags.from)) return {error: `to=${flags.to} 早于 from=${flags.from}`};
  return {flags};
}

function flagsToArgs(flags) {
  const args = [];
  for (const k of BOOL_FLAGS) if (flags[k]) args.push(`--${k}`);
  for (const k of ['provider', 'from', 'to', 'concurrency', 'crf', 'deliverDir']) if (flags[k] !== undefined) args.push(`--${k}=${flags[k]}`);
  return args;
}

const PAGE = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FC Studio</title>
<style>
:root{color-scheme:dark}body{margin:0;font:14px/1.5 system-ui,"Noto Sans CJK SC",sans-serif;background:#0e1116;color:#e8eaf0}
header{padding:16px 24px;border-bottom:1px solid #222a36;display:flex;gap:12px;align-items:baseline}
h1{font-size:18px;margin:0}main{padding:20px 24px;max-width:1100px}
button{background:#243044;color:#e8eaf0;border:1px solid #35445c;border-radius:6px;padding:5px 12px;cursor:pointer}
button:hover{background:#2e3d56}.card{border:1px solid #222a36;border-radius:8px;padding:14px;margin-bottom:12px;background:#141922}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.muted{color:#8b95a7}.pill{font-size:12px;padding:1px 8px;border-radius:99px;background:#1e2837}
.stages{display:flex;gap:4px;margin-top:8px;flex-wrap:wrap}.st{font-size:11px;padding:1px 6px;border-radius:4px;background:#1c222c;color:#8b95a7}
.st.done{color:#7ee787;background:#16301d}.st.running{color:#ffd166;background:#33290f}.st.failed{color:#ff7b72;background:#3a1717}
.form{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}input,select{background:#0d1219;color:#e8eaf0;border:1px solid #2a3444;border-radius:6px;padding:4px 8px}
pre{background:#0d1219;padding:10px;border-radius:6px;overflow:auto;max-height:220px}
</style></head><body>
<header><h1>FC Studio</h1><span class="muted" id="sub">加载中…</span></header>
<main><div id="list"></div><h2 style="font-size:15px">任务</h2><div id="jobs" class="muted">暂无任务</div></main>
<script>
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function loadProjects() {
  const r = await fetch('/api/projects'); const {projects} = await r.json();
  $('#sub').textContent = projects.length + ' 个工程';
  $('#list').innerHTML = projects.map((p) => \`
    <div class="card">
      <div class="row"><strong>\${esc(p.id)}</strong><span class="pill">\${esc(p.orientation || '?')}</span><span class="pill">\${esc(p.theme || '?')}</span>
        <span class="muted">kit \${esc(p.kit?.version)} · \${p.mismatches?.length ? '⚠ ⚠' : '✓'} \${p.specOk ? '' : 'spec 错误: ' + esc(p.specError)}</span></div>
      <div class="row"><span>\${esc(p.title || '（无标题）')}</span><span class="muted">\${p.beats ?? 0} beats</span>
        \${p.mismatches?.length ? '<span class="pill">mismatch: ' + esc(p.mismatches.join(' | ')) + '</span>' : ''}</div>
      <div class="stages">\${['assets','voice','build','preview','render','post','qc'].map((s) => { const st = p.stages?.[s]?.status; return '<span class="st ' + (st || '') + '">' + s + '</span>'; }).join('')}</div>
      <div class="form">
        <select id="from-\${esc(p.id)}">\${['assets','voice','build','preview','render','post','qc'].map((s) => '<option value="' + s + '"' + (s === 'build' ? ' selected' : '') + '>' + s + '</option>').join('')}</select>
        <select id="to-\${esc(p.id)}">\${['assets','voice','build','preview','render','post','qc'].map((s) => '<option value="' + s + '"' + (s === 'qc' ? ' selected' : '') + '>' + s + '</option>').join('')}</select>
        <button data-run="\${esc(p.id)}">运行</button>
      </div>
    </div>\`).join('');
  document.querySelectorAll('[data-run]').forEach((b) => b.onclick = async () => {
    const id = b.dataset.run; const body = {from: $('#from-' + CSS.escape(id)).value, to: $('#to-' + CSS.escape(id)).value};
    const r = await fetch('/api/projects/' + encodeURIComponent(id) + '/run', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
    const j = await r.json(); if (!j.ok) alert(j.error || '启动失败'); loadJobs();
  });
}
async function loadJobs() {
  const r = await fetch('/api/jobs'); const {jobs} = await r.json();
  $('#jobs').innerHTML = jobs.length ? jobs.slice().reverse().map((j) => \`<div class="card"><div class="row"><strong>\${esc(j.id)}</strong><span class="pill">\${esc(j.status)}</span><span class="muted">\${esc(j.projectId)} · exit \${j.exitCode ?? '-'} · \${esc((j.flags && Object.keys(j.flags).join(',')) || '')}</span></div></div>\`).join('') : '暂无任务';
}
loadProjects(); loadJobs(); setInterval(loadJobs, 2000);
</script></body></html>`;

function sendJson(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'});
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('请求体过大'), {status: 413}));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * 创建 FC Studio HTTP server（不自动 listen，便于测试 port=0）
 * 只读 fc-core API；运行任务 = spawn `fc run`，日志落 <kit>/.state/studio/<job>.log
 */
export function createStudioServer({projectsRoot = defaultProjectsRoot(), fcBin = process.env.FC_BIN || KIT_BIN, kitRoot = KIT, maxBody = 64 * 1024} = {}) {
  const logDir = path.join(kitRoot, '.state', 'studio');
  fs.mkdirSync(logDir, {recursive: true});
  const jobs = new Map();
  const startedAt = Date.now();

  function startJob(project, flags) {
    const id = `j_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const logFile = path.join(logDir, `${id}.log`);
    const args = [fcBin, 'run', project.project, ...flagsToArgs(flags)];
    const job = {
      id,
      projectId: project.id,
      project: project.project,
      status: 'running',
      pid: null,
      startedAt: Date.now(),
      endedAt: null,
      exitCode: null,
      signal: null,
      flags,
      log: logFile,
      error: null,
    };
    jobs.set(id, job);
    const fd = fs.openSync(logFile, 'w');
    const child = spawn(process.execPath, args, {stdio: ['ignore', fd, fd], env: {...process.env, FC_STUDIO: id}});
    fs.closeSync(fd);
    job.pid = child.pid ?? null;
    child.on('error', (e) => {
      job.status = 'failed';
      job.error = String(e.message || e);
      job.endedAt = Date.now();
    });
    child.on('close', (code, signal) => {
      if (job.status === 'running') {
        job.status = code === 0 ? 'done' : 'failed';
        job.exitCode = code;
        job.signal = signal || null;
        job.endedAt = Date.now();
      }
    });
    return job;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname;
      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
        res.end(PAGE);
        return;
      }
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {ok: true, studio: 'fc-studio', kit: kitRoot, projectsRoot, fcBin, uptimeSec: Math.round((Date.now() - startedAt) / 1000), jobs: jobs.size});
        return;
      }
      if (req.method === 'GET' && pathname === '/api/projects') {
        sendJson(res, 200, {ok: true, projectsRoot, projects: listProjects({projectsRoot})});
        return;
      }
      if (req.method === 'GET' && pathname === '/api/jobs') {
        sendJson(res, 200, {ok: true, jobs: [...jobs.values()]});
        return;
      }
      const jobsMatch = pathname.match(/^\/api\/jobs\/([^/]+)$/);
      if (req.method === 'GET' && jobsMatch) {
        const job = jobs.get(decodeURIComponent(jobsMatch[1]));
        if (!job) return sendJson(res, 404, {ok: false, error: '未知任务'});
        sendJson(res, 200, {ok: true, job});
        return;
      }
      const runMatch = pathname.match(/^\/api\/projects\/(.+)\/run$/);
      if (runMatch) {
        if (req.method !== 'POST') return sendJson(res, 405, {ok: false, error: '仅支持 POST'});
        let id;
        try {
          id = runMatch[1].split('/').map(decodeURIComponent).join('/');
        } catch {
          return sendJson(res, 400, {ok: false, error: '非法工程 id'});
        }
        const project = getProject(id, {projectsRoot});
        if (!project) return sendJson(res, 404, {ok: false, error: `未知工程: ${id}`});
        let body = {};
        try {
          const raw = await readBody(req, maxBody);
          if (raw.trim()) {
            try {
              body = JSON.parse(raw);
            } catch {
              return sendJson(res, 400, {ok: false, error: '无效 JSON'});
            }
          }
        } catch (e) {
          return sendJson(res, e.status || 400, {ok: false, error: e.message});
        }
        const v = validateRunFlags(body);
        if (v.error) return sendJson(res, 400, {ok: false, error: v.error});
        const job = startJob(project, v.flags);
        sendJson(res, 202, {ok: true, job});
        return;
      }
      const projMatch = pathname.match(/^\/api\/projects\/(.+)$/);
      if (req.method === 'GET' && projMatch) {
        let id;
        try {
          id = projMatch[1].split('/').map(decodeURIComponent).join('/');
        } catch {
          return sendJson(res, 400, {ok: false, error: '非法工程 id'});
        }
        const project = getProject(id, {projectsRoot});
        if (!project) return sendJson(res, 404, {ok: false, error: `未知工程: ${id}`});
        sendJson(res, 200, {ok: true, project});
        return;
      }
      sendJson(res, 404, {ok: false, error: '未找到'});
    } catch (e) {
      if (!res.headersSent) sendJson(res, 500, {ok: false, error: String(e?.message || e)});
      else res.end();
    }
  });
  server.jobs = jobs;
  server.studioLogDir = logDir;
  server.projectsRoot = projectsRoot;
  server.fcBin = fcBin;
  return server;
}

export function listenStudio(server, {host = DEFAULT_HOST, port = DEFAULT_PORT} = {}) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      const addr = server.address();
      resolve({host: addr.address, port: addr.port, url: `http://${addr.address}:${addr.port}`});
    });
  });
}
