// fc-spec 零依赖小工具（不引用 fc-core，保证协议包可独立分发）
import fs from 'node:fs';

export function exists(p) {
  try {
    fs.statSync(p);
    return true;
  } catch {
    return false;
  }
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new Error(`读取 JSON 失败: ${file} (${e.message})`);
  }
}

export function log(...args) {
  console.log('•', ...args);
}

export function warn(...args) {
  console.warn('!', ...args);
}
