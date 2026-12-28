// 动态生成组件注册表（默认空；fc build / syncGenerated 依据 scripts/generated-components.json 自动重写）
// 只登记 status=active 的 gen.* 组件；降级的组件不在此表，画面回落内置 fallback 并带 degraded 记录。
export const GENERATED_COMPONENTS: Record<string, any> = {};
export default GENERATED_COMPONENTS;
