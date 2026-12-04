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
    toggle: (name, on) => (on ? set.add(name) : set.delete(name)),
  };
}

// 礼物界面：`.hatch-fx.gift` + N 个 `.gift-ball`（球带 data-id，点一下加 .on）
// + `.gift-go`（选了才 enabled）+ `.gift-tap`（确认后才 opacity 1，且游戏等 pointerdown）。
function giftHarness({ ids = [495, 498, 501], preset = null } = {}) {
  const calls = { ball: [], labels: [], go: 0, pointerdown: 0, logs: [], notes: [] };
  const state = { tapReady: false };
  const go = {
    disabled: true,
    classList: classList(),
    click() { calls.go += 1; go.disabled = true; state.tapReady = true; },
  };
  const tap = { classList: classList(["hx-tap", "gift-tap"]) };
  const balls = ids.map((id) => {
    const ball = {
      dataset: { id: String(id) },
      classList: classList(["gift-ball", "ready", ...(preset === id ? ["on"] : [])]),
      click() {
        calls.ball.push(id);
        balls.forEach((item) => item.classList.remove("on"));
        ball.classList.add("on");
        go.disabled = false;
      },
    };
    if (preset === id) go.disabled = false;
    return ball;
  });
  const layer = {
    isConnected: true,
    classList: classList(["hatch-fx", "gift"]),
    querySelectorAll: (selector) => (selector === ".gift-ball" ? balls : []),
    querySelector: (selector) => (selector === ".gift-go" ? go : selector === ".gift-tap" ? tap : null),
    dispatchEvent() { calls.pointerdown += 1; return true; },
  };

  const runtime = { giftChoice: null, paused: false, busy: false };
  const settings = { autoTapFx: true };
  const source = block("  const GIFT_PICK_WAIT = 60_000;", "  // 结算 / 图鉴卡这类弹窗");
  const api = new Function(`
    const document = arguments[0];
    const runtime = arguments[1];
    const settings = arguments[2];
    const calls = arguments[3];
    const state = arguments[4];
    const fxVisible = () => true;
    const species = (id) => ({ n: "mon" + id });
    const log = (message) => calls.logs.push(message);
    const notifyUser = (title, body) => calls.notes.push(title + "|" + body);
    const sleep = async () => {};
    const getComputedStyle = () => ({ opacity: state.tapReady ? "1" : "0" });
    const PointerEvent = class { constructor(type, init) { this.type = type; Object.assign(this, init); } };
    const pacedClick = async (element, label) => { calls.labels.push(label); element.click(); };
    const waitFor = async (getter, { label = "状态" } = {}) => {
      for (let i = 0; i < 3; i += 1) { const value = getter(); if (value) return value; await sleep(1); }
      throw new Error("等待" + label + "超时");
    };
    const exclusive = async (label, action) => { try { await action(); return true; } catch (error) { calls.error = String(error.message); return false; } };
    ${source}
    return { giftChoiceTick, giftScreen };
  `)({ querySelector: () => layer }, runtime, settings, calls, state);

  return { ...api, calls, runtime, state, layer, balls, go };
}

test("a multi-choice gift asks the user first and does not click anything", async () => {
  const harness = giftHarness();
  const handled = await harness.giftChoiceTick();
  assert.equal(handled, true, "这一屏要占住 tick，别让后面的任务隔着遮罩乱点");
  assert.equal(harness.calls.ball.length, 0, "提示阶段一个球都不能点");
  assert.equal(harness.calls.go, 0);
  assert.equal(harness.calls.notes.length, 1);
  assert.match(harness.calls.notes[0], /需要你选一只/);
  assert.match(harness.calls.logs[0], /游戏让你选：mon495 \/ mon498 \/ mon501/);
  assert.match(harness.calls.logs[0], /60 秒内你可以自己在游戏里点/);
});

test("while the user is deciding nothing happens, however many ticks pass", async () => {
  const harness = giftHarness();
  await harness.giftChoiceTick();
  for (let i = 0; i < 5; i += 1) assert.equal(await harness.giftChoiceTick(), true);
  assert.equal(harness.calls.ball.length, 0);
  assert.equal(harness.calls.notes.length, 1, "只提示一次，别刷屏");
  assert.equal(harness.calls.logs.length, 1);
});

test("after the wait runs out the assistant picks the first one and confirms it", async () => {
  const harness = giftHarness();
  await harness.giftChoiceTick();
  // 把计时拨到 60 秒之后。
  harness.runtime.giftChoice.at = Date.now() - 61_000;

  assert.equal(await harness.giftChoiceTick(), true);
  assert.deepEqual(harness.calls.ball, [495], "点第一个球");
  assert.deepEqual(harness.calls.labels, ["选择宝可梦", "确认选择"]);
  assert.equal(harness.calls.go, 1, "然后按确认");
  assert.equal(harness.calls.pointerdown, 1, "最后要发 pointerdown —— 游戏等的是这个，不是 click");
  assert.equal(harness.calls.error, undefined, "整条链不该有异常");
  assert.ok(harness.calls.logs.some((line) => line.includes("超时没等到你的选择，替你选了「mon495」")));
});

test("a gift the user already picked is confirmed without asking again", async () => {
  const harness = giftHarness({ preset: 498 });
  assert.equal(await harness.giftChoiceTick(), true);
  assert.equal(harness.calls.notes.length, 0, "用户自己选过了，就别再问");
  assert.deepEqual(harness.calls.ball, [], "不重复点球");
  assert.deepEqual(harness.calls.labels, ["确认选择"], "直接按确认");
  assert.equal(harness.calls.go, 1);
  assert.equal(harness.calls.pointerdown, 1);
});

test("a single-option gift is taken straight away, without a pointless prompt", async () => {
  const harness = giftHarness({ ids: [133] });
  assert.equal(await harness.giftChoiceTick(), true);
  assert.equal(harness.calls.notes.length, 0, "只有一个选项不叫选择，别打扰用户");
  assert.deepEqual(harness.calls.ball, [133]);
  assert.equal(harness.calls.pointerdown, 1);
});

test("the generic cut-scene tapper leaves gift choices alone", () => {
  const tapThrough = block("  async function tapThroughFx() {", "  // ── 礼物 / 选择界面");
  assert.ok(tapThrough.includes('layer.classList.contains("gift") && layer.querySelector(".gift-ball")'),
    "礼物层不能走过场那条路，否则又是点「继续」点不动");
  const tick = block("      // 全屏结算层压在所有东西上面", "      if (runtime.manualFixedTeam || nativeFixedEditor())");
  assert.ok(tick.indexOf("giftChoiceTick()") < tick.indexOf("tapThroughFx()"), "礼物要先于通用过场处理");
});

// 树果刷屏：真机 12:14–12:15 每 5 秒一条「已启用兰萨果，但页面没有对应按钮」，
// 根因是 #bag-panel 只在冒险页渲染，助手当时停在别的页面。
function berryHarness({ cells = 0 } = {}) {
  const calls = { logs: [] };
  const runtime = { berryMissing: {} };
  const source = block("  const BERRY_MISSING_WINDOW", "  async function manageBerries(save) {");
  const api = new Function(`
    const document = arguments[0];
    const runtime = arguments[1];
    const calls = arguments[2];
    const BERRIES = { "lansat-berry": { family: "money" } };
    const berryLabel = (info) => (info?.family === "money" ? "兰萨果（金币 +25%）" : "树果");
    const log = (message, level) => calls.logs.push((level || "info") + "|" + message);
    ${source}
    return { noteBerryMissing };
  `)({ querySelector: () => (cells ? { cells } : null) }, runtime, calls);
  return { ...api, calls, runtime };
}

test("a bag panel that is not rendered stays quiet instead of spamming every 5 seconds", () => {
  const harness = berryHarness({ cells: 0 });
  for (let i = 0; i < 20; i += 1) harness.noteBerryMissing("lansat-berry");
  assert.deepEqual(harness.calls.logs, [], "面板没渲染 = 不在冒险页，这不是异常");
});

test("a berry that is really missing from a rendered bag is reported once, not every tick", () => {
  const harness = berryHarness({ cells: 3 });
  for (let i = 0; i < 20; i += 1) harness.noteBerryMissing("lansat-berry");
  assert.equal(harness.calls.logs.length, 1, "十分钟一条就够");
  assert.match(harness.calls.logs[0], /^error\|兰萨果（金币 \+25%）：背包里有货/);
  // 换一颗树果各记各的。
  harness.noteBerryMissing("razz-berry");
  assert.equal(harness.calls.logs.length, 2);
});
