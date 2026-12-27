// fc-studio — 瘦 HTTP 服务：只读 fc-core API，不持有工程状态/锁；执行 = spawn `fc run`
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {KIT, KIT_BIN, STAGES, defaultProjectsRoot, listProjects, getProject, recordMetrics, metricsOverview, abReport} from '../../fc-core/src/api.mjs';

export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 8790;

const BOOL_FLAGS = ['force', 'allowSimilar', 'allowKitMismatch', 'resume', 'noDeliver', 'frames', 'strict'];
const PROVIDERS = ['edge', 'qwen', 'doubao', 'heygen'];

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
<header><h1>FC Studio</h1><span class="muted" id="sub">加载中…</span><a href="/review" style="margin-left:auto;color:#7aa2ff">数据复盘 →</a></header>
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

const REVIEW_PAGE = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FC Studio · 数据复盘</title>
<style>
:root{color-scheme:dark}body{margin:0;font:14px/1.5 system-ui,"Noto Sans CJK SC",sans-serif;background:#0e1116;color:#e8eaf0}
header{padding:16px 24px;border-bottom:1px solid #222a36;display:flex;gap:12px;align-items:baseline}a{color:#7aa2ff;text-decoration:none}
h1{font-size:18px;margin:0}h2{font-size:15px;margin:22px 0 8px}main{padding:20px 24px;max-width:1180px}
button{background:#243044;color:#e8eaf0;border:1px solid #35445c;border-radius:6px;padding:5px 12px;cursor:pointer}
button:hover{background:#2e3d56}.card{border:1px solid #222a36;border-radius:8px;padding:14px;margin-bottom:12px;background:#141922}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.muted{color:#8b95a7}.pill{font-size:12px;padding:1px 8px;border-radius:99px;background:#1e2837}
input,select{background:#0d1219;color:#e8eaf0;border:1px solid #2a3444;border-radius:6px;padding:4px 8px}
.form{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.form label{font-size:12px;color:#8b95a7;display:flex;flex-direction:column;gap:2px}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:5px 8px;border-bottom:1px solid #222a36;text-align:left;vertical-align:top}th{color:#8b95a7;font-weight:500}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
</style></head><body>
<header><h1>FC Studio · 数据复盘</h1><span class="muted" id="sub">加载中…</span><a href="/" style="margin-left:auto">← 出片台</a></header>
<main>
<div class="card"><strong>录入发布指标</strong><div class="form" id="rec" style="margin-top:10px">
<label>标题/工程<input data-f="title" placeholder="标题或工程路径" size="22"></label>
<label>窗口<select data-f="window"><option>24h</option><option selected>3d</option><option>7d</option></select></label>
<label>模板<input data-f="template" size="12"></label>
<label>结构<input data-f="structure" size="10" placeholder="debunk/case/pitfall/sop/data/counter"></label>
<label>hook 开头<input data-f="hook" size="16"></label>
<label>封面<input data-f="cover" size="14"></label>
<label>时长(秒)<input data-f="durationSec" size="6"></label>
<label>播放<input data-k="views" size="8"></label>
<label>5s留存%<input data-k="fiveSecRetention" size="6"></label>
<label>完播%<input data-k="completionRate" size="6"></label>
<label>点赞<input data-k="likes" size="6"></label>
<label>评论<input data-k="comments" size="6"></label>
<label>收藏<input data-k="favorites" size="6"></label>
<label>分享<input data-k="shares" size="6"></label>
<label>涨粉<input data-k="follows" size="6"></label>
<label>搜索占比%<input data-k="searchShare" size="6"></label>
<label>AB 类型<select data-f="abType"><option value="">无</option><option value="hook">hook</option><option value="cover">cover</option></select></label>
<label>变体<input data-f="variant" size="4" placeholder="A/B/C"></label>
<label>备注<input data-f="note" size="14"></label>
<button id="save">保存</button></div><div class="muted" id="msg" style="margin-top:6px"></div></div>
<h2>聚合（按模板 / 结构 / 时长 / hook / 封面）</h2><div class="grid" id="sums"></div>
<h2>周报</h2><div class="card" id="week"></div>
<h2>A/B 实验</h2><div class="grid" id="ab"></div>
<h2>指标明细</h2><div class="card" style="overflow:auto"><table id="rows"></table></div>
</main>
<script>
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const pct = (v) => ((Number(v) || 0) * 100).toFixed(1) + '%';
function sumTable(title, rows) {
  if (!rows || !rows.length) return '';
  return '<div class="card"><strong>' + esc(title) + '</strong><table><tr><th>分组</th><th>条数</th><th>综合分</th><th>5s留存</th><th>完播</th><th>收藏率</th><th>搜索占比</th><th>平均播放</th></tr>' +
    rows.map((r) => '<tr><td>' + esc(r.key) + '</td><td>' + r.count + '</td><td>' + r.compositeScore + '</td><td>' + pct(r.fiveSecRetention) + '</td><td>' + pct(r.completionRate) + '</td><td>' + pct(r.favoriteRate) + '</td><td>' + pct(r.searchShare) + '</td><td>' + Math.round(r.views) + '</td></tr>').join('') + '</table></div>';
}
function abTable(rep) {
  if (!rep) return '';
  return '<div class="card"><strong>A/B · ' + esc(rep.type) + '</strong> <span class="muted">' + esc(rep.recommendation || '') + '</span><table><tr><th>变体</th><th>条数</th><th>综合分</th><th>5s留存</th><th>完播</th><th>收藏率</th></tr>' +
    (rep.variants || []).map((v) => '<tr><td>' + esc(v.variant) + (rep.winner === v.variant ? ' 🏆' : '') + '</td><td>' + v.count + '</td><td>' + v.compositeScore + '</td><td>' + pct(v.fiveSecRetention) + '</td><td>' + pct(v.completionRate) + '</td><td>' + pct(v.favoriteRate) + '</td></tr>').join('') + '</table></div>';
}
async function load() {
  const r = await fetch('/api/metrics'); const d = await r.json();
  $('#sub').textContent = d.total + ' 条指标';
  const s = d.summaries || {};
  $('#sums').innerHTML = [sumTable('按模板', s.template), sumTable('按结构', s.structure), sumTable('按时长', s.duration), sumTable('按 hook', s.hook), sumTable('按封面', s.cover)].join('');
  const rep = d.report || {};
  $('#week').innerHTML = '<div class="muted">' + esc((rep.from || '').slice(0, 10)) + ' → ' + esc((rep.to || '').slice(0, 10)) + ' · ' + (rep.count || 0) + ' 条</div>' +
    (rep.top || []).map((t) => '<div class="row"><strong>' + esc(t.title || t.id) + '</strong><span class="pill">综合 ' + t.compositeScore + '</span><span class="muted">播放 ' + (t.metrics && t.metrics.views || 0) + '</span></div>').join('');
  $('#ab').innerHTML = abTable(d.ab && d.ab.hook) + abTable(d.ab && d.ab.cover);
  $('#rows').innerHTML = '<tr><th>标题/工程</th><th>窗口</th><th>模板</th><th>结构</th><th>变体</th><th>时长</th><th>播放</th><th>5s留存</th><th>完播</th><th>收藏率</th><th>搜索占比</th><th>涨粉率</th><th>综合分</th><th>录入时间</th></tr>' +
    (d.entries || []).slice().reverse().map((e) => { const m = e.metrics || {}; return '<tr><td>' + esc(e.title || e.project || e.slug) + '</td><td>' + esc(e.window) + '</td><td>' + esc(e.template || '-') + '</td><td>' + esc(e.structure || '-') + '</td><td>' + esc(e.variant ? (e.abType || 'hook') + '=' + e.variant : '-') + '</td><td>' + esc(e.durationSec ?? '-') + '</td><td>' + (m.views || 0) + '</td><td>' + pct(m.fiveSecRetention) + '</td><td>' + pct(m.completionRate) + '</td><td>' + pct(m.favoriteRate) + '</td><td>' + pct(m.searchShare) + '</td><td>' + pct(m.followRate) + '</td><td>' + (m.compositeScore ?? 0) + '</td><td>' + esc((e.recordedAt || '').slice(0, 16).replace('T', ' ')) + '</td></tr>'; }).join('');
}
$('#save').onclick = async () => {
  const body = {metrics: {}};
  document.querySelectorAll('#rec [data-f]').forEach((el) => { if (el.value.trim()) { const k = el.dataset.f; body[k] = k === 'durationSec' ? Number(el.value) : el.value.trim(); } });
  document.querySelectorAll('#rec [data-k]').forEach((el) => { if (el.value.trim()) body.metrics[el.dataset.k] = el.value.trim(); });
  if (!body.title && !body.project) { $('#msg').textContent = '请填标题或工程路径'; return; }
  const r = await fetch('/api/metrics', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
  const j = await r.json();
  $('#msg').textContent = j.ok ? '已保存 ' + j.entry.id + ' · 综合分 ' + j.entry.metrics.compositeScore : ('失败: ' + (j.error || r.status));
  if (j.ok) load();
};
load(); setInterval(load, 3000);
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
      if (req.method === 'GET' && (pathname === '/review' || pathname === '/review.html')) {
        res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
        res.end(REVIEW_PAGE);
        return;
      }
      if (req.method === 'GET' && pathname === '/api/metrics') {
        sendJson(res, 200, {ok: true, ...metricsOverview({})});
        return;
      }
      if (pathname === '/api/metrics') {
        if (req.method !== 'POST') return sendJson(res, 405, {ok: false, error: '仅支持 POST'});
        let body;
        try {
          const raw = await readBody(req, maxBody);
          body = raw.trim() ? JSON.parse(raw) : {};
        } catch (e) {
          return sendJson(res, e.status || 400, {ok: false, error: e instanceof SyntaxError ? '无效 JSON' : e.message});
        }
        try {
          const res1 = recordMetrics(body);
          sendJson(res, 200, {ok: true, ...res1});
        } catch (e) {
          sendJson(res, 400, {ok: false, error: String(e?.message || e)});
        }
        return;
      }
      if (req.method === 'GET' && pathname === '/api/metrics/ab') {
        const type = url.searchParams.get('type') || 'hook';
        try {
          sendJson(res, 200, {ok: true, ...abReport(type)});
        } catch (e) {
          sendJson(res, 400, {ok: false, error: String(e?.message || e)});
        }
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
