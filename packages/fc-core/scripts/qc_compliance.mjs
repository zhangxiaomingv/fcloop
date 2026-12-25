#!/usr/bin/env node
// 出片审核 · 合规检查：抖音不得出现网址/域名/站外引导
// 规则见 官方要求.md。检出任何命中 → 退出码 1，禁止发布。
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// 工程根：命令行入口 scripts/qc_compliance.mjs 的上一级（项目里的薄包装 import 本文件）；也可用 FC_PROJECT_ROOT 覆盖
const ROOT = process.env.FC_PROJECT_ROOT || path.resolve(path.dirname(process.argv[1] || fileURLToPath(import.meta.url)), '..');

// [正则, 说明]
const RULES = [
  [/https?:\/\//i, '网址协议 http(s)://'],
  [/\bwww\./i, 'www. 域名'],
  [/\b[a-z0-9][a-z0-9-]*\.(com|cn|net|org|io|top|cc|xyz|me|app|dev|vip|club|ltd|site|online|shop|link|tv|co)\b/i, '域名'],
  [/fcloop/i, '站点域名关键词 fcloop'],
  [/(访问|打开|进入|点击|登录|登陆|输入).{0,8}(网站|网址|链接|网页|官网|主页|域名|地址)|(网站|网址|链接|官网|域名).{0,4}(在主页|在简介|在评论区|看置顶)/, '站外导流话术'],
  [/扫(码|一扫|描二维码)|二维码/, '二维码'],
  [/加(微信|V|v|微)|微信号|vx|wx号|QQ群|qq群|私信我发/, '站外联系方式'],
  [/(站外|外链|第三方平台|淘宝|拼多多|闲鱼|小红书|B站|哔哩哔哩|快手|视频号).{0,6}(购买|下单|搜索|关注|看|下单)/, '引导至其他平台'],
];

// 去掉注释后的可执行/可见文本
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');

const targets = [];
// 1) 口播稿
targets.push({file: 'scripts/vo_spec.json', kind: '口播稿'});
// 2) 生成的字幕/节拍
targets.push({file: 'src/data.generated.json', kind: '字幕时间轴'});
// 3) 画面文字（所有 tsx）
for (const f of fs.readdirSync(path.join(ROOT, 'src')).filter((f) => f.endsWith('.tsx'))) {
  targets.push({file: `src/${f}`, kind: '画面代码'});
}

const hits = [];
for (const t of targets) {
  const full = path.join(ROOT, t.file);
  if (!fs.existsSync(full)) {
    hits.push({file: t.file, line: 0, msg: '文件缺失', text: ''});
    continue;
  }
  let raw = fs.readFileSync(full, 'utf8');
  if (t.file.endsWith('.tsx')) raw = stripComments(raw);
  // 字幕时间轴只扫描 text 字段（chars 是逐字重复，会刷屏）
  const lines = t.file === 'src/data.generated.json' ? raw.split('\n').filter((l) => /"text":/.test(l)) : raw.split('\n');
  lines.forEach((line, i) => {
    for (const [re, msg] of RULES) {
      const m = line.match(re);
      if (m) hits.push({file: t.file, kind: t.kind, line: i + 1, msg, text: m[0]});
    }
  });
}

const files = ['public/shots/demo.mp4', 'public/shots/compare.jpg', 'public/works/cover.jpg', 'public/works/poster.jpg', 'public/works/contact-sheet.jpg'];
const manual = files.filter((f) => fs.existsSync(path.join(ROOT, f)));

console.log('== 合规检查（抖音：不出现网址/域名/站外导流）==');
if (hits.length) {
  for (const h of hits) console.log(`✗ ${h.file}:${h.line} [${h.kind}] ${h.msg} → "${h.text}"`);
  console.log(`\n不合规：${hits.length} 处命中，禁止出片/发布。`);
  process.exit(1);
}
console.log('✓ 口播稿 / 字幕 / 画面代码：0 命中');
console.log('\n还需人工抽帧确认（本机无 OCR，自动扫描覆盖不到素材像素）：');
console.log('  - 录屏素材：浏览器地址栏、页面角落、日志里的路径/链接是否打码');
console.log('    ' + manual.join('\n    '));
console.log('  - 截图素材：封面/对比图/联系表/水印 LOGO 是否含网址或二维码');
console.log('  - 成片抽帧（片头、demo 段、CTA 段、片尾封面）：npx remotion still Promo out/qc-xxx.jpg --frame=N');
console.log('  - 发布文案：标题、话题、简介、评论区置顶均不得出现网址/域名/"打开xxx.com"');
