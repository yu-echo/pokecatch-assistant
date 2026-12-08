// 把当前线上游戏包抓一份存进快照仓，方便以后做版本对比。
//
// 为什么单独一个**私有**仓：游戏前端包是第三方的压缩产物，公开仓里成堆转发别人的
// bundle 既占体积也容易被投诉下架；快照仓私有，主仓只留哈希与计数。
//
// 用法：
//   node scripts/snapshot-build.mjs            # 只抓本地，存 .cache/live/
//   node scripts/snapshot-build.mjs --push     # 抓完推到 yu-echo/pokecatch-builds
//
// 目录格式：builds/<appBuild>-<langBuild>/{boot.js, app.*.js, app.*.css, lang-*.js, META.json}
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HOST = "https://pokecatch-online.pages.dev";
const OWNER = "yu-echo";
const REPO = "pokecatch-builds";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const liveDir = path.join(root, ".cache/live");
const push = process.argv.includes("--push");

const sha = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

async function get(url) {
  const response = await fetch(url, { headers: { "cache-control": "no-cache" } });
  if (!response.ok) throw new Error(`下载失败 ${response.status}：${url}`);
  return Buffer.from(await response.arrayBuffer());
}

function token() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  const out = execSync("git credential fill", {
    input: "protocol=https\nhost=github.com\n\n",
    encoding: "utf8",
    cwd: root,
  });
  const line = out.split("\n").find((item) => item.startsWith("password="));
  if (!line) throw new Error("拿不到 GitHub 凭据；请设置 GH_TOKEN");
  return line.slice("password=".length);
}

const api = (suffix, init = {}) => fetch(`https://api.github.com${suffix}`, {
  ...init,
  headers: {
    Authorization: `Bearer ${token()}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "pokecatch-assistant",
    ...(init.headers || {}),
  },
});

// 从包里数几个关键计数，用来一眼看出「这份包和上一份差多少」。
// 包内的表都是压缩后的 JS 字面量（`a.POKEDEX=[{id:1,name:"..."}`），不是 JSON，
// 所以只挑「一条一个」的稳定标记数数，不猜结构。
function summarize(appSource) {
  const count = (needle) => appSource.split(needle).length - 1;
  return {
    species: count("captureRate:"), // 每只基础物种一条
    regionMentions: count('region:"'), // 章节 / 神兽区 / 地点都带 region
    hasMoves: count("a.MOVES=") > 0,
    hasHabitats: count("a.HABITATS=") > 0,
    hasEvolutions: count("a.EVOLUTIONS=") > 0,
  };
}

const boot = await get(`${HOST}/boot.js`);
const bootText = boot.toString("utf8");
const appBuild = bootText.match(/\/bundle\/app\.([^."']+)\.js/)?.[1];
const langBuild = bootText.match(/\/bundle\/lang-zh-Hans\.([^."']+)\.js/)?.[1];
const cssBuild = bootText.match(/\/bundle\/app\.([0-9a-f]+)\.css/)?.[1];
const shellBuild = bootText.match(/window\.BUILD="([0-9a-f]+)"/)?.[1];
if (!appBuild || !langBuild) throw new Error("boot.js 里没解析出 app / lang 版本");

const files = {
  "boot.js": boot,
  [`app.${appBuild}.js`]: await get(`${HOST}/bundle/app.${appBuild}.js`),
  [`lang-zh-Hans.${langBuild}.js`]: await get(`${HOST}/bundle/lang-zh-Hans.${langBuild}.js`),
};
if (cssBuild) files[`app.${cssBuild}.css`] = await get(`${HOST}/bundle/app.${cssBuild}.css`);

fs.mkdirSync(liveDir, { recursive: true });
for (const [name, buffer] of Object.entries(files)) fs.writeFileSync(path.join(liveDir, name), buffer);

const appSource = files[`app.${appBuild}.js`].toString("utf8");
const meta = {
  appBuild,
  langBuild,
  cssBuild: cssBuild || null,
  shellBuild: shellBuild || null,
  fetchedAt: new Date().toISOString(),
  host: HOST,
  files: Object.fromEntries(Object.entries(files).map(([name, buffer]) => [name, { bytes: buffer.length, sha256: sha(buffer) }])),
  summary: summarize(appSource),
  assistantVersion: JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version,
};

const folder = `builds/${appBuild}-${langBuild}`;
const metaPath = path.join(liveDir, "META.json");
fs.writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`);

console.log(`构建 ${appBuild} / ${langBuild}（css ${cssBuild || "-"}，壳 ${shellBuild || "-"}）`);
for (const [name, info] of Object.entries(meta.files)) {
  console.log(`  ${name.padEnd(34)} ${info.bytes.toLocaleString("en-US").padStart(10)} B  ${info.sha256.slice(0, 16)}`);
}
console.log(`  物种 ${meta.summary.species} · region 出现 ${meta.summary.regionMentions} · 表齐 ${[meta.summary.hasMoves, meta.summary.hasHabitats, meta.summary.hasEvolutions].join("/")}`);
console.log(`本地：.cache/live/ · 元数据：${path.relative(root, metaPath).replace(/\\/g, "/")}`);

if (!push) {
  console.log("\n（没有加 --push，未上传）");
  process.exit(0);
}

// 上传：逐个文件 PUT。已存在同内容就不动，避免无意义提交。
let written = 0;
for (const [name, buffer] of Object.entries({ ...files, "META.json": Buffer.from(fs.readFileSync(metaPath)) })) {
  const target = `${folder}/${name}`;
  const probe = await api(`/repos/${OWNER}/${REPO}/contents/${target}`);
  let existingSha = null;
  if (probe.ok) {
    const info = await probe.json();
    existingSha = info.sha;
    if (info.content) {
      const same = Buffer.from(info.content, "base64").equals(buffer);
      if (same) continue;
    }
  } else if (probe.status !== 404) {
    throw new Error(`读取 ${target} 失败：${probe.status}`);
  }
  const put = await api(`/repos/${OWNER}/${REPO}/contents/${target}`, {
    method: "PUT",
    body: JSON.stringify({
      message: `snapshot ${appBuild}/${langBuild}: ${name}`,
      content: buffer.toString("base64"),
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });
  if (!put.ok) throw new Error(`上传 ${target} 失败：${put.status} ${JSON.stringify(await put.json()).slice(0, 200)}`);
  written += 1;
}

// index.json：一行一个快照，方便直接 diff 两份 META
const indexPath = "index.json";
const idxProbe = await api(`/repos/${OWNER}/${REPO}/contents/${indexPath}`);
let index = { snapshots: [] };
let indexSha = null;
if (idxProbe.ok) {
  const info = await idxProbe.json();
  indexSha = info.sha;
  index = JSON.parse(Buffer.from(info.content, "base64").toString("utf8"));
} else if (idxProbe.status !== 404) {
  throw new Error(`读取 index.json 失败：${idxProbe.status}`);
}
index.snapshots = (index.snapshots || []).filter((item) => !(item.appBuild === appBuild && item.langBuild === langBuild));
index.snapshots.push({
  appBuild,
  langBuild,
  cssBuild: meta.cssBuild,
  shellBuild: meta.shellBuild,
  fetchedAt: meta.fetchedAt,
  assistantVersion: meta.assistantVersion,
  summary: meta.summary,
  sha256: meta.files[`app.${appBuild}.js`].sha256,
});
index.snapshots.sort((a, b) => String(a.fetchedAt).localeCompare(String(b.fetchedAt)));
const indexBuffer = Buffer.from(`${JSON.stringify(index, null, 2)}\n`);
const indexPut = await api(`/repos/${OWNER}/${REPO}/contents/${indexPath}`, {
  method: "PUT",
  body: JSON.stringify({
    message: `snapshot index: +${appBuild}/${langBuild}`,
    content: indexBuffer.toString("base64"),
    ...(indexSha ? { sha: indexSha } : {}),
  }),
});
if (!indexPut.ok) throw new Error(`更新 index.json 失败：${indexPut.status}`);

console.log(`\n已上传 ${written} 个文件到 ${OWNER}/${REPO}@${folder}，index.json 现在有 ${index.snapshots.length} 份快照`);
