import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 0.22.33：多标签页互斥。
// 真机 2026-12-05 11:0x：内置浏览器里同时开着两个游戏页（0.22.32 在推图、旧 0.22.29 挂着），
// 两页共用同一份 localStorage 和同一份云存档 —— 进度、队伍、lastTick 互相覆盖，
// 用户看到的就是「两个脚本打架」。这里把 tabGuard 原文切出来跑一遍真逻辑。
const source = fs.readFileSync(new URL("../src/template.user.js", import.meta.url), "utf8");

function slice(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start > 0, `${startMarker} not found`);
  const end = source.indexOf(endMarker, start + 1);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return source.slice(start, end);
}

// 连心跳键和本页 id 一起切出来（TAB_ID 是 const，测试里把它换成固定值，才能造两页相撞）。
const body = slice("  const TAB_KEY = \"pca.active-tab\";", "  async function tick() {");

function harness(initial, tabId, runtimeInit) {
  const store = new Map(Object.entries(initial || {}));
  const logs = [];
  const notifies = [];
  const tabIdLine = `  const TAB_ID = ${JSON.stringify(tabId || "mzzzzzzzz")};`;
  const code = body.replace(/ {2}const TAB_ID = [^\n]+/, tabIdLine);
  assert.ok(code.includes(tabIdLine), "the TAB_ID line must be replaced for the test");
  const sandbox = {
    Date,
    JSON,
    Math,
    String,
    Number,
    Boolean,
    runtime: runtimeInit || {},
    settings: { multiTabGuard: true },
    VERSION: "0.22.33",
    log: (message, level) => logs.push({ message, level }),
    notifyUser: (title) => notifies.push(title),
    renderStatus: () => { },
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
    },
  };
  sandbox.globalThis = sandbox;
  const api = vm.runInNewContext(`${code}\n;({ tabGuard, TAB_KEY })`, sandbox);
  return { ...api, sandbox, store, logs, notifies };
}

test("a lone page just writes its heartbeat and keeps running", () => {
  const h = harness({ "pca.active-tab": null });
  h.tabGuard();
  const beat = JSON.parse(h.store.get(h.TAB_KEY));
  assert.equal(beat.version, "0.22.33");
  assert.equal(h.sandbox.runtime.tabYield, undefined, "a lone page must not yield");
  assert.equal(h.logs.length, 0);
});

test("the older page yields to a newer live page", () => {
  // 后打开的那页 id 更大 —— 让它跑，老的自己退，避免两边抢存档。
  const h = harness({ "pca.active-tab": JSON.stringify({ id: "nzzzzzzzz", at: Date.now() }) }, "mzzzzzzzz");
  h.tabGuard();
  assert.equal(h.sandbox.runtime.tabYield, "nzzzzzzzz");
  assert.ok(h.logs[0].message.includes("本页自动让路"), "the reason must be logged");
  assert.equal(h.notifies.length, 1, "the player must be told why it stopped");
  // ★ 让路页**不许**写心跳。原来这里断言「照写」，结果两边每几秒互相覆盖：
  // 持有页下一轮读到自己那份旧记录 → 判「对方不在了」→ 接管 → 让路页又读到它 → 再让路。
  // 真机 2026-12-07 14:29~14:32 的「让路 / 接管」来回刷就是这条。
  assert.equal(JSON.parse(h.store.get(h.TAB_KEY)).id, "nzzzzzzzz", "a yielded page must not overwrite the heartbeat");
});

test("the newer page ignores the older one", () => {
  const h = harness({ "pca.active-tab": JSON.stringify({ id: "mzzzzzzzz", at: Date.now() }) }, "nzzzzzzzz");
  h.tabGuard();
  assert.equal(h.sandbox.runtime.tabYield, undefined, "the newest page must take over");
});

test("a stale heartbeat from a closed tab does not block anyone", () => {
  const h = harness({ "pca.active-tab": JSON.stringify({ id: "nzzzzzzzz", at: Date.now() - 60_000 }) }, "mzzzzzzzz");
  h.tabGuard();
  assert.equal(h.sandbox.runtime.tabYield, undefined, "a 60s-old heartbeat means that tab is gone");
});

test("yielding is sticky while the other page lives, and releases when it dies", () => {
  const h = harness({ "pca.active-tab": JSON.stringify({ id: "nzzzzzzzz", at: Date.now() }) }, "mzzzzzzzz");
  h.sandbox.runtime.mode = "push";
  h.tabGuard();
  assert.equal(h.sandbox.runtime.paused, true, "a running page must pause itself when it yields");
  assert.equal(h.sandbox.runtime.tabYield, "nzzzzzzzz", "the same page must not re-log every tick");
  assert.equal(h.logs.length, 1);
  // 对方关掉之后心跳过期 → 重新接管。
  h.store.set(h.TAB_KEY, JSON.stringify({ id: "nzzzzzzzz", at: Date.now() - 30_000 }));
  h.tabGuard();
  assert.equal(h.sandbox.runtime.tabYield, null);
  assert.ok(h.logs.some((entry) => entry.message.includes("重新接管")));
});

test("tick guards before doing anything else, and startMode refuses while yielding", () => {
  const tick = slice("  async function tick() {", "    if (runtime.busy) {");
  assert.ok(tick.includes("tabGuard();"), "the main loop must check the tab conflict first");
  assert.ok(tick.indexOf("tabGuard();") < tick.indexOf("if (runtime.tabYield)"), "the check must happen right after the guard");
  const start = slice("  function startMode(mode) {", "    const compatibility = validateCompatibility();");
  assert.ok(start.includes("if (runtime.tabYield) {"), "a yielded page must refuse to start");
  assert.ok(!start.includes("runtime.mode = mode"), "refusing must happen before any state is touched");
});

// 真机 2026-12-07 14:29~14:32：用户「目前看就一个网页开着」，日志却每 6~10 秒刷一次
// 「本页自动让路」↔「本页重新接管」。根因是让路页也写心跳，把持有页的记录盖成自己：
// 持有页下一轮读到自己那份 → 判「对方不在了」→ 接管 → 让路页再读到它 → 再让路……
test("a yielded page cannot ping-pong with the holder", () => {
  const h = harness({ "pca.active-tab": JSON.stringify({ id: "nzzzzzzzz", at: Date.now() }) }, "mzzzzzzzz");
  for (let round = 0; round < 8; round += 1) h.tabGuard();
  assert.equal(JSON.parse(h.store.get(h.TAB_KEY)).id, "nzzzzzzzz", "the holder's heartbeat must survive");
  assert.equal(h.logs.filter((entry) => entry.message.includes("本页自动让路")).length, 1, "yielding is announced once");
  assert.equal(h.logs.filter((entry) => entry.message.includes("重新接管")).length, 0, "a yielding page must never claim the other is gone");
  assert.equal(h.sandbox.runtime.tabYield, "nzzzzzzzz");
});

// 真机 2026-12-07 16:31：用户「我确认就一个标签」「不要这个第二个脚本的节流功能」。
// 只有一个标签页时，多页互斥读到的任何东西都只会被误判成「另一个页面」，
// 代价是任务被反复暂停、日志每几分钟刷一次。所以默认关：只写心跳，不读、不让路、不暂停。
test("multi-tab guarding is off by default and then never yields", () => {
  const h = harness({ "pca.active-tab": JSON.stringify({ id: "nzzzzzzzz", at: Date.now() }) }, "mzzzzzzzz");
  h.sandbox.settings.multiTabGuard = false;
  h.sandbox.runtime.mode = "push";
  for (let round = 0; round < 5; round += 1) h.tabGuard();
  assert.equal(h.sandbox.runtime.tabYield, null, "a disabled guard must never yield");
  assert.equal(h.sandbox.runtime.paused, undefined, "and must never pause the task");
  assert.equal(h.logs.length, 0, "and must stay quiet");
  // 心跳照写：这是给「真要开两个页面时」的人留的诊断线索。
  assert.equal(JSON.parse(h.store.get(h.TAB_KEY)).id, "mzzzzzzzz");
});

test("the guard is opt-in through settings", () => {
  assert.ok(source.includes("multiTabGuard: false"), "the default must be off");
  assert.ok(source.includes("if (!settings.multiTabGuard)"), "the switch must gate the whole check");
});
