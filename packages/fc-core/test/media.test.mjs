import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildMediaIndex,
  resolveMediaLibrary,
  mediaLibraryPromptBlock,
  autoDetectMediaLibrary,
  libraryDeclFor,
  buildV4Spec,
} from '../src/api.mjs';
import {normalizeAnalysis, normalizeShot} from '../../fc-brain/src/index.mjs';

function tmpLib() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-media-'));
  fs.writeFileSync(path.join(dir, 'mixkit-14669-night-phone.mp4'), Buffer.alloc(64, 1));
  fs.writeFileSync(path.join(dir, 'coverr-voice-msg.mp4'), Buffer.alloc(64, 2));
  fs.writeFileSync(path.join(dir, 'poster.jpg'), Buffer.alloc(32, 3));
  return dir;
}

test('buildMediaIndex：扫描目录生成 id/标题/标签/类型，index.json 可重读', () => {
  const dir = tmpLib();
  const idx = buildMediaIndex(dir, {write: true});
  assert.equal(idx.entries.length, 3);
  const phone = idx.entries.find((e) => e.id === 'night-phone');
  assert.ok(phone, 'id 应去掉厂商前缀与纯数字 token');
  assert.equal(phone.kind, 'video');
  assert.equal(phone.title, 'night phone');
  assert.ok(phone.tags.includes('night'));
  assert.ok(phone.credit === 'Mixkit');
  assert.ok(fs.existsSync(path.join(dir, 'index.json')));
  const lib = resolveMediaLibrary(dir);
  assert.equal(lib.entries.length, 3);
  assert.equal(lib.entries.find((e) => e.id === 'poster').kind, 'image');
  assert.equal(autoDetectMediaLibrary([dir]), path.join(dir, 'index.json'));
});

test('buildMediaIndex：重建时保留人工改过的 id/title/tags/desc', () => {
  const dir = tmpLib();
  buildMediaIndex(dir, {write: true});
  const f = path.join(dir, 'index.json');
  const idx = JSON.parse(fs.readFileSync(f, 'utf8'));
  const e = idx.entries.find((x) => x.id === 'night-phone');
  e.id = 'phone-at-night';
  e.title = '深夜亮起的手机';
  e.tags = ['night', '深夜', '手机'];
  e.desc = '夜晚手机亮屏';
  fs.writeFileSync(f, JSON.stringify(idx));
  const again = buildMediaIndex(dir, {write: true});
  const hit = again.entries.find((x) => x.id === 'phone-at-night');
  assert.ok(hit);
  assert.equal(hit.title, '深夜亮起的手机');
  assert.deepEqual(hit.tags, ['night', '深夜', '手机']);
  assert.equal(hit.desc, '夜晚手机亮屏');
  assert.equal(again.entries.length, 3);
});

test('mediaLibraryPromptBlock：空库禁止素材镜头；有库列出 id 与路径', () => {
  const empty = mediaLibraryPromptBlock(null);
  assert.match(empty, /未提供本地素材库/);
  assert.match(empty, /禁止使用 media\.broll/);
  const dir = tmpLib();
  const block = mediaLibraryPromptBlock(resolveMediaLibrary(dir));
  assert.match(block, /id=night-phone/);
  assert.match(block, /night-phone\.mp4/);
  assert.match(block, /media\.broll/);
});

test('normalizeShot / libraryDeclFor', () => {
  assert.equal(normalizeShot(null), undefined);
  assert.deepEqual(normalizeShot({intent: 'hook', size: '近景', move: 'push-in', source: 'broll', overlay: '大字', extra: 1}), {
    intent: 'hook',
    size: '近景',
    move: 'push-in',
    source: 'broll',
    overlay: '大字',
  });
  const entry = {id: 'night-phone', kind: 'video', path: '/x/night-phone.mp4', credit: 'Mixkit'};
  assert.deepEqual(libraryDeclFor(entry, {visual: {component: 'media.broll'}}), {
    id: 'night-phone',
    kind: 'video',
    role: 'broll',
    path: '/x/night-phone.mp4',
    license: 'own',
    credit: 'Mixkit',
  });
  assert.equal(libraryDeclFor(entry, {visual: {component: 'media.split', props: {kind: 'image'}}}).kind, 'image');
});

test('buildV4Spec：导演用素材库 id 但漏写 assets 时自动补全声明并通过校验', () => {
  const T = 'AI 出片正在改变内容生产。用 AI 做视频，十分钟出片。第一步，把文章拆成口播稿。第二步，给口播配画面和字幕。';
  const ANALYSIS = normalizeAnalysis({
    title: 'AI 出片十分钟成片',
    summary: T,
    structure: 'sop',
    thesis: 'AI 出片改变内容生产',
    angle: '三步流程',
    audience: '内容创作者',
    goal: '涨粉收藏',
    searchKeyword: 'AI 出片',
    saveReason: '三步流程照着做',
    keyPoints: [{point: '过去做一条视频要三天'}],
    facts: [{claim: '用 AI 做视频，十分钟出片', source: '原文'}],
  }, {article: T, quality: 'seo'}).analysis;
  const gen = [{
    id: 'gen.time-pillars',
    name: 'time-pillars',
    description: '三根时间柱',
    propsSchema: {type: 'object', required: ['title', 'items'], additionalProperties: false, properties: {title: {type: 'string'}, items: {type: 'array'}, highlight: {type: 'string'}}},
    defaults: {title: '', items: []},
  }];
  const raw = {
    title: 'AI 出片十分钟成片',
    theme: 'blue',
    searchKeyword: 'AI 出片',
    saveReason: '三步流程照着做',
    creative_direction: {logline: '十分钟出片', tone: '克制'},
    narrative: {structure: 'sop', hook: '十分钟', thesis: '三步出片', acts: [{id: 'act-1', title: '流程', purpose: '讲清三步', sceneIds: ['hook', 'b1', 'b2']}]},
    visual_language: {theme: 'blue', palette: ['#000', '#fff'], typography: '大字', motifs: ['时间柱'], motion: '快切', rules: ['高对比']},
    motion: {style: 'fast', defaultIn: 'fade-up'},
    quality_control: {profile: 'seo', checks: ['口播逐字'], blocking: ['绝对化用语']},
    generated_components: gen,
    scenes: [
      {id: 'hook', intent: 'hook', text: 'AI 出片正在改变内容生产。', visual: {component: 'media.broll', props: {asset: 'night-phone', title: 'AI 出片', highlight: 'AI 出片'}, layout: {preset: 'bleed'}, motion: 'fade-up', shot: {intent: '钩子', size: '近景', move: 'push-in', source: 'broll', overlay: '大标题'}}, duration: 3, transition: 'none'},
      {id: 'b1', intent: 'data', text: '用 AI 做视频，十分钟出片。', visual: {component: 'gen.time-pillars', props: {title: 'AI 出片', items: ['过去三天', '现在十分钟'], highlight: 'AI 出片'}, layout: 'center', motion: 'fade-up', shot: {intent: '数据', size: '近景', move: '固定', source: 'gen', overlay: '时间柱'}}, duration: 4, transition: 'fade'},
      {id: 'b2', intent: 'steps', text: '第一步，把文章拆成口播稿。第二步，给口播配画面和字幕。', visual: {component: 'card.stat', props: {value: 10, unit: '分钟', label: '制作周期', note: '过去要三天'}, layout: 'center', motion: 'zoom-in', shot: {intent: '步骤', size: '中景', move: '固定', source: 'card', overlay: '数字'}}, duration: 4, transition: 'fade'},
    ],
  };
  const libEntries = [{id: 'night-phone', kind: 'video', path: '/lib/night-phone.mp4', credit: 'Mixkit', tags: [], title: 'night phone'}];
  const r = buildV4Spec(raw, ANALYSIS, {orientation: 'vertical', article: T, generated: gen, mediaLibrary: libEntries});
  assert.deepEqual(r.errs, []);
  assert.ok(r.spec);
  const hook = r.spec.scenes.find((s) => s.id === 'hook');
  const decl = (hook.assets || []).find((a) => a.id === 'night-phone');
  assert.ok(decl, '应自动补全素材库声明');
  assert.equal(decl.path, '/lib/night-phone.mp4');
  assert.equal(decl.kind, 'video');
  assert.equal(decl.role, 'broll');
  assert.ok(hook.visual.shot && hook.visual.shot.size === '近景', 'shot 应随 spec 带入');
});
