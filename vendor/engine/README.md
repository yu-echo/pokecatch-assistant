# vendor/engine —— 沙盒引擎（vendored）

这两个文件**不是本仓库原创**，是从第三方项目原样搬过来的，构建期被内嵌进 `dist/pokecatch-assistant.user.js`
（`scripts/build.mjs` 读这两个文件 → 塞进 `/*__ENGINE_SOURCES__*/` 占位符），
运行时由「每日整体规划」页签放进一个 `sandbox="allow-scripts"` 的 iframe 里跑。

## 来源

| 项 | 值 |
| --- | --- |
| 项目 | PokeCatch传说精英 **v1.38.4**（2026-12-08） |
| 作者 | Chtholly |
| 原始路径 | `sandbox/engine-core.js`、`sandbox/engine.js` |
| 拿到的方式 | 用户本地副本 `C:\Users\Echo\Desktop\PokeCatch传说精英-v1.38.4\` |
| 上游 | 该项目自称从 **PokeCatch小助手 1.31.6** 拆出；引擎文件头写的是「PokeCatch小助手 —— 离线引擎核心 / 沙盒页」 |
| 本仓库 | `yu-echo/pokecatch-assistant`（fork 自 `stdAri/pokecatch-assistant`，MIT） |

## 为什么只带两个文件

原项目沙盒目录有五个文件，这里只带两个：

| 文件 | 带没带 | 原因 |
| --- | --- | --- |
| `engine-core.js` | ✅ | 跑游戏副本、抽数据、建引擎 —— 每日整体规划全靠它 |
| `engine.js` | ✅ | 沙盒页桥接：排队、让出事件循环、回报进度、响应取消 |
| `engine-battle.js` | ❌ | 对战模拟 / 搜最强队。助手是自动化脚本，不做对战预测 |
| `engine-world.js` | ❌ | 世界信息（哪里出什么、天气、收益） |
| `engine-tasks.js` | ❌ | 任务类查询（糖果工厂、等级、对战塔） |

`engine.js` 里对战 / 世界 / 任务都是可选的（`Battle ? Battle.createBattles(booted) : null`），
缺了只会让对应指令报「这个版本的引擎没有对战模块」，不影响 `underPlan`。

## 改过没有

**一个字没改**。`tests/engine-plan.test.mjs` 逐字符比对产物里内嵌的字符串和这两个文件。
以后游戏更新导致引擎跑不起来时，改的是 `vendor/engine/` 里的副本（并同步更新本 README 的来源说明）。

## 构建期的两条硬约束

1. **不许出现 `.click()`** —— 全文件只允许 `pacedAction` 里那一处程序化点击，vendored 代码也不例外，
   `scripts/build.mjs` 扫到就直接失败。
2. **必须能 `require`** —— `vendor/engine/package.json` 写了 `"type": "commonjs"`，
   否则仓库根的 `"type": "module"` 会让这两个 `.js` 被当成 ESM 加载，UMD 包装会退化成往 `globalThis` 挂东西、
   `module.exports` 是空的。

## 验证

`tests/engine-plan.test.mjs` 会在 Node 里 `require` 一次 `engine-core.js`，确认 `boot / extract / createEngine / hash`
都在；`engine.js` 不执行，只断言它认得 `underPlan` 指令、握手协议（`pcc-port` + `__PCC_TOKEN`）没变。
真机链路（下载 bundle → 沙盒启动 → 载入存档 → 跑一次规划）见 `docs/每日整体规划.md` 的「实测」一节。
