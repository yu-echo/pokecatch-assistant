// 发布：把「去注释的公开版」推到公开仓 yu-echo/pokecatch-assistant-dist。
// Tampermonkey 的 @updateURL 就指着那边的 raw —— 别人能一键装、能自动更新，
// 而源码仓库（yu-echo/pokecatch-assistant）保持私有。
//
// 用法：node scripts/build.mjs <app.js> <lang.js> && node scripts/make-public.mjs && node scripts/publish.mjs
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OWNER = "yu-echo";
const REPO = "pokecatch-assistant-dist";
const FILE_PATH = "pokecatch-assistant.user.js";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

const content = readFileSync(path.join(root, "dist/public/pokecatch-assistant.user.js"), "utf8");
const version = content.match(/^\/\/ @version\s+(\S+)$/m)?.[1];
if (!version) throw new Error("公开版里没有 @version");
// 公开版必须是去过注释的；带注释说明 make-public 没跑
if (/^\s*\/\/ *新侧栏|^\s*\/\/ *真机 /m.test(content)) {
  throw new Error("公开版里还有内部注释，先跑 node scripts/make-public.mjs");
}

// 取当前文件的 sha（首次发布时不存在）
let sha;
{
  const probe = await api(`/repos/${OWNER}/${REPO}/contents/${FILE_PATH}`);
  if (probe.ok) sha = (await probe.json()).sha;
  else if (probe.status !== 404) throw new Error(`读取远端文件失败：${probe.status}`);
}

const pushed = await api(`/repos/${OWNER}/${REPO}/contents/${FILE_PATH}`, {
  method: "PUT",
  body: JSON.stringify({
    message: `publish v${version}`,
    content: Buffer.from(content, "utf8").toString("base64"),
    ...(sha ? { sha } : {}),
  }),
});

if (!pushed.ok) throw new Error(`推送失败 ${pushed.status}: ${JSON.stringify(await pushed.json()).slice(0, 300)}`);

console.log(`已发布 v${version}（${Buffer.byteLength(content).toLocaleString()} 字节，已去注释）`);
console.log(`安装/更新地址 https://raw.githubusercontent.com/${OWNER}/${REPO}/main/${FILE_PATH}`);
console.log(`国内镜像      https://cdn.jsdelivr.net/gh/${OWNER}/${REPO}@main/${FILE_PATH}`);
