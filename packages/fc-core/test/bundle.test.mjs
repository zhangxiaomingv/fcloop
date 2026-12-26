import test from 'node:test';
import assert from 'node:assert/strict';
import {srtTime, captionsToSrt, buildScriptMd, buildPublishMd, derivePublish, normalizePublish, checkPublish} from '../src/api.mjs';

test('srtTime / captionsToSrt：封面时长整体后移 + 空字幕跳过', () => {
  assert.equal(srtTime(0), '00:00:00,000');
  assert.equal(srtTime(3661.2345), '01:01:01,235');
  const srt = captionsToSrt(
    [
      {text: '第一句', start: 0, end: 1.2},
      {text: '  ', start: 1.2, end: 2},
      {text: '第二句', start: 1.2, end: 2.5},
    ],
    0.8,
  );
  assert.equal(
    srt,
    ['1', '00:00:00,800 --> 00:00:02,000', '第一句', '', '2', '00:00:02,000 --> 00:00:03,300', '第二句', ''].join('\n'),
  );
});

test('publish：derivePublish 兜底可过合规校验；normalizePublish 补 # 与首标题；违禁词被拦', () => {
  const brief = {title: '虚拟类商品怎么赚钱', searchKeyword: '虚拟类商品', saveReason: '零库存起步的副业思路', structure: 'opinion'};
  const p = normalizePublish({}, brief);
  assert.equal(p.titles[0], brief.title);
  assert.ok(p.description.includes('AI'));
  assert.ok(p.hashtags.every((h) => h.startsWith('#') && !/\s/.test(h)));
  assert.ok(p.hashtags.includes('#虚拟类商品'));
  assert.deepEqual(checkPublish(p), []);
  assert.deepEqual(checkPublish(derivePublish(brief)), []);

  const bad = normalizePublish({description: '加微信领取完整资料，保证稳赚不赔，全网第一', hashtags: ['无井号 话题']}, brief);
  const errs = checkPublish(bad).join('\n');
  assert.match(errs, /违规\/导流用语/);
  assert.match(errs, /# 开头/);
  assert.match(errs, /AI/);
});

test('buildScriptMd / buildPublishMd：包含分镜口播、依据、封面、话题与 AI 声明', () => {
  const spec = {
    meta: {
      title: '虚拟类商品怎么赚钱',
      search: {keyword: '虚拟类商品'},
      structure: 'opinion',
      voice: 'zh-CN-YunjianNeural',
      theme: 'dark',
      evidence: [{text: '无库存', source: '知乎'}],
      saveReason: '零库存起步',
      cover: {lines: [{text: '虚拟类商品'}, {text: '怎么赚钱'}], footerA: 'AI 全流程出片'},
      disclosure: {ai: true, marketing: true},
    },
    timing: {fps: 30, width: 1080, height: 1920},
    beats: [
      {id: 'hook', scene: 'HookText', text: '虚拟类商品为什么火？', props: {title: '虚拟类商品'}},
      {id: 'cta', scene: 'Cta', text: '这条视频由 AI 生成，想学 AI 出片关注我。', props: {title: '想学 AI 出片，关注我'}},
    ],
  };
  const data = {totalSec: 12, width: 1080, height: 1920, fps: 30, beats: [{id: 'hook', voStart: 0, end: 3}, {id: 'cta', voStart: 3, end: 12}], captions: []};
  const md = buildScriptMd(spec, data);
  assert.match(md, /虚拟类商品为什么火/);
  assert.match(md, /HookText/);
  assert.match(md, /知乎/);
  const pm = buildPublishMd(normalizePublish({}, {title: '虚拟类商品怎么赚钱', searchKeyword: '虚拟类商品', saveReason: '零库存起步'}), spec);
  assert.match(pm, /## 话题/);
  assert.match(pm, /内容由 AI 生成/);
  assert.match(pm, /含有营销信息/);
});
