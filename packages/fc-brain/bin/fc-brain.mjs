#!/usr/bin/env node
// fc-brain CLI：brief.json（或 - 读 stdin）→ spec v2 JSON（stdout 或 --out=path）
import fs from 'node:fs';
import path from 'node:path';
import {briefToSpec, promptTemplate} from '../src/index.mjs';

function parse(argv) {
  const _ = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq >= 0) flags[a.slice(2, eq)] = a.slice(eq + 1);
      else if (a === '--prompt') flags.prompt = true;
      else if (a === '--help' || a === '-h') flags.help = true;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('-')) flags[a.slice(2)] = argv[++i];
      else flags[a.slice(2)] = true;
    } else _.push(a);
  }
  return {_, flags};
}

const HELP = `用法: fc-brain <brief.json | -> [--out=spec.json] [--orientation=vertical|horizontal]
      fc-brain --prompt        打印 brief 提示词模板`;

async function main() {
  const {_: args, flags} = parse(process.argv.slice(2));
  if (flags.help) {
    console.log(HELP);
    return;
  }
  if (flags.prompt) {
    process.stdout.write(promptTemplate() + '\n');
    return;
  }
  const src = args[0];
  if (!src) throw new Error(HELP);
  let text;
  if (src === '-') text = fs.readFileSync(0, 'utf8');
  else text = fs.readFileSync(path.resolve(src), 'utf8');
  let brief;
  try {
    brief = JSON.parse(text);
  } catch (e) {
    throw new Error(`brief 不是合法 JSON: ${e.message}`);
  }
  const spec = briefToSpec(brief, {orientation: flags.orientation});
  const json = JSON.stringify(spec, null, 2) + '\n';
  if (flags.out) {
    const out = path.resolve(flags.out);
    fs.mkdirSync(path.dirname(out), {recursive: true});
    fs.writeFileSync(out, json);
    process.stderr.write(`✔ 已生成 spec: ${out}（${spec.beats.length} beats，${spec.timing.width}x${spec.timing.height} / ${spec.meta.theme}）\n`);
  } else {
    process.stdout.write(json);
  }
}

main().catch((e) => {
  process.stderr.write('✗ ' + (e?.message || e) + '\n');
  process.exitCode = 1;
});
