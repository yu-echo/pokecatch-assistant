// 兼容性自检：把脚本依赖的页面锚点抠出来，逐条到当前游戏包里找。
// 只做静态核对（找得到 = 大概率还在），不做行为验证。
//
// 重要：**id 不一定在 JS 里**。这个游戏的块结构大量由 JS 动态生成，
// 相当多 id 只出现在 CSS 的 `#xxx` 选择器里（例如 #modal-root / #arena / #screen-adventure）。
// 所以要把 app.<hash>.js 与 app.<hash>.css 拼起来一起找，否则会报一堆假缺失。
//
// 用法：
//   node scripts/audit-compat.mjs                        # 用 package.json build 里指定的那份包
//   node scripts/audit-compat.mjs .cache/live/app.xxx.js # 指定别的包（旁边有 boot.js 会自动带 CSS）
//   node scripts/audit-compat.mjs .cache/app.3e8639af06.js .cache/app.a80453ecc0.css -
//                                                        # 按旧基线复跑：显式给配套 CSS；boot 传 - 表示不看
//   第 3 个参数是 boot.js（可省；传 - 表示不带）。默认总读同目录 boot.js，而 fetch-build 每次都会用最新
//   boot 覆盖它 —— 拿旧 app 包配新 boot 的 CSS 跑，id 核对会漏掉只存在于旧 CSS 里的锚点。
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// 注释里提到的选择器不算依赖
const template = read("src/template.user.js").replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

const buildCommand = JSON.parse(read("package.json")).scripts?.build || "";
const jsPath = process.argv[2] || buildCommand.match(/(\S*app\.[^.\s/]+\.js)/)?.[1] || ".cache/app.js";
if (!fs.existsSync(path.join(root, jsPath))) {
  console.error(`找不到游戏包：${jsPath}`);
  console.error("先抓：curl -o .cache/app.<hash>.js https://pokecatch-online.pages.dev/bundle/app.<hash>.js");
  process.exit(2);
}
const js = read(jsPath);

// 同目录的 boot.js 能给两样东西：CSS 的文件名、壳的 window.BUILD
const bootArg = process.argv[4];
const bootPath = bootArg === "-" ? "" : (bootArg || path.join(path.dirname(jsPath), "boot.js"));
const boot = bootPath && fs.existsSync(path.join(root, bootPath)) ? read(bootPath) : "";
const cssName = (boot.match(/bundle\/(app\.[0-9a-f]+\.css)/) || [])[1];
const cssArg = process.argv[3] && process.argv[3] !== "-" ? process.argv[3] : "";
const cssPath = cssArg || (cssName ? path.join(path.dirname(jsPath), cssName) : null);
const css = cssPath && fs.existsSync(path.join(root, cssPath)) ? read(cssPath) : "";
const haystack = js + "\n" + css;

const count = (needle) => haystack.split(needle).length - 1;
const hasId = (id) => count(`id="${id}"`) + count(`#${id}`) + count(`"${id}"`) > 0;

// ① 脚本直接查的 id（跳过自己的 pca-*）
const ids = [...new Set([...template.matchAll(/querySelector(?:All)?\(\s*"#([A-Za-z0-9_-]+)/g)].map((m) => m[1]))]
  .filter((id) => !id.startsWith("pca-"));

// ② 按 data-* 找的节点（筛掉助手面板自己的 data-act / data-setting 之类）
const ownAttrs = ["act", "setting", "status", "tab", "tabpanel", "grp", "region", "berry-stock",
  "select-setting", "number-setting", "roamer", "auto-hint", "guide-hint", "zone",
  // 助手自己的更新提示：横幅 / 徽章 / 折叠栏标记 / 检查更新里的状态与历史 / 超级石筛选按钮，
  // 以及面板自己用到的 data-mega-filter 等，游戏包里当然没有。
  "update-bar", "update-text", "update-native", "update-status", "update-history", "mega-filter",
  // 261225.3：面板自己的分组 / 子页签、图鉴筛选芯片、任务队列与捕获队列按钮（都是 pca-* 里画的），
  // 之前在 CI 的「页面锚点自检」里被当成了要跟游戏包核对的锚点 → 永远 8 条对不上。
  "group", "subgroup", "single", "source-pick", "family-pick", "family-form", "task-index", "hunt-id"];
const dataAttrs = [...new Set([...template.matchAll(/\[data-([a-z0-9-]+)/g)].map((m) => m[1]))]
  .filter((name) => !ownAttrs.includes(name));

// ③ 认的游戏类名（rc-card 是新版已弃用的旧兜底，故意不列）
const CLASS_NAMES = ["nav-grp", "nav-grp-in", "nav-grp-h", "rc-det", "rh-back", "slot", "pc-cell",
  "eff-up", "evt-pick", "dexcard-modal", "tip-host", "ug-veil-in", "rk-modal", "oc-modal", "modal-root"];

let bad = 0;
const row = (ok, label, detail) => {
  if (!ok) bad += 1;
  console.log(`${ok ? "✓" : "✗"} ${label.padEnd(28)} ${detail}`);
};

console.log(`JS   ${jsPath} · ${js.length.toLocaleString("en-US")} 字符`);
console.log(`CSS  ${css ? `${cssPath.replace(/\\/g, "/")} · ${css.length.toLocaleString("en-US")} 字符` : "（没找到，id 核对会偏严）"}`);
console.log(`sha256 ${crypto.createHash("sha256").update(haystack).digest("hex").slice(0, 16)}`);

console.log("\n── 页面 id ──");
for (const id of ids) row(hasId(id), `#${id}`, `x${count(`#${id}`) + count(`"${id}"`)}`);

console.log("\n── data-* 锚点 ──");
for (const name of dataAttrs) row(count(`data-${name}`) > 0, `[data-${name}]`, `x${count(`data-${name}`)}`);

console.log("\n── 类名 ──");
for (const name of CLASS_NAMES) row(count(name) > 0, `.${name}`, `x${count(name)}`);

console.log("\n── 运行时钩子 ──");
row(count("gachamon-save-v1") > 0, "存档键", `x${count("gachamon-save-v1")}`);
row(count("dataset.season") > 0, "季节（动态属性）", `dataset.season x${count("dataset.season")}`);
row(count("pc-nav-open") > 0, "侧栏折叠状态", `pc-nav-open x${count("pc-nav-open")}`);
const shellBuild = (boot.match(/window\.BUILD="([0-9a-f]+)"/) || [])[1];
if (shellBuild) row(true, "壳构建 window.BUILD", shellBuild);
else console.log(`${"·"} ${"壳构建 window.BUILD".padEnd(28)} （没带 boot.js，跳过）`);

console.log(`\n结论：${bad === 0 ? "全部命中，脚本与这份包对得上" : `${bad} 条对不上，需要逐个确认`}`);
process.exitCode = bad === 0 ? 0 : 1;
