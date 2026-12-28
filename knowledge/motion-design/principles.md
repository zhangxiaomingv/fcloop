# 动效设计原则（Motion Design）

知识库版本：v1（2026-12）。

## 1. 动效词汇（来自 registry.json，单一来源）

- 入场 `MOTION_IN`：`none / fade / fade-up / slide-up / slide-left / slide-right / zoom-in / pop / mask-reveal / typewriter / wipe`（以 `registry.json → motion.in` 为准）。
- 出场 `MOTION_OUT`：`none / fade / slide-up / slide-down / zoom-out`（以 `motion.out` 为准）。
- 默认 `motion.in = "fade-up"`。
- 写法：字符串（只写 in）或对象 `{in, out?, dur?, outDur?, delay?, stagger?}`；`dur / outDur / delay / stagger` 范围 0–5 秒。

## 2. 动效服务于信息层级

- 第一眼看到的元素先入场（主标题/核心数字），辅助信息延迟 0.1–0.3 秒（`delay`），列表项用 `stagger` 0.06–0.12 秒依次出现。
- 数字类内容用滚动/计数动效（`anim.counter`、`chart.*` 自带动效）。
- 同屏不要叠超过 2 种不同入场方向；相邻 beat 可交替方向制造节奏。
- 强调点用 `pop`/`zoom-in`，正文不滥用。

## 3. 时间约束

- 入场动效时长 0.3–0.8 秒；不要长于 1 秒，避免口播已推进画面还没出来。
- 出场动效 0.2–0.4 秒；最后 0.5 秒画面保持稳定，方便阅读。
- 元素出现时刻允许比配音提前 0.1 秒（3 帧），不允许滞后；TTS 误差 ±0.2 秒内。
- 转场帧数默认 8 帧（约 0.27 秒 @30fps）。

## 4. 生成组件的动效约束

- 生成组件接收 `{p, t, dur, box, beat, data}`：`t` 为当前帧、`dur` 为总帧数，全部动画必须由 `t`/`dur` 计算，禁止 `Math.random()`、`Date.now()`、`new Date()` 等非确定性来源。
- 使用 `remotion` 的 `interpolate` / `spring` / `useCurrentFrame` 等；如接收 `beat` 内的计时则基于 `t/dur`。
- 动画必须在第 0 帧与最后一帧都有确定输出，保证 still 探针与逐帧渲染稳定。
