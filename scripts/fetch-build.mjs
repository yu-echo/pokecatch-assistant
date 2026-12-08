// 把 package.json 里 build 命令点名的那两个游戏包抓到 .cache/。
// CI 里用它补上被 gitignore 掉的构建输入；本地换包后也可以直接跑它。
//
// 除了 app/lang 两个包，还会顺手抓 boot.js 和同名 CSS —— audit-compat 需要它们：
// 有一堆 id 只出现在 CSS 的 `#xxx` 里，少了 CSS 它会报十几条假缺失。
//
// 用法：node scripts/fetch-build.mjs [--force]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ORIGIN = "https://pokecatch-online.pages.dev";
const HOST = `${ORIGIN}/bundle`;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const force = process.argv.includes("--force");

const command = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts?.build || "";

// 分开抓，别用交替式的单条正则 —— 只有一条能命中时会静默丢掉另一个。
// 字符类里必须允许 `.`：包名是 `lang-zh-Hans.0087f1dd1b.js`，`[^.\s/]+` 会在第一个点就断掉，
// 后面接不上 `.js`，整个 match 返回 null。
const appFile = command.match(/(\S*app\.[^/\s]+\.js)/)?.[1];
const langFile = command.match(/(\S*lang-[^/\s]+\.js)/)?.[1];
if (!appFile || !langFile) throw new Error(`没能从 build 命令里解析出包名：${command}`);

// 两个包体积差一个数量级，用同一道下限会把语言包判成「不像完整的包」。
const MIN_BYTES = [
  [appFile, 1_000_000],
  [langFile, 200_000],
];

async function download(name, target, minBytes, note = "") {
  const url = `${HOST}/${name}`;
  let response;
  try {
    response = await fetch(url, { headers: { "cache-control": "no-cache" } });
  } catch (error) {
    throw new Error(`下载不了 ${url}\n  ${error.message}\n  这多半是网络问题，不是代码问题`);
  }
  if (!response.ok) throw new Error(`下载失败 ${response.status}：${url}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < minBytes) throw new Error(`${name} 只有 ${buffer.length} B，不像完整的包`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer);
  console.log(`↓ ${path.relative(root, target).replace(/\\/g, "/")}  ${buffer.length.toLocaleString("en-US")} B${note}`);
  return buffer;
}

for (const [rel, minBytes] of MIN_BYTES) {
  const target = path.join(root, rel);
  const name = path.basename(rel);
  if (!force && fs.existsSync(target) && fs.statSync(target).size >= minBytes) {
    console.log(`已有 ${rel}（${fs.statSync(target).size.toLocaleString("en-US")} B），跳过`);
    continue;
  }
  await download(name, target, minBytes);
}

// boot.js 决定 CSS 叫什么、壳的 window.BUILD 是多少。
// 它只有几十 KB，而且改版时哈希会变 —— 缓存里留一份旧的会让下面拼出已经不存在的 CSS 名，
// 所以每次都重新取，不跟 --force 走。
const cacheDir = path.dirname(path.join(root, appFile));
const bootPath = path.join(cacheDir, "boot.js");
{
  const response = await fetch(`${ORIGIN}/boot.js`, { headers: { "cache-control": "no-cache" } });
  if (!response.ok) throw new Error(`下载 boot.js 失败：${response.status}`);
  fs.writeFileSync(bootPath, Buffer.from(await response.arrayBuffer()));
}
const boot = fs.readFileSync(bootPath, "utf8");
const cssName = boot.match(/bundle\/(app\.[0-9a-z]+\.css)/)?.[1];
if (cssName) {
  const cssPath = path.join(cacheDir, cssName);
  if (force || !fs.existsSync(cssPath)) await download(cssName, cssPath, 100_000, "（供 audit-compat 用）");
} else {
  console.log("boot.js 里没找到 CSS 文件名，跳过 CSS（audit-compat 的 id 核对会偏严）");
}
