#!/usr/bin/env node
// fc-studio CLI：启动瘦 HTTP 服务（默认 127.0.0.1:8790）
import {createStudioServer, listenStudio, DEFAULT_HOST, DEFAULT_PORT} from '../src/server.mjs';

const HELP = `用法: fc-studio [--port=8790] [--host=127.0.0.1] [--projects-root=~/] [--fc-bin=/path/to/fc.mjs]
  GET  /                        简易控制台页面
  GET  /api/health              服务/kit 信息
  GET  /api/projects            工程列表（fc-core listProjects）
  GET  /api/projects/:id        单个工程状态
  POST /api/projects/:id/run    启动 fc run（JSON flags 白名单）
  GET  /api/jobs                任务列表（内存）
  GET  /api/jobs/:id            单个任务`;

const flags = {};
for (const a of process.argv.slice(2)) {
  if (!a.startsWith('--')) continue;
  const eq = a.indexOf('=');
  if (eq >= 0) flags[a.slice(2, eq)] = a.slice(eq + 1);
  else flags[a.slice(2)] = true;
}
if (flags.help) {
  console.log(HELP);
  process.exit(0);
}
const port = flags.port !== undefined ? Number(flags.port) : DEFAULT_PORT;
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`✗ 无效 --port: ${flags.port}`);
  process.exit(1);
}
const host = flags.host || DEFAULT_HOST;
const opts = {host, port};
if (flags['projects-root']) opts.projectsRoot = flags['projects-root'];
if (flags['fc-bin']) opts.fcBin = flags['fc-bin'];
const server = createStudioServer(opts);
try {
  const {url} = await listenStudio(server, {host, port});
  console.log(`FC Studio: ${url}（projects: ${server.projectsRoot || opts.projectsRoot || '(default)'}）`);
} catch (e) {
  console.error(`✗ 监听失败: ${e.message}`);
  process.exit(1);
}
const shutdown = () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
