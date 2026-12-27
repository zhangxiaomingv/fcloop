// HeyGen 接入测试：ai_video provider=heygen（本地假上游，不花真钱）+ tts.py provider=heygen
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn, spawnSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {heygenVideoConfig, heygenVideo, expandV3Assets} from '../pipeline/assets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TTS_PY = path.join(HERE, '..', 'scripts', 'tts.py');

function withEnv(vars, fn) {
  const saved = {};
  for (const k of Object.keys(vars)) saved[k] = process.env[k];
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const restore = () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  try {
    const r = fn();
    if (r && typeof r.then === 'function') return r.finally(restore);
    restore();
    return r;
  } catch (e) {
    restore();
    throw e;
  }
}

// 异步子进程：spawnSync 会卡住事件循环，同进程 mock server 就没法响应子进程请求
function runAsync(cmd, args, opts) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, opts);
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.on('close', (status) => resolve({status, stdout, stderr}));
  });
}

function startMock(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => handler(req, res, Buffer.concat(chunks).toString('utf8')));
    });
    srv.listen(0, '127.0.0.1', () => resolve({srv, base: `http://127.0.0.1:${srv.address().port}`}));
  });
}

test('heygenVideoConfig：decl > env > 默认；竖屏自动 9:16', () => {
  const cfg = heygenVideoConfig({}, 1080, 1920, {FC_HEYGEN_AVATAR_ID: 'look_env', FC_HEYGEN_ENGINE: 'avatar_iv'});
  assert.deepEqual(cfg, {avatarId: 'look_env', voiceId: 'd0eeb7e24a7a4eafb3eca93d815764bc', engine: 'avatar_iv', resolution: '720p', aspectRatio: '9:16'});
  const cfg2 = heygenVideoConfig({avatarId: 'look_decl', voiceId: 'v_decl', engine: 'avatar_iii', resolution: '1080p', aspectRatio: '16:9'}, 1080, 1920, {FC_HEYGEN_AVATAR_ID: 'look_env'});
  assert.equal(cfg2.avatarId, 'look_decl');
  assert.equal(cfg2.voiceId, 'v_decl');
  assert.equal(cfg2.resolution, '1080p');
  assert.equal(cfg2.aspectRatio, '16:9');
  assert.equal(heygenVideoConfig({}, 1920, 1080, {}).aspectRatio, '16:9');
  assert.equal(heygenVideoConfig({}, 720, 720, {}).aspectRatio, '1:1');
});

test('expandV3Assets：ai_video heygen 声明字段原样透传给执行器', () => {
  const spec = {
    specVersion: 3,
    beats: [
      {
        id: 'b1',
        text: '口播',
        visual: {component: 'media.video', props: {}},
        assets: [{id: 'hv1', kind: 'ai_video', role: 'broll', provider: 'heygen', prompt: '镜头脚本', duration: 4, avatarId: 'look_x', voiceId: 'v_y', engine: 'avatar_iv', resolution: '1080p'}],
      },
    ],
  };
  const imgs = {};
  const {videoDecls} = expandV3Assets(spec, imgs);
  const d = videoDecls.find(([k]) => k === 'v3_hv1')[1];
  assert.equal(d._exec, 'ai_video');
  assert.equal(d.provider, 'heygen');
  assert.equal(d.avatarId, 'look_x');
  assert.equal(d.voiceId, 'v_y');
  assert.equal(d.engine, 'avatar_iv');
  assert.equal(d.resolution, '1080p');
});

test('heygenVideo：建片→轮询→下载→静音裁切；不泄露 video_page_url', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-heygen-'));
  const rawMp4 = path.join(tmp, 'mock.mp4');
  const gen = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x284:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', rawMp4], {encoding: 'utf8'});
  assert.equal(gen.status, 0, gen.stderr);

  const seen = {post: null, headers: null, polls: 0};
  const {srv, base} = await startMock((req, res, body) => {
    if (req.method === 'POST' && req.url === '/heygen/v3/videos') {
      seen.post = JSON.parse(body || '{}');
      seen.headers = req.headers;
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({data: {id: 'vid_test_1'}}));
      return;
    }
    if (req.method === 'GET' && req.url === '/heygen/v3/videos/vid_test_1') {
      seen.polls++;
      res.writeHead(200, {'Content-Type': 'application/json'});
      if (seen.polls === 1) {
        res.end(JSON.stringify({data: {id: 'vid_test_1', status: 'processing'}}));
      } else {
        // 下载走 file://（curl 是同步子进程，同进程 mock server 会被死锁）；真实 HeyGen 返回 https URL
        res.end(JSON.stringify({data: {id: 'vid_test_1', status: 'completed', duration: 2, video_url: pathToFileURL(rawMp4).href, video_page_url: 'https://app.heygen.com/videos/SECRET'}}));
      }
      return;
    }
    res.writeHead(404);
    res.end('nf');
  });

  try {
    const outAbs = path.join(tmp, 'out.mp4');
    const logs = [];
    const cfg = heygenVideoConfig({avatarId: 'look_123'}, 1080, 1920, {});
    const r = await withEnv(
      {
        HEYGEN_API_KEY: 'test-key-value',
        HEYGEN_KEY_FILE: path.join(tmp, 'no-such-key'),
        RELAY_KEY: 'test-relay',
        HEYGEN_RELAY_KEY_FILE: path.join(tmp, 'no-such-relay'),
        HEYGEN_API_BASE: `${base}/heygen`,
        FC_HEYGEN_POLL_MS: '10',
      },
      () => heygenVideo('大家好，这是一条竖屏测试。', cfg, {duration: 1, idempotencyKey: 'fc-test-123'}, outAbs, logs)
    );
    // 请求体：v3 avatar 建片，竖屏必须显式 9:16
    assert.equal(seen.post.type, 'avatar');
    assert.equal(seen.post.avatar_id, 'look_123');
    assert.equal(seen.post.voice_id, 'd0eeb7e24a7a4eafb3eca93d815764bc');
    assert.equal(seen.post.script, '大家好，这是一条竖屏测试。');
    assert.equal(seen.post.aspect_ratio, '9:16');
    assert.equal(seen.post.resolution, '720p');
    assert.deepEqual(seen.post.engine, {type: 'avatar_iii'});
    assert.equal(seen.headers['x-api-key'], 'test-key-value');
    assert.equal(seen.headers['x-relay-key'], 'test-relay');
    assert.equal(seen.headers['idempotency-key'], 'fc-test-123');
    assert.ok(seen.polls >= 2);

    // 输出：被裁到 1s、无音轨；rawDur=2s，费用按 2s 估算
    assert.ok(r.runtime <= 1.15 && r.runtime >= 0.85, `runtime=${r.runtime}`);
    assert.ok(Math.abs(r.rawDur - 2) < 0.2, `rawDur=${r.rawDur}`);
    assert.equal(r.videoId, 'vid_test_1');
    assert.equal(r.cost, +(0.017 * r.rawDur).toFixed(4));
    assert.equal(JSON.stringify(r).includes('SECRET'), false);
    const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', outAbs], {encoding: 'utf8'});
    assert.equal(probe.stdout.trim(), '', '输出应静音（无音轨）');
    assert.ok(logs.some((l) => l.includes('vid_test_1')));
  } finally {
    srv.close();
  }
});

test('heygenVideo：缺 key / 缺 avatarId 给出明确报错', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-heygen-err-'));
  await withEnv({HEYGEN_API_KEY: '', HEYGEN_KEY_FILE: path.join(tmp, 'nokey')}, async () => {
    await assert.rejects(
      () => heygenVideo('x', {avatarId: 'a', voiceId: 'v', engine: 'avatar_iii', resolution: '720p', aspectRatio: '9:16'}, {duration: 4}, path.join(tmp, 'o.mp4'), []),
      /HEYGEN_API_KEY/
    );
  });
  await withEnv({HEYGEN_API_KEY: 'k', FC_HEYGEN_AVATAR_ID: ''}, async () => {
    await assert.rejects(
      () => heygenVideo('x', {avatarId: '', voiceId: 'v', engine: 'avatar_iii', resolution: '720p', aspectRatio: '9:16'}, {duration: 4}, path.join(tmp, 'o.mp4'), []),
      /avatarId/
    );
  });
});

test('tts.py provider=heygen：走 /v3/voices/speech，落 mp3 + 词级时间轴 + spoken.txt', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-heygen-tts-'));
  const seen = {};
  const {srv, base} = await startMock((req, res, body) => {
    if (req.method === 'POST' && req.url === '/v3/voices/speech') {
      seen.body = JSON.parse(body || '{}');
      seen.headers = req.headers;
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(
        JSON.stringify({
          data: {
            audio_url: `${base}/a.mp3`,
            duration: 0.9,
            word_timestamps: [
              {word: '<start>', start: 0, end: 0.05},
              {word: '你好', start: 0.1, end: 0.5},
              {word: '世界', start: 0.5, end: 0.9},
              {word: '<end>', start: 0.9, end: 0.95},
            ],
          },
        })
      );
      return;
    }
    if (req.method === 'GET' && req.url === '/a.mp3') {
      res.writeHead(200, {'Content-Type': 'audio/mpeg'});
      res.end(Buffer.from('FAKE_MP3_BYTES'));
      return;
    }
    res.writeHead(404);
    res.end('nf');
  });
  try {
    const specFile = path.join(tmp, 'spec.json');
    fs.writeFileSync(specFile, JSON.stringify([{text: '你好世界', voice: 'v_clone', rate: '+0%'}]));
    const outDir = path.join(tmp, 'out');
    const r = await runAsync('python3', [TTS_PY, specFile, outDir, 'heygen'], {
      env: {...process.env, HEYGEN_API_KEY: 'py-test-key', HEYGEN_TTS_URL: `${base}/v3/voices/speech`, HEYGEN_RELAY_KEY_FILE: path.join(tmp, 'norelay'), RELAY_KEY: ''},
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.equal(seen.headers['x-api-key'], 'py-test-key');
    assert.equal(seen.headers['x-relay-key'], undefined);
    assert.equal(seen.body.text, '你好世界');
    assert.equal(seen.body.voice_id, 'v_clone');
    assert.equal(seen.body.speed, 1);
    assert.equal(fs.readFileSync(path.join(outDir, 'vo1.mp3'), 'utf8'), 'FAKE_MP3_BYTES');
    const words = JSON.parse(fs.readFileSync(path.join(outDir, 'vo1.words.json'), 'utf8'));
    assert.deepEqual(words, [
      {text: '你好', start: 0.1, dur: 0.4},
      {text: '世界', start: 0.5, dur: 0.4},
    ]);
    assert.equal(fs.readFileSync(path.join(outDir, 'vo1.spoken.txt'), 'utf8'), '你好世界');
  } finally {
    srv.close();
  }
});
