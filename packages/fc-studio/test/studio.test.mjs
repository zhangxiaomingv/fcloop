import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createStudioServer, listenStudio, validateRunFlags} from '../src/server.mjs';
import {materializeSpec, validateSpec} from '../../fc-spec/src/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.resolve(HERE, '..', '..', 'fc-spec', 'fixtures', 'spec.v2.vertical.json');

function makeProject(root, sub) {
  const dir = path.join(root, sub);
  fs.mkdirSync(path.join(dir, 'scripts'), {recursive: true});
  fs.writeFileSync(path.join(dir, 'scripts', 'spec.json'), JSON.stringify(JSON.parse(fs.readFileSync(FIX, 'utf8')), null, 2));
  fs.writeFileSync(path.join(dir, 'fc.config.json'), JSON.stringify({slug: 'fc-demo'}));
  return dir;
}

async function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-studio-'));
  const projectsRoot = path.join(base, 'projects');
  const kitRoot = path.join(base, 'kit');
  fs.mkdirSync(projectsRoot, {recursive: true});
  fs.mkdirSync(kitRoot, {recursive: true});
  makeProject(projectsRoot, 'fc-demo');
  makeProject(projectsRoot, path.join('fc', 'template'));
  const argsFile = path.join(base, 'args.json');
  const stub = path.join(base, 'stub-fc.mjs');
  fs.writeFileSync(
    stub,
    `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)));\nsetTimeout(() => process.exit(Number(process.env.STUB_EXIT || 0)), 60);\n`
  );
  const server = createStudioServer({projectsRoot, fcBin: stub, kitRoot});
  const {url} = await listenStudio(server, {port: 0, host: '127.0.0.1'});
  return {base, projectsRoot, kitRoot, argsFile, stub, server, url};
}

async function j(url, opts) {
  const r = await fetch(url, opts);
  return {status: r.status, body: await r.json().catch(() => null), text: r.headers.get('content-type')?.includes('json') ? '' : ''};
}
const post = (url, body) => j(url, {method: 'POST', headers: {'content-type': 'application/json'}, body: typeof body === 'string' ? body : JSON.stringify(body)});

async function waitJob(url, id, timeoutMs = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const {body} = await j(`${url}/api/jobs/${id}`);
    if (body?.job && body.job.status !== 'running') return body.job;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('job 超时未结束');
}

test('validateRunFlags 白名单与类型校验', () => {
  assert.deepEqual(validateRunFlags({}), {flags: {}});
  assert.deepEqual(validateRunFlags({force: true, resume: false, provider: 'qwen', from: 'build', to: 'qc', crf: 20, concurrency: 2, deliverDir: '/tmp/x'}), {
    flags: {force: true, provider: 'qwen', from: 'build', to: 'qc', crf: 20, concurrency: 2, deliverDir: '/tmp/x'},
  });
  assert.match(validateRunFlags({evil: 1}).error, /未知参数: evil/);
  assert.match(validateRunFlags({force: 'yes'}).error, /boolean/);
  assert.match(validateRunFlags({provider: 'openai'}).error, /provider/);
  assert.match(validateRunFlags({from: 'nope'}).error, /from 可选/);
  assert.match(validateRunFlags({from: 'qc', to: 'build'}).error, /早于/);
  assert.match(validateRunFlags({crf: 99}).error, /crf/);
  assert.match(validateRunFlags({concurrency: 0}).error, /concurrency/);
  assert.match(validateRunFlags({deliverDir: '  '}).error, /deliverDir/);
  assert.match(validateRunFlags([1]).error, /JSON 对象/);
});

test('HTTP：health / 页面 / 工程列表（含嵌套 id）/ 404', async () => {
  const ctx = await setup();
  try {
    const h = await j(`${ctx.url}/api/health`);
    assert.equal(h.status, 200);
    assert.equal(h.body.ok, true);
    assert.equal(h.body.projectsRoot, ctx.projectsRoot);
    assert.equal(h.body.fcBin, ctx.stub);
    const page = await fetch(`${ctx.url}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes('FC Studio'));
    const list = await j(`${ctx.url}/api/projects`);
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.projects.map((p) => p.id).sort(), ['fc-demo', 'fc/template']);
    const one = await j(`${ctx.url}/api/projects/fc/template`);
    assert.equal(one.status, 200);
    assert.equal(one.body.project.id, 'fc/template');
    assert.equal(one.body.project.orientation, 'vertical');
    const enc = await j(`${ctx.url}/api/projects/${encodeURIComponent('fc/template')}`);
    assert.equal(enc.status, 200);
    assert.equal(enc.body.project.id, 'fc/template');
    const miss = await j(`${ctx.url}/api/projects/nope`);
    assert.equal(miss.status, 404);
    assert.equal(miss.body.ok, false);
    const esc = await j(`${ctx.url}/api/projects/${encodeURIComponent('../etc')}`);
    assert.equal(esc.status, 404);
  } finally {
    ctx.server.close();
    fs.rmSync(ctx.base, {recursive: true, force: true});
  }
});

test('POST /run：参数错误 400 / 方法 405 / 启动任务并完成，写日志与参数', async () => {
  const ctx = await setup();
  try {
    assert.equal((await post(`${ctx.url}/api/projects/fc-demo/run`, '{bad')).status, 400);
    const bad = await post(`${ctx.url}/api/projects/fc-demo/run`, {bogus: true});
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /未知参数: bogus/);
    assert.equal((await j(`${ctx.url}/api/projects/fc-demo/run`)).status, 405);
    assert.equal((await post(`${ctx.url}/api/projects/nope/run`, {})).status, 404);
    const r = await post(`${ctx.url}/api/projects/fc-demo/run`, {from: 'build', to: 'qc', force: true, provider: 'edge', crf: 20});
    assert.equal(r.status, 202);
    assert.equal(r.body.ok, true);
    const job = r.body.job;
    assert.equal(job.status, 'running');
    assert.equal(job.projectId, 'fc-demo');
    assert.ok(job.log.startsWith(path.join(ctx.kitRoot, '.state', 'studio')));
    const done = await waitJob(ctx.url, job.id);
    assert.equal(done.status, 'done');
    assert.equal(done.exitCode, 0);
    assert.ok(done.endedAt >= done.startedAt);
    assert.ok(fs.existsSync(done.log), '日志文件应存在');
    const argv = JSON.parse(fs.readFileSync(ctx.argsFile, 'utf8'));
    assert.deepEqual(argv.slice(0, 2), ['run', path.join(ctx.projectsRoot, 'fc-demo')]);
    for (const a of ['--from=build', '--to=qc', '--force', '--provider=edge', '--crf=20']) assert.ok(argv.includes(a), `缺参数 ${a}: ${argv.join(' ')}`);
    const jobs = await j(`${ctx.url}/api/jobs`);
    assert.equal(jobs.body.jobs.length, 1);
    assert.equal((await j(`${ctx.url}/api/jobs/nope`)).status, 404);
  } finally {
    ctx.server.close();
    fs.rmSync(ctx.base, {recursive: true, force: true});
  }
});

test('任务失败标记 failed 并记录退出码', async () => {
  const ctx = await setup();
  const prev = process.env.STUB_EXIT;
  process.env.STUB_EXIT = '3';
  try {
    const r = await post(`${ctx.url}/api/projects/${encodeURIComponent('fc/template')}/run`, {});
    assert.equal(r.status, 202);
    const done = await waitJob(ctx.url, r.body.job.id);
    assert.equal(done.status, 'failed');
    assert.equal(done.exitCode, 3);
    assert.equal(done.projectId, 'fc/template');
  } finally {
    if (prev === undefined) delete process.env.STUB_EXIT;
    else process.env.STUB_EXIT = prev;
    ctx.server.close();
    fs.rmSync(ctx.base, {recursive: true, force: true});
  }
});
