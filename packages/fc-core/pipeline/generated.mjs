// 动态生成组件（gen.*）管线：静态扫描 + 编译/渲染探针 + 注册表重写 + 失败自动降级
// 不引入任何新依赖：编译用工程自带 esbuild，渲染探针用工程自带 remotion still（均为可注入的同构函数，便于测试）
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {exists, log, readJson, warn} from './common.mjs';
import {sha256, atomicWriteJson} from './state.mjs';
import {
  GEN_PREFIX,
  GENERATED_ID_RE,
  GENERATED_MANIFEST_REL,
  GENERATED_DIR_REL,
  GENERATED_REGISTRY_REL,
  readGeneratedManifest as readManifestRaw,
  isGeneratedActive,
  readGeneratedDefs,
  generatedMap,
} from '../../fc-spec/src/generated.mjs';

export {GEN_PREFIX, GENERATED_ID_RE, GENERATED_MANIFEST_REL, GENERATED_DIR_REL, GENERATED_REGISTRY_REL, readGeneratedDefs, generatedMap, isGeneratedActive};

const ALLOWED_IMPORTS = new Set(['react', 'remotion', 'fc-scenes']);

const BANNED_PATTERNS = [
  [/\bfetch\s*\(/, 'fetch'],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
  [/\bWebSocket\b/, 'WebSocket'],
  [/\beval\s*\(/, 'eval'],
  [/\bnew\s+Function\s*\(/, 'new Function'],
  [/\bFunction\s*\(/, 'Function'],
  [/\bdangerouslySetInnerHTML\b/, 'dangerouslySetInnerHTML'],
  [/\bprocess\.env\b/, 'process.env'],
  [/\brequire\s*\(/, 'require'],
  [/\bimport\s*\(/, '动态 import'],
  [/\bMath\.random\b/, 'Math.random'],
  [/\bDate\.now\b/, 'Date.now'],
  [/\bnew\s+Date\b/, 'new Date'],
];

export function readGeneratedManifest(root) {
  return readManifestRaw(root);
}

/** 从 src 中抽取第一个平衡的 JSON 对象字面量（字符串内括号不计） */
function extractObjectLiteral(src, startIdx) {
  const i = src.indexOf('{', startIdx);
  if (i < 0) return null;
  let depth = 0;
  let quote = null;
  let esc = false;
  for (let j = i; j < src.length; j++) {
    const ch = src[j];
    if (quote) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return {text: src.slice(i, j + 1), end: j + 1};
    }
  }
  return null;
}

/**
 * 把「JS 对象字面量」转成 JSON 文本（支持单引号字符串、未加引号的键、尾逗号）；
 * 只允许字面量，任何标识符（除 true/false/null）和模板字符串一律拒绝，不执行代码。
 */
export function jsLiteralToJson(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === '"') {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '"') { j++; break; }
        j++;
      }
      if (j > n || src[j - 1] !== '"') throw new Error('字符串未闭合');
      out += src.slice(i, j);
      i = j;
      continue;
    }
    if (ch === "'") {
      let j = i + 1;
      let s = '';
      let closed = false;
      while (j < n) {
        const c = src[j];
        if (c === '\\') {
          const nx = src[j + 1];
          if (nx === "'") { s += "'"; j += 2; continue; }
          if (nx === '"') { s += '"'; j += 2; continue; }
          if (nx === 'n') { s += '\\n'; j += 2; continue; }
          if (nx === 't') { s += '\\t'; j += 2; continue; }
          if (nx === 'r') { s += '\\r'; j += 2; continue; }
          if (nx === 'u') { s += src.slice(j, j + 6); j += 6; continue; }
          if (nx === '\\') { s += '\\\\'; j += 2; continue; }
          s += '\\' + nx; j += 2; continue;
        }
        if (c === "'") { j++; closed = true; break; }
        if (c === '"') { s += '\\"'; j++; continue; }
        if (c === '\n') throw new Error('字符串未闭合');
        s += c;
        j++;
      }
      if (!closed) throw new Error('字符串未闭合');
      out += '"' + s + '"';
      i = j;
      continue;
    }
    if (ch === '`') throw new Error('不支持模板字符串');
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[\w$]/.test(src[j])) j++;
      const word = src.slice(i, j);
      let k = j;
      while (k < n && /\s/.test(src[k])) k++;
      if (src[k] === ':') {
        out += JSON.stringify(word);
      } else if (word === 'true' || word === 'false' || word === 'null') {
        out += word;
      } else {
        throw new Error(`不支持的标识符 ${word}`);
      }
      i = j;
      continue;
    }
    if (ch === ',') {
      let k = i + 1;
      while (k < n && /\s/.test(src[k])) k++;
      if (src[k] === '}' || src[k] === ']') { i++; continue; }
      out += ',';
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  return JSON.parse(out);
}

function parseExportedJson(src, name) {
  const m = new RegExp(`export\\s+const\\s+${name}\\s*(?::[^=]+)?=\\s*`).exec(src);
  if (!m) return {present: false};
  const lit = extractObjectLiteral(src, m.index + m[0].length);
  if (!lit) return {present: true, error: `${name} 不是对象字面量`};
  let value;
  try {
    value = JSON.parse(lit.text);
  } catch {
    try {
      value = jsLiteralToJson(lit.text);
    } catch (e) {
      return {present: true, error: `${name} 不是合法 JSON：${e.message}`};
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {present: true, error: `${name} 必须是 JSON 对象`};
  return {present: true, value};
}

/**
 * 生成组件源码静态扫描：import 白名单 / 禁用 API / 默认导出 / propsSchema
 * @returns {{ok: boolean, errors: string[], propsSchema: object|null, defaults: object|null}}
 */
export function scanGeneratedSource(src) {
  const errors = [];
  if (typeof src !== 'string' || !src.trim()) {
    return {ok: false, errors: ['源码为空'], propsSchema: null, defaults: null};
  }
  // import 来源
  const mods = new Set();
  for (const m of src.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) mods.add(m[1]);
  for (const m of src.matchAll(/\bimport\s+['"]([^'"]+)['"]/g)) mods.add(m[1]);
  for (const mod of mods) {
    if (!ALLOWED_IMPORTS.has(mod)) errors.push(`不允许的导入 "${mod}"（白名单：react / remotion / fc-scenes）`);
  }
  for (const [re, name] of BANNED_PATTERNS) {
    if (re.test(src)) errors.push(`禁止使用的 API/写法：${name}`);
  }
  if (!/export\s+default\s+/.test(src)) errors.push('缺少 export default 组件');
  const ps = parseExportedJson(src, 'propsSchema');
  if (!ps.present) errors.push('缺少 propsSchema 导出');
  else if (ps.error) errors.push(ps.error);
  const df = parseExportedJson(src, 'defaults');
  if (df.present && df.error) errors.push(df.error);
  const propsSchema = ps.present && ps.value ? ps.value : null;
  const defaults = df.present && df.value ? df.value : null;
  if (propsSchema && propsSchema.type !== 'object') errors.push('propsSchema.type 必须为 object');
  if (propsSchema && propsSchema.type === 'object') {
    if (propsSchema.required !== undefined && !Array.isArray(propsSchema.required)) errors.push('propsSchema.required 必须是数组');
    if (propsSchema.properties !== undefined && (typeof propsSchema.properties !== 'object' || Array.isArray(propsSchema.properties))) errors.push('propsSchema.properties 必须是对象');
  }
  return {ok: errors.length === 0, errors, propsSchema, defaults};
}

function resolveGenFile(root, rel) {
  if (typeof rel !== 'string' || !rel.trim()) return null;
  const baseAbs = path.resolve(root, GENERATED_DIR_REL);
  const cand = path.isAbsolute(rel) ? rel : rel.includes('/') ? path.join(root, rel) : path.join(baseAbs, rel);
  const abs = path.resolve(cand);
  if (!abs.startsWith(baseAbs + path.sep)) return null;
  return abs;
}

function trimErr(s, n = 400) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
}

function sha256Str(s) {
  return sha256(String(s));
}

function esbuildCompile(root, absFile) {
  const bin = path.join(root, 'node_modules', '.bin', 'esbuild');
  if (!exists(bin)) return {ok: true, skipped: true};
  const r = spawnSync(bin, [absFile, '--format=esm', '--jsx=automatic', '--log-level=error'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 60_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (r.status === 0) return {ok: true};
  return {ok: false, error: trimErr(r.stderr || r.stdout || r.error?.message || `esbuild exit ${r.status}`)};
}

function remotionStill(root, compId, frame, outPng) {
  const bin = path.join(root, 'node_modules', '.bin', 'remotion');
  if (!exists(bin)) return {ok: true, skipped: true};
  fs.mkdirSync(path.dirname(outPng), {recursive: true});
  const relOut = path.relative(root, outPng);
  const r = spawnSync(bin, ['still', compId, relOut, `--frame=${frame}`, '--log=error'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 240_000,
    maxBuffer: 8 * 1024 * 1024,
    env: {...process.env, FC_GENERATED_PROBE: '1'},
  });
  if (r.status === 0 && exists(outPng)) return {ok: true};
  return {ok: false, error: trimErr(r.stderr || r.stdout || r.error?.message || `remotion still exit ${r.status}`)};
}

function degradeEntry(entry, reason, checks = {}) {
  entry.status = 'degraded';
  entry.degraded = true;
  entry.reason = reason;
  entry.degradedAt = new Date().toISOString();
  const prev = {...(entry.checks || {})};
  delete prev.probe;
  delete prev.frame;
  delete prev.still;
  entry.checks = {...prev, ...checks};
}

/** 依据清单重写 src/generated/registry.tsx：只登记 active 组件 */
export function renderRegistrySource(manifest, root = null) {
  const active = (manifest?.components || []).filter((c) => c && typeof c.id === 'string' && isGeneratedActive(c));
  const lines = [
    '// AUTO-GENERATED by fc-core generated.mjs —— 只登记 status=active 的 gen.* 组件，请勿手改',
    '// 降级的组件不在本表：画面回落内置 fallback（text.quote）并带 degraded 记录。',
  ];
  const entries = [];
  let n = 0;
  for (const c of active) {
    if (root) {
      const abs = resolveGenFile(root, c.file);
      if (!abs || !exists(abs)) continue;
      const rel = path.relative(path.resolve(root, GENERATED_DIR_REL), abs).replace(/\\/g, '/').replace(/\.(tsx|ts|jsx|js)$/, '');
      const ident = `G${n++}`;
      lines.push(`import ${ident} from './${rel}';`);
      entries.push([c.id, ident]);
    } else {
      const ident = `G${n++}`;
      entries.push([c.id, ident]);
    }
  }
  lines.push('');
  lines.push('export const GENERATED_COMPONENTS: Record<string, any> = {');
  for (const [id, ident] of entries) lines.push(`  '${id}': ${ident},`);
  lines.push('};');
  lines.push('export default GENERATED_COMPONENTS;');
  lines.push('');
  return lines.join('\n');
}

function writeIfChanged(file, content) {
  let prev = null;
  try {
    prev = fs.readFileSync(file, 'utf8');
  } catch {}
  if (prev === content) return false;
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
  return true;
}

function writeGeneratedRegistry(root, manifest) {
  const file = path.join(root, GENERATED_REGISTRY_REL);
  return writeIfChanged(file, renderRegistrySource(manifest, root));
}

function writeManifest(root, manifest) {
  const file = path.join(root, GENERATED_MANIFEST_REL);
  const content = JSON.stringify(manifest, null, 2) + '\n';
  return writeIfChanged(file, content);
}

/**
 * 同步生成组件清单：静态扫描 + 编译检查，失败置 degraded 并重写注册表
 * 工程没有 scripts/generated-components.json 时不做任何事（老工程零影响）
 */
export function syncGenerated(root, {runCompile = null} = {}) {
  const mfile = path.join(root, GENERATED_MANIFEST_REL);
  if (!exists(mfile)) {
    return {ok: true, skipped: true, active: [], degraded: [], components: [], manifest: null, registryWritten: false};
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(mfile, 'utf8'));
  } catch (e) {
    return {ok: false, skipped: true, errors: [`清单解析失败: ${e.message}`], active: [], degraded: [], components: [], manifest: null, registryWritten: false};
  }
  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.components)) {
    return {ok: false, skipped: true, errors: ['清单缺少 components 数组'], active: [], degraded: [], components: [], manifest: null, registryWritten: false};
  }
  const seen = new Set();
  for (const entry of manifest.components) {
    if (!entry || typeof entry !== 'object') continue;
    const prevChecks = {...(entry.checks || {})};
    if (typeof entry.id !== 'string' || !GENERATED_ID_RE.test(entry.id)) {
      degradeEntry(entry, `非法组件 id "${entry.id}"（须匹配 gen.xxx）`, {scan: 'fail', compile: 'skip'});
      continue;
    }
    if (seen.has(entry.id)) {
      degradeEntry(entry, `组件 id 重复 "${entry.id}"`, {scan: 'fail', compile: 'skip'});
      continue;
    }
    seen.add(entry.id);
    const abs = resolveGenFile(root, entry.file);
    if (!abs) {
      degradeEntry(entry, `组件文件必须在 ${GENERATED_DIR_REL.replace(/\\/g, '/')}/ 下（实际 ${entry.file}）`, {scan: 'fail', compile: 'skip'});
      continue;
    }
    if (!exists(abs)) {
      degradeEntry(entry, `组件文件不存在: ${entry.file}`, {scan: 'fail', compile: 'skip'});
      continue;
    }
    const src = fs.readFileSync(abs, 'utf8');
    const hash = sha256Str(src);
    const scan = scanGeneratedSource(src);
    if (!scan.ok) {
      degradeEntry(entry, `静态扫描失败: ${scan.errors.join('; ')}`, {scan: 'fail', compile: 'skip', errors: scan.errors, hash});
      continue;
    }
    const compRes = runCompile ? runCompile(abs, root) : esbuildCompile(root, abs);
    if (!compRes || !compRes.ok) {
      degradeEntry(entry, `编译失败: ${trimErr(compRes?.error || 'unknown')}`, {scan: 'pass', compile: 'fail', hash});
      continue;
    }
    // 扫描+编译通过：除非是同一份源码的探针失败记录，否则恢复 active（探针留待 probeGenerated）
    if (entry.status === 'degraded' && prevChecks.probe === 'fail' && prevChecks.hash === hash) {
      // 保留降级状态，等 probeGenerated 重新验证
      entry.checks = {...prevChecks, scan: 'pass', compile: 'pass'};
      continue;
    }
    entry.status = 'active';
    entry.degraded = false;
    delete entry.reason;
    delete entry.degradedAt;
    entry.propsSchema = scan.propsSchema;
    entry.defaults = scan.defaults || {};
    entry.checks = {scan: 'pass', compile: compRes.skipped ? 'skipped' : 'pass', probe: prevChecks.hash === hash ? prevChecks.probe || 'pending' : 'pending', hash};
  }
  manifest.version = manifest.version || 1;
  manifest.updatedAt = new Date().toISOString();
  const manifestDirty = writeManifest(root, manifest);
  let registryWritten = false;
  try {
    registryWritten = writeGeneratedRegistry(root, manifest);
  } catch (e) {
    warn(`生成组件注册表写入失败: ${e.message}`);
  }
  const active = manifest.components.filter((c) => c && isGeneratedActive(c)).map((c) => c.id);
  const degraded = manifest.components.filter((c) => c && !isGeneratedActive(c)).map((c) => ({id: c.id, reason: c.reason || ''}));
  if (degraded.length) {
    for (const d of degraded) log(`生成组件降级: ${d.id} —— ${d.reason}`);
  }
  return {ok: true, skipped: false, manifest, components: manifest.components, active, degraded, registryWritten, manifestWritten: manifestDirty};
}

function beatSnippet(b) {
  return [...String(b?.text || b?.visual?.props?.text || '').replace(/\s+/g, ' ')].slice(0, 40).join('').trim() || '…';
}

/** 把 data.generated.json 里的 beat 降级为内置 text.quote（确定性回落） */
export function degradeBeat(b, compId, reason) {
  const v = b.visual || {};
  const layout = v.layout || {preset: 'center'};
  const motion = v.motion || {in: 'fade-up'};
  return {
    ...b,
    scene: 'text.quote',
    props: {},
    visual: {
      ...v,
      component: 'text.quote',
      layout,
      motion,
      props: {text: beatSnippet(b), _degradedFrom: compId, _degradeReason: reason},
    },
    degraded: {from: compId, reason},
  };
}

/**
 * 渲染探针：对 data 中引用到的 active gen.* 组件执行 compile + remotion still 中点帧；
 * 失败 → 置 degraded、从注册表剔除、把 data 中引用它的 beat 改写为 text.quote、写 out/generated-report.json
 * runCompile / runStill 可注入（测试用）；无清单或未引用生成组件时安全跳过。
 */
export function probeGenerated(root, spec, {data = null, runCompile = null, runStill = null, force = false} = {}) {
  const mfile = path.join(root, GENERATED_MANIFEST_REL);
  if (!exists(mfile)) return {ok: true, skipped: true, data, degraded: []};
  const manifest = readGeneratedManifest(root);
  if (!manifest) return {ok: false, skipped: true, error: '生成组件清单损坏', data, degraded: []};
  const dataFile = path.join(root, 'src', 'data.generated.json');
  const d = data || readJson(dataFile, null);
  if (!d || !Array.isArray(d.beats)) return {ok: true, skipped: true, data: d, degraded: [], report: null};
  const fps = d.fps || 30;
  const used = new Map();
  for (const b of d.beats) {
    const c = b?.visual?.component || b?.scene;
    if (typeof c === 'string' && c.startsWith(GEN_PREFIX) && !used.has(c)) used.set(c, b);
  }
  if (!manifest.components.some((c) => c && isGeneratedActive(c) && used.has(c.id))) {
    // 没有引用任何 active 生成组件：仍把已降级清单同步进 data（如有），并写报告
    const degMap0 = new Map(manifest.components.filter((c) => c && c.id && !isGeneratedActive(c)).map((c) => [c.id, c]));
    let patched0 = false;
    d.beats = d.beats.map((b) => {
      const c = b?.visual?.component || b?.scene;
      if (typeof c === 'string' && c.startsWith(GEN_PREFIX) && degMap0.has(c)) {
        patched0 = true;
        return degradeBeat(b, c, degMap0.get(c).reason || '生成组件已降级');
      }
      return b;
    });
    if (patched0) atomicWriteJson(dataFile, d);
    const rep0 = buildReport(manifest);
    writeReport(root, rep0);
    return {ok: true, skipped: true, data: d, degraded: rep0.degraded, report: rep0, dataPatched: patched0};
  }
  let changed = false;
  for (const entry of manifest.components) {
    if (!entry || typeof entry.id !== 'string' || !isGeneratedActive(entry)) continue;
    const beat = used.get(entry.id);
    if (!beat) continue;
    const abs = resolveGenFile(root, entry.file);
    if (!abs || !exists(abs)) {
      degradeEntry(entry, `组件文件不存在: ${entry.file}`, {probe: 'fail'});
      changed = true;
      continue;
    }
    const src = fs.readFileSync(abs, 'utf8');
    const hash = sha256Str(src);
    const prevChecks = entry.checks || {};
    if (!force && prevChecks.hash === hash && (prevChecks.probe === 'pass' || prevChecks.probe === 'skipped')) continue;
    const scan = scanGeneratedSource(src);
    if (!scan.ok) {
      degradeEntry(entry, `静态扫描失败: ${scan.errors.join('; ')}`, {scan: 'fail', compile: 'skip', probe: 'fail', hash});
      changed = true;
      continue;
    }
    const compRes = runCompile ? runCompile(abs, root) : esbuildCompile(root, abs);
    if (!compRes || !compRes.ok) {
      degradeEntry(entry, `编译失败: ${trimErr(compRes?.error || 'unknown')}`, {scan: 'pass', compile: 'fail', probe: 'skip', hash});
      changed = true;
      continue;
    }
    const mid = ((Number(beat.start) || 0) + (Number(beat.end) || 0)) / 2;
    const frame = Math.max(0, Math.round(mid * fps));
    const outPng = path.join(root, 'out', 'generated', `${entry.id.replace(/[^A-Za-z0-9_]+/g, '_')}.png`);
    const stillRes = runStill ? runStill(root, {id: entry.id, comp: 'Main', frame, out: outPng}) : remotionStill(root, 'Main', frame, outPng);
    if (stillRes && stillRes.skipped) {
      const next = {scan: 'pass', compile: compRes.skipped ? 'skipped' : 'pass', probe: 'skipped', hash, frame};
      if (JSON.stringify(prevChecks) !== JSON.stringify(next)) {
        entry.status = 'active';
        entry.degraded = false;
        delete entry.reason;
        entry.checks = next;
        changed = true;
      }
      continue;
    }
    if (!stillRes || !stillRes.ok) {
      degradeEntry(entry, `still 探针失败: ${trimErr(stillRes?.error || 'unknown')}`, {scan: 'pass', compile: compRes.skipped ? 'skipped' : 'pass', probe: 'fail', hash, frame});
      changed = true;
      continue;
    }
    entry.status = 'active';
    entry.degraded = false;
    delete entry.reason;
    delete entry.degradedAt;
    entry.checks = {scan: 'pass', compile: compRes.skipped ? 'skipped' : 'pass', probe: 'pass', hash, frame, still: path.relative(root, outPng)};
    changed = true;
  }
  if (changed) {
    manifest.updatedAt = new Date().toISOString();
    writeManifest(root, manifest);
    try {
      writeGeneratedRegistry(root, manifest);
    } catch (e) {
      warn(`生成组件注册表写入失败: ${e.message}`);
    }
  }
  // data 中引用到的 gen.* 若已降级 → 改写为 text.quote 并标 degraded
  const degMap = new Map(manifest.components.filter((c) => c && c.id && !isGeneratedActive(c)).map((c) => [c.id, c]));
  let dataPatched = false;
  d.beats = d.beats.map((b) => {
    const c = b?.visual?.component || b?.scene;
    if (typeof c === 'string' && c.startsWith(GEN_PREFIX) && degMap.has(c)) {
      const e = degMap.get(c);
      const reason = e.reason || '生成组件已降级';
      if (b.scene === 'text.quote' && b.degraded?.from === c && b.degraded?.reason === reason) return b;
      dataPatched = true;
      return degradeBeat(b, c, reason);
    }
    return b;
  });
  if (dataPatched) atomicWriteJson(dataFile, d);
  const report = buildReport(manifest);
  writeReport(root, report);
  return {ok: true, skipped: false, data: d, degraded: report.degraded, report, dataPatched, changed};
}

function buildReport(manifest) {
  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    components: (manifest.components || []).filter((c) => c && c.id).map((c) => ({
      id: c.id,
      status: isGeneratedActive(c) ? 'active' : 'degraded',
      reason: c.reason || '',
      checks: c.checks || {},
      degradedAt: c.degradedAt || null,
    })),
    degraded: (manifest.components || []).filter((c) => c && c.id && !isGeneratedActive(c)).map((c) => ({id: c.id, reason: c.reason || ''})),
  };
}

function writeReport(root, report) {
  try {
    atomicWriteJson(path.join(root, 'out', 'generated-report.json'), report);
  } catch (e) {
    warn(`generated-report 写入失败: ${e.message}`);
  }
}
