import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 版本号是 YYMMDD.N，比的是数字不是字符串 —— 261208.10 必须大于 261208.9。
// 这里把两个纯函数从源码里抠出来直接跑，顺带锁住「只取 1KB」「六小时节流」这些行为。
const source = fs.readFileSync(new URL("../src/template.user.js", import.meta.url), "utf8");

function sliceFn(name, endMarker) {
  const start = source.indexOf(`  function ${name}(`);
  assert.ok(start > 0, `找不到 ${name}`);
  const end = source.indexOf(endMarker, start);
  assert.ok(end > start, `${name} 的收尾没找到`);
  return source.slice(start, end);
}

test("版本号按数字分段比较，不是按字符串", () => {
  const code = [
    sliceFn("versionParts", "  function versionNewer"),
    sliceFn("versionNewer", "  function fetchRemoteHead"),
  ].join("\n");
  const context = {};
  vm.runInNewContext(`${code}\nthis.versionNewer = versionNewer;`, context);
  const newer = context.versionNewer;

  assert.equal(newer("261208.10", "261208.9"), true, "10 版比 9 版新，字符串比较会在这里翻车");
  assert.equal(newer("261208.2", "261208.1"), true);
  assert.equal(newer("261208.1", "261208.1"), false, "同一版不算新");
  assert.equal(newer("261208.1", "261208.2"), false, "旧版不算新");
  assert.equal(newer("261209.0", "261208.99"), true, "换天就是大版本往前");
  assert.equal(newer("261208", "261208.0"), false, "缺位按 0 补，不算新");
  assert.equal(newer("261208.1.1", "261208.1"), true);
});

test("更新检查走自己的公开仓，且只取头部、有节流", () => {
  const updateUrl = source.match(/^\/\/ @updateURL\s+(\S+)$/m)?.[1];
  assert.ok(updateUrl, "没有 @updateURL");
  assert.ok(source.includes(`const UPDATE_URL = "${updateUrl}"`), "常量里的地址必须和 @updateURL 一致");
  assert.ok(source.includes("// @homepageURL  https://github.com/yu-echo/pokecatch-assistant"), "主页图标指向本仓库");
  assert.ok(source.includes("// @grant        GM_xmlhttpRequest"), "跨域取头部需要 GM_xmlhttpRequest");
  // 只取前 1KB，别为了看一眼版本号把 1.6MB 的脚本正文拉下来
  assert.ok(source.includes('Range: "bytes=0-1024"'), "必须用 Range 只取头部");
  assert.ok(source.includes("UPDATE_GAP = 6 * 60 * 60_000"), "普通打开六小时最多查一次");
  assert.ok(source.includes("UPDATE_LIVE_GAP = 30 * 60_000"), "页面常开时半小时查一次");
  assert.ok(source.includes("UPDATE_RETRY_GAP = 10 * 60_000"), "查失败十分钟后就重试");
  assert.ok(
    source.includes("if (!force && cache && Number.isFinite(cachedAt) && now - cachedAt < gap)"),
    "节流要真的挡住非强制调用",
  );
  assert.ok(source.includes("const gap = typeof cache?.error === \"string\" && cache.error ? UPDATE_RETRY_GAP : live ? UPDATE_LIVE_GAP : UPDATE_GAP;"),
    "节流间隔按 失败 / live / 普通 三个场景取");
  // 失败不能影响主流程
  const checker = source.slice(source.indexOf("async function checkRemoteVersion"), source.indexOf("function updateBadgeHtml"));
  assert.ok(checker.includes("catch"), "网络失败要吞掉，不能把推图中断");
  assert.equal(checker.includes("diagnostic("), false, "版本查不到不是故障，别触发安全暂停");
});

// 参考 PokeCatch-Helper：查更新先取小清单 version.json（版本号 + 更新说明 + 最近几版），
// 拿不到才退回读脚本头部的 @version；解析出来的文字只当纯文本。
test("dist/version.json 和 package.json 同版本，带着这一版更新说明与最近记录", () => {
  const packageJson = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const info = JSON.parse(fs.readFileSync(new URL("../dist/version.json", import.meta.url), "utf8"));
  const distSize = fs.statSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url)).size;
  assert.equal(info.version, packageJson.version, "version.json 必须和 package.json 同版本");
  assert.equal(info.size, distSize, "size 要等于实际产物字节数");
  assert.match(info.note, /\S/, "这一版要有更新说明");
  assert.ok(Array.isArray(info.history) && info.history.length >= 2, "至少带最近两版");
  assert.equal(info.history[0].version, packageJson.version, "第一条是最新版");
  for (const entry of info.history) {
    assert.match(entry.version, /^\d{6}\.\d+$/);
    assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("version.json 解析：版本号严格校验、说明只当纯文本、坏记录过滤掉", () => {
  const code = [
    sliceFn("parseUpdateInfo", "// 失败原因说人话"),
    sliceFn("updateProblemOf", "function updateProblemText"),
  ].join("\n");
  const context = {};
  vm.runInNewContext(`${code}\nthis.parseUpdateInfo = parseUpdateInfo; this.updateProblemOf = updateProblemOf;`, context);
  const { parseUpdateInfo, updateProblemOf } = context;

  const ok = parseUpdateInfo(JSON.stringify({
    version: "261217.1",
    note: "<b>修好了</b>" + "x".repeat(300),
    history: [
      { version: "261217.1", date: "2026-12-17", note: "新版" },
      { version: "bad", date: "x", note: "nope" },
      null,
      { version: "261216.5", date: "2026-12-16", note: "<script>alert(1)</script>" },
    ],
  }));
  assert.equal(ok.latest, "261217.1");
  assert.ok(ok.note.length <= 201, "说明长度封顶");
  assert.equal(ok.note.includes("<"), false, "尖括号被去掉，不当 HTML");
  assert.equal(ok.history.length, 2, "非法版本号被过滤");
  assert.equal(ok.history[1].note.includes("<"), false);

  assert.equal(parseUpdateInfo("not json"), null);
  assert.equal(parseUpdateInfo(JSON.stringify({ version: "261217" })), null, "YYMMDD.N 之外的版本号不认");
  assert.equal(parseUpdateInfo(JSON.stringify({ version: "261217.1;alert(1)" })), null);

  assert.equal(updateProblemOf(new Error("HTTP 404")), "closed");
  assert.equal(updateProblemOf(new Error("HTTP 429")), "busy");
  assert.equal(updateProblemOf(new Error("HTTP 503")), "busy");
  assert.equal(updateProblemOf(new Error("拿不到更新源")), "offline");
  assert.equal(updateProblemOf(new Error("更新源超时")), "offline");
  assert.equal(updateProblemOf(new Error("更新源里没找到版本号")), "other");
});

test("页面常开也会查更新：可见时定时查、切回标签页再查、每个版本只弹一次通知", () => {
  const init = source.slice(source.indexOf("function init() {"), source.indexOf("window.__pokeCatchAssistant = {"));
  assert.ok(init.includes("runtime.updateTimer = setInterval("), "要有常驻定时检查");
  assert.ok(init.includes("document.visibilityState === \"visible\""), "只在标签页可见时查");
  assert.ok(init.includes("checkRemoteVersion({ live: true })"), "定时检查和切回标签页都走 live 节流");
  assert.ok(init.includes("if (settings.autoCheckUpdate !== false)"), "自动检查可以关掉");
  assert.ok(source.includes("autoCheckUpdate: true"), "默认开启自动检查");
  assert.ok(source.includes('UPDATE_NOTIFIED_KEY = "pca.update-notified.v1"'), "通知按版本记住");
  assert.ok(source.includes("function announceUpdate("), "发现新版本走 announceUpdate");
  assert.ok(source.includes("notifyUser(`发现新版本 ${latest}`"), "发现新版弹一次桌面通知");
  assert.ok(source.includes("data-update-status") && source.includes("data-update-history"), "诊断页要有检查状态和最近版本");
  assert.ok(source.includes('data-setting="autoCheckUpdate"'), "诊断页要有自动检查开关");
  assert.ok(source.includes("function updateStatusHtml()") && source.includes("function updateHistoryHtml()"));
  assert.ok(source.includes("function updateBannerText()"), "横幅要带更新说明");
});

// 用户 2026-12-08：「这个更新没看到」—— 日志里明明发现了 261208.6，面板顶部却什么都没有。
// 根因是徽章只存在于 renderPanel 的那份模板里，而版本号是二十秒后才异步拿到的，
// 之后再没人补过 DOM。顺手把「刷新即查」和「可以不更新」也一起做到位。
test("更新提示在拿到版本号之后才补进 DOM，刷新即检查", () => {
  // ① 刷新即查：init 里必须是 force，而且不能拖到半分钟
  const init = source.slice(source.indexOf("function init() {"), source.indexOf("window.__pokeCatchAssistant = {"));
  const call = init.match(/setTimeout\(\(\) => \{ checkRemoteVersion\(\{ force: true \}\)[\s\S]*?\}\s*,\s*([\d_]+)\s*\);/);
  assert.ok(call, "init 必须强制查一次版本（绕开六小时节流）");
  assert.ok(Number(call[1].replace(/_/g, "")) < 5_000, `刷新后要尽快查，别拖 ${call[1]} 毫秒`);

  // ② 徽章有独立的槽位，能事后补 —— 不能只躺在 renderPanel 的模板里
  assert.ok(source.includes('<span class="pca-update-slot">${updateBadgeHtml()}</span>'), "头部要留一个可原地替换的槽");
  const sync = source.slice(source.indexOf("function syncUpdateUi()"), source.indexOf("function notifyUser("));
  assert.ok(sync.includes(".pca-update-slot") && sync.includes("dataset.sig"), "徽章要能被重写，且没变化时不碰 DOM");
  assert.ok(source.includes("syncUpdateUi();"), "拿到版本号之后必须刷一次 UI");
  const status = source.slice(source.indexOf("function renderStatus()"), source.indexOf("function renderLog()"));
  assert.ok(status.includes("syncUpdateUi();"), "每次刷状态也要补一次（版本号是异步来的）");

  // ③ 横幅 + 两个按钮 + 按版本号忽略
  assert.ok(source.includes("data-update-bar"), "要有顶部横幅，光靠 11px 的小标看不见");
  assert.ok(source.includes('data-act="update-now"') && source.includes('data-act="update-later"'));
  assert.ok(source.includes('UPDATE_DISMISS_KEY = "pca.update-dismissed.v1"'));
  const dismiss = source.slice(source.indexOf("function dismissUpdate()"), source.indexOf("function syncUpdateUi()"));
  assert.ok(dismiss.includes("runtime.updateDismissed = latest"), "忽略的是这一版，下一版还要提醒");
  assert.ok(dismiss.includes("localStorage.setItem"), "忽略要跨刷新记住");

  // ④ 能自动打开安装页，但默认关着 —— 不更新也能继续用
  assert.ok(source.includes("autoOpenUpdate: false"), "默认只提示，不主动弹安装页");
  assert.ok(source.includes("GM_openInTab"), "打开安装页要用 GM_openInTab（新标签里 Tampermonkey 才会接管）");
  const opener = source.slice(source.indexOf("function openUpdatePage("), source.indexOf("function dismissUpdate()"));
  assert.ok(opener.includes("window.open"), "没有 grant 时要有 window.open 兜底");
  assert.ok(opener.includes("不装就继续用"), "要说清楚不装也能用旧版");
});
