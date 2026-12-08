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
  assert.ok(source.includes("// @homepageURL  https://github.com/yu-echo/pokecatch-assistant-dist"), "主页图标指向分发仓");
  assert.ok(source.includes("// @grant        GM_xmlhttpRequest"), "跨域取头部需要 GM_xmlhttpRequest");
  // 只取前 1KB，别为了看一眼版本号把 1.2MB 拉下来
  assert.ok(source.includes('Range: "bytes=0-1024"'), "必须用 Range 只取头部");
  assert.ok(source.includes("UPDATE_GAP = 6 * 60 * 60_000"), "六小时最多查一次");
  assert.ok(source.includes("if (!force && cache && Number.isFinite(cache.at) && now - cache.at < UPDATE_GAP)"), "节流要真的挡住非强制调用");
  // 失败不能影响主流程
  const checker = source.slice(source.indexOf("async function checkRemoteVersion"), source.indexOf("function updateBadgeHtml"));
  assert.ok(checker.includes("catch"), "网络失败要吞掉，不能把推图中断");
  assert.equal(checker.includes("diagnostic("), false, "版本查不到不是故障，别触发安全暂停");
});
