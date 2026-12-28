import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ATTEMPTS_DIR, ATTEMPTS_INDEX, makeAttempt, writeAttempts} from '../src/attempts.mjs';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'fc-attempts-'));
}

test('makeAttempt 字段稳定：prompt/response/parsed/model/usage/validationErrors/retry', () => {
  const a = makeAttempt({
    kind: 'director',
    attempt: 2,
    model: 'm1',
    prompt: 'P',
    response: 'R',
    parsed: {x: 1},
    validationErrors: ['e1'],
    usage: {input_tokens: 10, output_tokens: 5},
    stopReason: 'stop',
    ok: true,
  });
  assert.equal(a.version, 1);
  assert.equal(a.kind, 'director');
  assert.equal(a.attempt, 2);
  assert.equal(a.model, 'm1');
  assert.equal(a.prompt, 'P');
  assert.equal(a.response, 'R');
  assert.deepEqual(a.parsed, {x: 1});
  assert.deepEqual(a.validationErrors, ['e1']);
  assert.deepEqual(a.usage, {input_tokens: 10, output_tokens: 5});
  assert.equal(a.stopReason, 'stop');
  assert.equal(a.ok, true);
  assert.ok(a.at);
  const b = makeAttempt({kind: 'analyst', attempt: 1});
  assert.equal(b.parsed, null);
  assert.equal(b.error, null);
  assert.equal(b.ok, false);
  assert.deepEqual(b.validationErrors, []);
});

test('writeAttempts：每次 LLM 调用落文件，并追加索引含 usage/重试/模型', () => {
  const root = tmpDir();
  try {
    const log = [
      makeAttempt({kind: 'analyst', attempt: 1, model: 'm1', prompt: 'A-prompt', response: 'bad', validationErrors: ['x'], ok: false}),
      makeAttempt({kind: 'analyst', attempt: 2, model: 'm1', prompt: 'A-fix', response: '{}', parsed: {}, usage: {input_tokens: 7, output_tokens: 3}, ok: true}),
      makeAttempt({kind: 'director', attempt: 1, model: 'm2', prompt: 'D-prompt', response: '{}', parsed: {}, usage: {input_tokens: 11, output_tokens: 9}, ok: true}),
    ];
    const r = writeAttempts(root, {attemptsLog: log, meta: {title: 'T', slug: 's', engine: 'v3', model: 'm2'}});
    assert.equal(r.ok, true);
    assert.equal(r.runId, 1);
    assert.equal(r.files.length, 3);
    const names = fs.readdirSync(path.join(root, ATTEMPTS_DIR)).sort();
    assert.deepEqual(names, ['0001-analyst-a1.json', '0002-analyst-a2.json', '0003-director-a1.json']);
    const f1 = JSON.parse(fs.readFileSync(path.join(root, ATTEMPTS_DIR, names[0]), 'utf8'));
    assert.equal(f1.prompt, 'A-prompt');
    assert.equal(f1.seq, 1);
    assert.deepEqual(f1.validationErrors, ['x']);
    const idx = JSON.parse(fs.readFileSync(path.join(root, ATTEMPTS_INDEX), 'utf8'));
    assert.equal(idx.version, 1);
    assert.equal(idx.runs.length, 1);
    const run = idx.runs[0];
    assert.equal(run.runId, 1);
    assert.equal(run.title, 'T');
    assert.equal(run.engine, 'v3');
    assert.equal(run.totalCalls, 3);
    assert.deepEqual(run.retries, {analyst: 1, director: 0});
    assert.deepEqual(run.usage, {input_tokens: 18, output_tokens: 12});
    assert.equal(run.calls[0].file, path.join(ATTEMPTS_DIR, names[0]));
    assert.equal(run.calls[1].usage.output_tokens, 3);

    // 二次运行追加，不覆盖旧文件
    const r2 = writeAttempts(root, {attemptsLog: [makeAttempt({kind: 'director', attempt: 1, model: 'm2', prompt: 'D2', response: '{}', ok: true})], meta: {engine: 'v3'}});
    assert.equal(r2.runId, 2);
    assert.equal(fs.readdirSync(path.join(root, ATTEMPTS_DIR)).length, 4);
    const idx2 = JSON.parse(fs.readFileSync(path.join(root, ATTEMPTS_INDEX), 'utf8'));
    assert.equal(idx2.runs.length, 2);
    assert.equal(idx2.runs[1].runId, 2);

    // 空日志不落盘
    const r3 = writeAttempts(root, {attemptsLog: []});
    assert.equal(r3.ok, false);
    assert.equal(r3.runId, null);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});
