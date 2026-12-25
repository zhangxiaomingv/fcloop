#!/usr/bin/env node
// FC Pipeline v2 统一入口（薄 CLI 层）：fc <cmd> <project> [--flags] [--json]
// 所有业务逻辑在 fc-core / fc-spec / fc-templates；本文件只做参数解析、打印与退出码。
import {parseArgs, log, warn, resolveProject} from '../../fc-core/pipeline/common.mjs';
import {
  STAGES,
  versionInfo,
  projectStatus,
  pinProjects,
  newProject,
  setupEnv,
  runStage,
  runProject,
  runBatch,
  acceptProject,
  selftestProject,
} from '../../fc-core/src/api.mjs';
import {SCENE_NAMES} from '../../fc-spec/src/index.mjs';
import {specValidate, specMigrate, specSchema} from '../../fc-spec/src/commands.mjs';
import {listTemplates, getTemplate} from '../../fc-templates/src/index.mjs';

const HELP = `fc / fcx — FC Pipeline v2（声明式 spec → 一条命令出成片）
（bash 内建命令 fc 会抢占同名命令，交互里请用 fcx 或 ~/fc-kit/bin/fc.mjs；脚本里用绝对路径）

用法: fcx <command> <project-dir> [flags]    全局加 --json 输出机器可读结果（日志走 stderr）

  生产主版本：fc-kit ${versionInfo().version} · spec v${versionInfo().specVersion}（版本/commit/依赖锁定见 fc version）

  fc new <dir> [--template <id>] [--name 标题] [--slug fc-demo] [--modules <node_modules>]
                             新建工程脚手架（fc-templates/skeleton，自动固定 kit 版本）
  fc pin <project> [project...]  把工程固定到当前 kit 版本/commit/specVersion（并补齐 specVersion）
  fc status [project]        查看 kit/pin/依赖/阶段状态（不改任何东西；无参数打印版本）
  fc version                 打印生产主版本 identity 与依赖锁定
  fc setup                   检查/链接共享 node_modules 与 fc-scenes 模块
  fc scenes                  列出可用场景名

  fc spec validate <p>       校验 scripts/spec.json（v2 schema + 场景/主题/转场语义）
  fc spec migrate  <p> [--write]  旧 v1 / vo_spec → spec v2（默认只报告，--write 原子写回）
  fc spec schema   [v1|v2|artifact]  打印 JSON Schema
  fc template list           列出 spec 数据模板
  fc template show <id>      打印模板详情（含 spec）

  fc assets  <p> [--force]   素材层：下载/缓存/裁图 + 许可清单（同一素材不重复下载）
  fc voice   <p> [--force] [--provider edge|qwen|doubao]
                             TTS + 自动响度归一化（文本/音色/语速变化才重做）
  fc build   <p>             时间轴/字幕/转场/SFX/BGM 包络 → src/data.generated.json
  fc preview <p> [--beat a,b]  渲染代表帧 + 拼图 → out/preview/sheet.jpg
  fc render  <p> [--concurrency=4] [--crf=20]  Remotion 渲染 raw 成片（原子落盘，可续跑）
  fc post    <p> [--noDeliver] [--deliverDir=<dir>]  封面 still + 0.8s 封面拼接 + 交付拷贝 + manifest（原子落盘）
  fc qc      <p> [--frames] [--strict] [--final path] [--allowSimilar]  自动质检（非 0 即门禁失败）
  fc accept  <p>             完整验收：连跑两次验证零重做/零覆盖 + 视觉/字幕/配音/封面/BGM/QC/交付 → out/accept-report.json
  fc selftest [base]         可重复构建自检：指定阶段续跑/中断恢复/批量失败隔离/资源控制/并发安全/版本守卫
  fc run     <p> [--force] [--from=<stage>] [--to=<stage>] [--resume] [--skip=a,b]
                             全流程：assets→voice→build→preview→render→post→qc
                             --from=post 从指定阶段续跑；--resume 跳过已完成/未变化阶段
  fc batch <list.json> [--jobs=2] [--resume] [--force] [--allowSimilar] [--out=result.json]
                             批量：list = ["/path/a", {"project":"/path/b","flags":{}}] 或 {projects:[...]}
                             每项目独立子进程 + 独立工程锁；失败隔离；--jobs 控制并发上限
                             批量前同质化预检 + 重复工程/重复交付文件预检
  合规：spec.meta.disclosure = {marketing: true, ai: false} → 成片/封面常驻「含营销信息」「AI 生成」
`;

function cmdSpec(sub, flags) {
  const sc = sub[0];
  if (sc === 'validate') {
    if (!sub[1]) throw new Error('用法: fc spec validate <project-dir>');
    const root = resolveProject(sub[1]);
    const res = specValidate(root);
    if (res.ok) {
      console.log(`✔ spec 校验通过（v${res.version}，${res.beats} beats，场景: ${res.scenes.join(', ')}）`);
      res.warnings.forEach((w) => warn(w));
    } else {
      res.errors.forEach((e) => console.error(`  ✗ ${e}`));
      if (res.migrate) console.error(`  提示: 运行 fc spec migrate ${root} --write`);
      process.exitCode = 1;
    }
    return res;
  }
  if (sc === 'migrate') {
    if (!sub[1]) throw new Error('用法: fc spec migrate <project-dir> [--write]');
    const root = resolveProject(sub[1]);
    const res = specMigrate(root, {write: !!flags.write});
    if (!res.ok) {
      res.errors.forEach((e) => console.error(`  ✗ ${e}`));
      process.exitCode = 1;
      return res;
    }
    const head =
      res.report.fromVersion === res.report.toVersion
        ? `spec 已是 v${res.report.toVersion}`
        : `spec 已迁移 v${res.report.fromVersion} → v${res.report.toVersion}`;
    log(`${head}${res.written ? `（已写入 ${res.file}）` : res.changed ? '（未写入；加 --write 落盘）' : ''}`);
    res.report.changes.forEach((c) => log(`  - ${c}`));
    return res;
  }
  if (sc === 'schema') {
    const res = specSchema(sub[1]);
    if (!res.ok) {
      res.errors.forEach((e) => console.error(`  ✗ ${e}`));
      process.exitCode = 1;
      return res;
    }
    if (res.schema) console.log(JSON.stringify(res.schema, null, 2));
    else console.log(res.schemas.join('\n'));
    return res;
  }
  throw new Error('用法: fc spec <validate|migrate|schema> ...');
}

function cmdTemplate(sub) {
  const sc = sub[0] || 'list';
  if (sc === 'list') {
    const templates = listTemplates();
    for (const t of templates) {
      console.log(`${t.id.padEnd(18)} ${String(t.orientation || '').padEnd(10)} ${String(t.theme || '').padEnd(7)} ${t.name} — ${t.description}`);
    }
    return {templates};
  }
  if (sc === 'show') {
    if (!sub[1]) throw new Error('用法: fc template show <id>');
    const tpl = getTemplate(sub[1]);
    console.log(JSON.stringify(tpl, null, 2));
    return tpl;
  }
  throw new Error('用法: fc template <list|show <id>>');
}

function printStatus(st) {
  console.log(`project: ${st.project}`);
  console.log(`kit:     ${st.kit.version} / ${st.kit.commit} / spec v${st.kit.specVersion}`);
  console.log(`pinned:  ${st.pinned ? `${st.pinned.version} / ${String(st.pinned.commit).slice(0, 10)} / spec v${st.pinned.specVersion}` : '（未 pin）'}`);
  console.log(`mismatch: ${st.mismatch.length ? st.mismatch.join(' | ') : '无'}`);
  console.log('stages:');
  for (const s of st.stages) {
    if (!s.status) console.log(`  ${s.stage.padEnd(7)} -`);
    else console.log(`  ${s.stage.padEnd(7)} ${s.status}  fp=${String(s.fingerprint || '').slice(0, 10)}${s.error ? '  ' + String(s.error).split('\n')[0] : ''}`);
  }
}

let jsonOut = null;

async function main() {
  const {_: args, flags} = parseArgs(process.argv.slice(2));
  if (flags.json) {
    jsonOut = process.stdout.write.bind(process.stdout);
    console.log = (...a) => process.stderr.write(a.map((x) => (typeof x === 'string' ? x : String(x))).join(' ') + '\n');
  }
  const done = (v) => {
    if (jsonOut) jsonOut(JSON.stringify(v ?? null) + '\n');
    return v;
  };
  const cmd = args[0];
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(HELP);
    return done({help: true});
  }
  if (cmd === 'version') {
    const info = versionInfo();
    console.log(JSON.stringify(info, null, 2));
    return done(info);
  }
  if (cmd === 'new') return done(await newProject(args.slice(1), flags));
  if (cmd === 'pin') return done(pinProjects(args.slice(1)));
  if (cmd === 'status') {
    if (args[1] !== undefined) {
      const st = projectStatus(args[1]);
      printStatus(st);
      return done(st);
    }
    const info = versionInfo();
    console.log(JSON.stringify(info, null, 2));
    return done(info);
  }
  if (cmd === 'setup') return done(setupEnv(flags));
  if (cmd === 'scenes') {
    console.log(SCENE_NAMES.join('\n'));
    return done({scenes: SCENE_NAMES});
  }
  if (cmd === 'spec') return done(cmdSpec(args.slice(1), flags));
  if (cmd === 'template') return done(cmdTemplate(args.slice(1), flags));
  if (cmd === 'batch') return done(await runBatch(args[1], flags));
  if (cmd === 'accept') {
    const rep = await acceptProject(args[1], flags);
    if (rep && rep.ok === false) process.exitCode = 1;
    return done(rep);
  }
  if (cmd === 'selftest') {
    const rep = await selftestProject(args[1], flags);
    if (!rep.ok) process.exitCode = 1;
    return done(rep);
  }
  if (cmd === 'run') return done(await runProject(args[1], flags));
  if (STAGES.includes(cmd)) {
    const res = await runStage(cmd, args[1], flags);
    if (cmd === 'qc' && res && res.ok === false) process.exitCode = 1;
    return done(res);
  }
  console.error(`未知命令: ${cmd}\n`);
  console.log(HELP);
  process.exitCode = 2;
  return done({ok: false, error: `未知命令: ${cmd}`});
}

main().catch((e) => {
  const msg = e?.message || String(e);
  console.error('✗ ' + msg);
  if (jsonOut) jsonOut(JSON.stringify({ok: false, error: msg}) + '\n');
  process.exitCode = 1;
});
