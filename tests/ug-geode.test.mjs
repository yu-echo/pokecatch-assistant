import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

function block(startMarker, endMarker) {
  const start = template.indexOf(startMarker);
  const end = template.indexOf(endMarker, start + 1);
  assert.ok(start > 0, `${startMarker} not found`);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return template.slice(start, end);
}

function classList(initial = []) {
  const set = new Set(initial);
  return {
    contains: (name) => set.has(name),
    add: (name) => set.add(name),
    remove: (name) => set.delete(name),
  };
}

// 真机 2026-12-09 20:13（截图 + 连浏览器读 DOM 核对）：
//   晶洞页签徽章 = 1 → `under.geodes` 合计 1（普通晶洞 ×1，其余 4 档 disabled）
//   页面上**没有**「全部打开」按钮 —— 游戏包里的条件是总数 > 1 才渲染。
//   助手面板却写着「晶洞存量 普通2｜少见3｜稀有3｜传说1」，因为把 `opened`（今日已敲）加进去了。
const ONE_COMMON = [1, 0, 0, 0, 0];
const MANY = [2, 3, 0, 0, 1];

function crackHarness({ geodes = ONE_COMMON, allButton = false, onGeo = true, disabledTiers = null } = {}) {
  const calls = { clicks: [], labels: [], logs: [], dismissed: 0, taps: 0 };
  const disabled = disabledTiers || geodes.map((count) => count <= 0);
  const tab = {
    classList: classList(onGeo ? ["on"] : []),
    click() { calls.clicks.push("tab:geo"); tab.classList.add("on"); },
  };
  const all = allButton ? { click() { calls.clicks.push("all"); } } : null;
  const buttons = geodes.map((count, tier) => ({
    tier,
    click() { calls.clicks.push(`geode:${tier}`); buttons[tier].used = true; },
    used: false,
    count,
  }));
  const document = {
    querySelector(selector) {
      if (selector === '[data-ug-tab="geo"]') return tab;
      if (selector === "[data-ug-all]:not([disabled])") return all;
      const tier = selector.match(/^\[data-ug-geode="(\d)"\]:not\(\[disabled\]\)$/)?.[1];
      if (tier != null) {
        const button = buttons[Number(tier)];
        return disabled[Number(tier)] ? null : button;
      }
      return null;
    },
  };
  const runningSave = { under: { geodes: [...geodes], opened: [2, 3, 3, 1, 0] } };
  const source = block("  // 敲晶洞。两种入口都在游戏那边：", "  async function undergroundAutoTick(save) {");
  const api = new Function(`
    const document = arguments[0];
    const calls = arguments[1];
    const save = arguments[2];
    const UG = { geodes: [{ shortZh: "普通", shortEn: "C" }, { shortZh: "少见", shortEn: "U" }, { shortZh: "稀有", shortEn: "R" }, { shortZh: "传说", shortEn: "L" }], geodeMega: { shortZh: "至尊", shortEn: "M" } };
    const language = () => "zh";
    const ugState = (save) => save?.under || null;
    const readSave = () => save;
    ${block("  const UG_GEODE_TIERS = 5;", "  function ugGeodesPending(state) {")}
    ${block("  function ugGeodesPending(state) {", "  function ugGeodeText(list) {")}
    ${block("  function ugGeodeText(list) {", "  function ugExtra(state) {")}
    const log = (message) => calls.logs.push(message);
    const sleep = async () => {};
    const pacedClick = async (element, label) => { calls.labels.push(label); element.click(); return true; };
    const dismissGameModal = async () => { calls.dismissed += 1; };
    const tapThroughFx = async () => { calls.taps += 1; return true; };
    ${source}
    return { ugCrackGeodes, ugGeodesPending, ugGeodeText };
  `)(document, calls, runningSave);
  return { ...api, calls, buttons, tab, all };
}

test("pending geodes are read from under.geodes, not from what was cracked today", () => {
  const harness = crackHarness();
  // 存档里 geodes=[1,0,0,0,0]、opened=[2,3,3,1,0]：徽章是 1，不是 9。
  assert.equal(harness.ugGeodesPending({ geodes: ONE_COMMON, opened: [2, 3, 3, 1, 0] }), 1);
  assert.equal(harness.ugGeodesPending({ geodes: MANY, opened: [] }), 6);
  assert.equal(harness.ugGeodesPending({}), 0, "没有 under 也不能炸");
  assert.equal(harness.ugGeodesPending(null), 0);
});

test("the panel separates what is waiting from what was cracked today", () => {
  const harness = crackHarness();
  assert.equal(harness.ugGeodeText([1, 0, 0, 0, 0]), "普通1 ｜ 少见0 ｜ 稀有0 ｜ 传说0", "至尊没存货就不占位置");
  assert.equal(harness.ugGeodeText([0, 0, 0, 0, 2]), "普通0 ｜ 少见0 ｜ 稀有0 ｜ 传说0 ｜ 至尊2");
  assert.ok(template.includes('t("ugGeodeOpened")'), "面板要把「今日已敲」单列一行");
  assert.ok(!template.includes('Number(state?.geodes?.[tier] || 0) + Number(state?.opened?.[tier] || 0)'),
    "两个数不能再加在一起 —— 那正是「存量 9、实际 1」的来源");
});

test("a single remaining geode is cracked one by one because the game hides 「全部打开」", async () => {
  const harness = crackHarness({ geodes: ONE_COMMON, allButton: false });
  const cracked = await harness.ugCrackGeodes();
  assert.equal(cracked, 1);
  assert.deepEqual(harness.calls.clicks, ["geode:0"], "只剩一颗时只能逐颗点");
  assert.equal(harness.calls.dismissed, 1, "敲完要把结算框收掉");
  assert.match(harness.calls.logs[0], /敲开 1 颗晶洞/);
});

test("several geodes still use the game's own 「全部打开」 button", async () => {
  const harness = crackHarness({ geodes: MANY, allButton: true });
  const cracked = await harness.ugCrackGeodes();
  assert.equal(cracked, 6);
  assert.deepEqual(harness.calls.clicks, ["all"], "有按钮就一下全敲，别一颗颗点");
  assert.match(harness.calls.logs[0], /全部打开，敲了 6 颗晶洞/);
});

test("empty geode slots are skipped", async () => {
  const harness = crackHarness({ geodes: [0, 0, 3, 0, 1], allButton: false });
  const cracked = await harness.ugCrackGeodes();
  assert.equal(cracked, 2);
  assert.deepEqual(harness.calls.clicks, ["geode:2", "geode:4"], "只有真有存货的档位才点");
});

test("the geo tab is selected first when the player left the page on another tab", async () => {
  const harness = crackHarness({ geodes: ONE_COMMON, onGeo: false });
  await harness.ugCrackGeodes();
  assert.deepEqual(harness.calls.clicks, ["tab:geo", "geode:0"], "先切页签再敲");
  assert.deepEqual(harness.calls.labels.slice(0, 1), ["晶洞页签"]);
});

test("an already-selected geo tab is not clicked again", async () => {
  const harness = crackHarness({ geodes: ONE_COMMON, onGeo: true });
  await harness.ugCrackGeodes();
  assert.ok(!harness.calls.clicks.includes("tab:geo"));
});

test("nothing to crack means no page fiddling at all", async () => {
  const harness = crackHarness({ geodes: [0, 0, 0, 0, 0] });
  assert.equal(await harness.ugCrackGeodes(), 0);
  assert.deepEqual(harness.calls.clicks, []);
  assert.deepEqual(harness.calls.logs, []);
});

// ── 什么时候值得为了晶洞去看一眼地下通道 ────────────────────────────────
function watchApi() {
  const source = block("  const UG_GEODE_RETRY_MS = 10 * 60 * 1000;", "  async function ugDispatchBay(bayIndex) {");
  return new Function(`
    const UG_GEODE_TIERS = 5;
    const ugGeodesPending = (state) => {
      const list = Array.isArray(state?.geodes) ? state.geodes : [];
      let total = 0;
      for (let tier = 0; tier < 5; tier += 1) total += Math.max(0, Number(list[tier]) || 0);
      return total;
    };
    ${source}
    return { ugGeodeWatch, ugGeodeSig };
  `)();
}

test("a geode on the wall is a reason to open the underground even with no runs left", () => {
  const api = watchApi();
  // 真机这一天的状态：今日剩余 0/8、槽位 0/1、晶洞 1 颗 → 旧逻辑 "wait"，一次都不去看。
  const state = { day: null, sent: 8, slots: [], geodes: ONE_COMMON, opened: [2, 3, 3, 1, 0] };
  assert.equal(api.ugGeodeWatch(state, { now: 1_000 }), true);
});

test("no geode and no switch both mean no visit", () => {
  const api = watchApi();
  assert.equal(api.ugGeodeWatch({ geodes: [0, 0, 0, 0, 0] }), false);
  assert.equal(api.ugGeodeWatch({ geodes: ONE_COMMON }, { autoOpen: false }), false, "关掉「顺带把晶洞全开」就别去");
});

test("the same untouched geode is not retried for ten minutes", () => {
  const api = watchApi();
  const state = { geodes: ONE_COMMON };
  const sig = api.ugGeodeSig(state);
  assert.equal(sig, "1,0,0,0,0");
  assert.equal(api.ugGeodeWatch(state, { now: 1_000, tried: { sig, at: 1_000 } }), false, "刚试过就别再来");
  assert.equal(api.ugGeodeWatch(state, { now: 1_000 + 9 * 60_000, tried: { sig, at: 1_000 } }), false);
  assert.equal(api.ugGeodeWatch(state, { now: 1_000 + 11 * 60_000, tried: { sig, at: 1_000 } }), true, "十分钟后再试一次");
  // 敲开以后签名变了（那一档归零），下一次判断直接是「没事可做」。
  assert.equal(api.ugGeodeSig({ geodes: [0, 0, 0, 0, 0] }), "");
});

// ── 接线：触发线要真的接在 tick 上 ──────────────────────────────────────
test("the underground tick asks about geodes before it decides to stay quiet", () => {
  const tick = block("  async function undergroundAutoTick(save) {", "  // 干完活把界面还给冒险页");
  const geodeAt = tick.indexOf("ugGeodeWatch(");
  const watchAt = tick.indexOf("ugWatchDecision(");
  assert.ok(geodeAt > 0, "tick 必须查晶洞");
  assert.ok(geodeAt < watchAt, "晶洞那条线要排在「等都跑完再来看」之前");
  assert.ok(tick.includes('{ look: true, reason: "geodes" }'), "有晶洞就去看");
  assert.ok(tick.includes("ugCrackGeodes()"), "看完要真的敲");
  assert.ok(tick.includes("runtime.ugGeodeTried"), "试过要记账，免得每 tick 切页面");
  assert.ok(!tick.includes('querySelector("[data-ug-all]'), "不能在 tick 里只认「全部打开」—— 只剩一颗时它根本不存在");
});
