# 生成组件检查清单（fc-remotion-engineer）

## 静态扫描（`generated.mjs` 自动执行）

- [ ] 文件位于 `<project>/src/generated/<name>.tsx`，`<name>` 为 kebab-case；组件 id = `gen.<name>`
- [ ] 只 import `react` / `remotion` / `fc-scenes`（或不 import）
- [ ] 无禁用符号：fetch / XMLHttpRequest / fs / child_process / eval / Function / dangerouslySetInnerHTML / WebSocket / 动态 import() / process.env / require
- [ ] 无 Math.random / Date.now / new Date
- [ ] 有 `export default`
- [ ] 有 `export const propsSchema = {...}`，可 JSON.parse；schema 为 object 且 `additionalProperties:false`
- [ ] 可选 `export const defaults = {...}`

## 编译与探针

- [ ] `node_modules/.bin/esbuild <abs>/src/generated/<name>.tsx --format=esm --jsx=automatic --log-level=error` 通过（无 esbuild/remotion 的工程优雅跳过）
- [ ] 工程 build 后 `remotion still Main --frame=<使用该组件的 beat 中间帧>` 通过
- [ ] 通过 → `scripts/generated-components.json` 中 `status:"active"`，出现在 `src/generated/registry.tsx`
- [ ] 失败 → `status:"degraded"` + `reason`，注册表不导出，引用该组件的 beat 自动改写为 `text.quote` 并带 `degraded:{from,reason}`；未登记/无清单的未知 `gen.*` 才回落 `V3Fallback`
- [ ] `out/generated-report.json` 记录每次扫描/探针结果

## 设计检查

- [ ] 复用 beat/data 里的主题色与品牌配置，不硬编码品牌资产
- [ ] 所有文字字号随 `box` 缩放，不溢出（中文字符宽度按字号估算）
- [ ] 第 0 帧与最后一帧有确定画面
- [ ] 不重复已有内置组件的能力
