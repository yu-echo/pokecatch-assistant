import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

function block(startMarker, endMarker) {
  const start = template.indexOf(startMarker);
  assert.ok(start > 0, `${startMarker} not found`);
  const end = template.indexOf(endMarker, start + 1);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return template.slice(start, end);
}

const SOURCE = block("  const WATCHDOG_STALE_MS", "  function gameUpdateModal() {");

function loadWatchdog({ settings = {}, runtime = {}, page = {} } = {}) {
  const logs = [];
  const notifications = [];
  const reloads = [];
  const state = {
    protocol: page.protocol || "https:",
    title: page.title || "Poke'Catch",
    body: page.body || "冒险 队伍 图鉴",
    panel: page.panel || "",
  };
  const source = `
    const PANEL_ID = "pca-panel";
    const log = (message, level) => logs.push({ message, level: level || "info" });
    const notifyUser = (title, body) => notifications.push({ title, body });
    const saveSettings = () => {};
    const location = {
      get protocol() { return state.protocol; },
      reload: () => reloads.push(Date.now()),
    };
    const document = {
      get title() { return state.title; },
      get body() { return { innerText: state.body }; },
      getElementById: (id) => (id === PANEL_ID && state.panel ? { innerText: state.panel } : null),
    };
    const sessionStorage = { setItem: () => {} };
    ${SOURCE}
    return { watchdogTick, crashPage, watchdogReload, WATCHDOG_STALE_MS, WATCHDOG_WINDOW_MS, WATCHDOG_MAX_RELOADS };
  `;
  const factory = new Function("settings", "runtime", "state", "logs", "notifications", "reloads", source);
  const merged = { watchdog: true, watchdogReloads: [], ...settings };
  const api = factory(merged, runtime, state, logs, notifications, reloads);
  return { ...api, settings: merged, runtime, logs, notifications, reloads, state };
}

test("a healthy page is never reloaded", () => {
  const api = loadWatchdog({ runtime: { lastTickAt: Date.now() - 1_000 } });
  assert.equal(api.watchdogTick(), false);
  assert.equal(api.reloads.length, 0);
  assert.equal(api.logs.length, 0);
});

test("the first tick only seeds the clock, it cannot look stale", () => {
  const api = loadWatchdog({ runtime: {} });
  assert.equal(api.watchdogTick(), false, "lastTickAt was unknown, so the gap is zero");
  assert.equal(api.reloads.length, 0);
  assert.ok(Number(api.runtime.lastTickAt) > 0, "and the clock is now seeded");
});

test("a browser crash page is reloaded", () => {
  for (const body of ["喔唷，崩溃啦！", "Aw, Snap! Something went wrong", "This page has crashed", "ERR_CONNECTION_RESET"]) {
    const api = loadWatchdog({ page: { body }, runtime: { lastTickAt: Date.now() } });
    assert.equal(api.crashPage(), true, body);
    assert.equal(api.watchdogTick(), true);
    assert.equal(api.reloads.length, 1);
    assert.equal(api.settings.watchdogReloads.length, 1, "the attempt is remembered across the reload");
  }
});

test("a normal game page is not mistaken for a crash", () => {
  const api = loadWatchdog({ page: { title: "Poke'Catch", body: "冒险 队伍 图鉴 培育屋 地下通道" } });
  assert.equal(api.crashPage(), false);
  const errored = loadWatchdog({ page: { body: "无法连接服务器：蛋会等着你，请稍后再试。" } });
  assert.equal(errored.crashPage(), false, "a game toast is not a browser crash page");
});

// 2026-12-23 23:22 真机：面板展开时 body.innerText 最前面就是面板里的挂机守护说明，
// 说明里写着「页面变成「喔唷，崩溃啦」…」当例子 → 一加载就判崩，一分钟内重载 3 次后停手。
test("the assistant's own panel wording is never mistaken for a crash page", () => {
  const note = "挂机守护（崩溃页 / 失联超过一小时就重载）\n页面变成「喔唷，崩溃啦」或者脚本失联超过一小时（标签页被冻结 / 休眠 / 挂起）就自动重载一次。十分钟内最多三次，再不行就停手并通知你。";
  const api = loadWatchdog({
    page: { body: `Red Pokédex 42 0 ₽\n助手 v261222.2\n${note}\n冒险 队伍 图鉴`, panel: note },
    runtime: { lastTickAt: Date.now() - 1_000 },
  });
  assert.equal(api.crashPage(), false);
  assert.equal(api.watchdogTick(), false);
  assert.equal(api.reloads.length, 0);
  assert.equal(api.logs.length, 0);

  // 英文面板也一样：watchdogNote 里写着 "Aw, snap"。
  const english = loadWatchdog({
    page: { body: `PokeCatch\nHelper\nReloads once when the page turns into "Aw, snap" or when the script has been silent`, panel: `Reloads once when the page turns into "Aw, snap"` },
  });
  assert.equal(english.crashPage(), false);
});

test("a crash-looking word buried in a normal long page is ignored", () => {
  const long = loadWatchdog({ page: { body: `${"冒险 队伍 图鉴 ".repeat(120)}ERR_CONNECTION_RESET` } });
  assert.equal(long.crashPage(), false, "only short error/crash pages can be judged from body text");
  // 但真崩溃页整页就几行字，照认。
  const real = loadWatchdog({ page: { body: "喔唷，崩溃啦！\n显示此网页时出了点问题。\nERR_CONNECTION_RESET" } });
  assert.equal(real.crashPage(), true);
});

test("an hour of silence reloads, a minute of throttling does not", () => {
  const throttled = loadWatchdog({ runtime: { lastTickAt: Date.now() - 60_000 } });
  assert.equal(throttled.watchdogTick(), false, "background tabs are throttled to one tick a minute");
  assert.equal(throttled.reloads.length, 0);

  const frozen = loadWatchdog({ runtime: { lastTickAt: Date.now() - 61 * 60_000 } });
  assert.equal(frozen.watchdogTick(), true);
  assert.equal(frozen.reloads.length, 1);
  assert.match(frozen.logs[0].message, /失联 61 分钟/);
});

test("a paused or yielded tab is not treated as lost", () => {
  const stale = Date.now() - 5 * 60 * 60_000;
  for (const runtime of [{ paused: true, lastTickAt: stale }, { tabYield: "other-tab", lastTickAt: stale }]) {
    const api = loadWatchdog({ runtime });
    assert.equal(api.watchdogTick(), false);
    assert.equal(api.reloads.length, 0, "the user or the tab guard stopped it on purpose");
  }
});

test("three reloads in ten minutes, then it stops and says so", () => {
  const api = loadWatchdog({ runtime: { lastTickAt: Date.now() - 5 * 60 * 60_000 } });
  for (let i = 0; i < 3; i += 1) {
    api.runtime.lastTickAt = Date.now() - 5 * 60 * 60_000;
    assert.equal(api.watchdogTick(), true, `reload ${i + 1}`);
  }
  assert.equal(api.reloads.length, 3);

  api.runtime.lastTickAt = Date.now() - 5 * 60 * 60_000;
  assert.equal(api.watchdogTick(), false, "the fourth attempt is refused");
  assert.equal(api.reloads.length, 3, "and the page is left alone");
  assert.equal(api.notifications.length, 1);
  assert.match(api.notifications[0].title, /停手/);

  // 只说一次，别每拍刷日志。
  api.runtime.lastTickAt = Date.now() - 5 * 60 * 60_000;
  api.watchdogTick();
  assert.equal(api.notifications.length, 1);
});

test("attempts older than the window do not count", () => {
  const api = loadWatchdog({
    settings: { watchdogReloads: [Date.now() - 11 * 60_000, Date.now() - 12 * 60_000] },
    runtime: { lastTickAt: Date.now() - 5 * 60 * 60_000 },
  });
  assert.equal(api.watchdogTick(), true, "stale attempts are dropped, so the budget is fresh");
  assert.equal(api.settings.watchdogReloads.length, 1);
});

test("the switch turns the whole thing off", () => {
  const api = loadWatchdog({ settings: { watchdog: false }, page: { body: "喔唷，崩溃啦！" } });
  assert.equal(api.watchdogTick(), false);
  assert.equal(api.reloads.length, 0);
  assert.ok(api.runtime.lastTickAt > 0, "the clock is still kept so turning it on later works");
});

test("the watchdog runs before anything else in the tick", () => {
  const tick = template.slice(template.indexOf("  async function tick() {"), template.indexOf("  function startMode(mode) {"));
  const watchdogAt = tick.indexOf("if (watchdogTick()) return;");
  assert.ok(watchdogAt > 0, "the loop must ask the watchdog");
  assert.ok(watchdogAt < tick.indexOf("tabGuard()"), "before the tab guard and every other branch");
  assert.ok(watchdogAt < tick.indexOf("dangerModal()"), "a crash page makes every later branch pointless");
});

test("there is no heartbeat patrol and no new permissions", () => {
  const source = block("  const WATCHDOG_STALE_MS", "  function gameUpdateModal() {");
  for (const forbidden of ["setInterval(", "chrome.alarms", "chrome.runtime", "GM_xmlhttpRequest(", "sendMessage("]) {
    assert.equal(source.includes(forbidden), false, `the watchdog must not use ${forbidden}`);
  }
  assert.ok(template.includes('data-setting="watchdog"'), "the panel needs the switch");
  assert.ok(template.includes("watchdog: true"), "and it is on by default");
});
