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

// 真机 2026-12-09 19:50 · 卡洛斯 岩壁徽章第 5 步 Grotte Étincelante：
// `gift:{key:"fossil-kalos", choices:[696 宝宝暴龙, 698 冰雪龙]}`，两条线都在 39 级进化，
// 最终形态 怪颚龙 / 冰雪巨龙 **种族值都是 521**，双防 178 / 164。
const FOSSIL_LINE = {
  species: {
    696: { n: "宝宝暴龙", s: [58, 89, 77, 45, 45, 48] }, // BST 362
    697: { n: "怪颚龙", s: [82, 121, 119, 69, 59, 71] }, // BST 521 · 双防 178
    698: { n: "冰雪龙", s: [77, 59, 50, 67, 63, 46] }, // BST 362
    699: { n: "冰雪巨龙", s: [123, 77, 72, 99, 92, 58] }, // BST 521 · 双防 164
  },
  evolutions: { 696: [{ to: 697, level: 39 }], 698: [{ to: 699, level: 39 }] },
};

// 数值完全一样的三只 —— 用来测「没有依据时别替用户拍板」。
const TIE_LINE = {
  species: {
    495: { n: "mon495", s: [50, 50, 50, 50, 50, 50] },
    498: { n: "mon498", s: [50, 50, 50, 50, 50, 50] },
    501: { n: "mon501", s: [50, 50, 50, 50, 50, 50] },
  },
  evolutions: {},
};

// 礼物界面：`.hatch-fx.gift` + N 个 `.gift-ball`（球带 data-id，点一下加 .on）
// + `.gift-go`（选了才 enabled）+ `.gift-tap`（确认后才 opacity 1，且游戏等 pointerdown）。
function giftHarness({ ids = [495, 498, 501], preset = null, data = TIE_LINE, dex = {} } = {}) {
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

  const runtime = { giftChoice: null, giftAdvice: null, paused: false, busy: false };
  const settings = { autoTapFx: true };
  const source = block("  const GIFT_PICK_WAIT = 60_000;", "  // 结算 / 图鉴卡这类弹窗");
  const api = new Function(`
    const document = arguments[0];
    const runtime = arguments[1];
    const settings = arguments[2];
    const calls = arguments[3];
    const state = arguments[4];
    const DATA = arguments[5];
    const save = arguments[6];
    const species = (id) => DATA.species[String(id)] || DATA.species[id] || null;
    const readSave = () => { if (!save) throw new Error("还没有存档"); return save; };
    const isCaught = (current, id) => Number(current?.dex?.[id]?.caught || 0) > 0;
    const fxVisible = () => true;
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
    return { giftChoiceTick, giftScreen, giftChoiceAdvice, evolutionFamily, giftSpeciesIds };
  `)({ querySelector: () => layer }, runtime, settings, calls, state, data, { dex });

  return { ...api, calls, runtime, settings, state, layer, balls, go };
}

test("a multi-choice gift with no clear winner asks the user first and clicks nothing", async () => {
  const harness = giftHarness();
  const handled = await harness.giftChoiceTick();
  assert.equal(handled, true, "这一屏要占住 tick，别让后面的任务隔着遮罩乱点");
  assert.equal(harness.calls.ball.length, 0, "提示阶段一个球都不能点");
  assert.equal(harness.calls.go, 0);
  assert.equal(harness.calls.notes.length, 1);
  assert.match(harness.calls.notes[0], /需要你选一只/);
  assert.match(harness.calls.logs[0], /游戏让你选：mon495 \/ mon498 \/ mon501/);
  assert.match(harness.calls.logs[0], /没有明确更优的/);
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
  const harness = giftHarness({ ids: [133], data: { species: { 133: { n: "伊布", s: [55, 55, 50, 45, 65, 55] } }, evolutions: {} } });
  assert.equal(await harness.giftChoiceTick(), true);
  assert.equal(harness.calls.notes.length, 0, "只有一个选项不叫选择，别打扰用户");
  assert.deepEqual(harness.calls.ball, [133]);
  assert.equal(harness.calls.pointerdown, 1);
});

// ── 真打平时不替用户拍板 ────────────────────────────────────────────────
test("truly equal options return no advice, so the 60-second human window still applies", () => {
  const harness = giftHarness();
  assert.equal(harness.giftChoiceAdvice(["495", "498", "501"]), null);
});

test("an unreadable save still compares stats instead of throwing", () => {
  // readSave 会抛（标题页 / 欢迎回来那种状态），图鉴判据只能跳过，数值判据照旧。
  const api = new Function(`
    const DATA = arguments[0];
    const species = (id) => DATA.species[String(id)] || null;
    const readSave = () => { throw new Error("还没有存档"); };
    const isCaught = () => { throw new Error("不该走到这里"); };
    ${block("  function giftSpeciesIds(ids) {", "  async function finishGift(gift, ball) {")}
    return giftChoiceAdvice;
  `)(FOSSIL_LINE);
  const advice = api(["696", "698"]);
  assert.ok(advice, "读不到存档也得给结论");
  assert.equal(advice.index, 0);
  assert.match(advice.why, /521/);
});

// ── 化石这条线（真机数据）──────────────────────────────────────────────
test("the kalos fossil gift picks 宝宝暴龙, whose final form has the thicker bulk", async () => {
  const harness = giftHarness({ ids: [696, 698], data: FOSSIL_LINE });
  assert.equal(await harness.giftChoiceTick(), true);
  // 不等人：有明确依据就别让用户守着这一屏。
  assert.equal(harness.calls.notes.length, 0, "有依据就不该发通知");
  assert.deepEqual(harness.calls.ball, [696], "两只最终形态都是 521，双防 178 > 164");
  assert.equal(harness.calls.pointerdown, 1);
  assert.equal(harness.calls.logs.length, 1);
  assert.match(harness.calls.logs[0], /游戏让你选：宝宝暴龙 \/ 冰雪龙/);
  assert.match(harness.calls.logs[0], /替你选「宝宝暴龙」/);
  assert.match(harness.calls.logs[0], /最终形态都是 521 种族值/);
  assert.match(harness.calls.logs[0], /怪颚龙双防 178 比冰雪巨龙的 164 厚/);
});

test("the fossil advice is logged once per screen, not on every tick", async () => {
  const harness = giftHarness({ ids: [696, 698], data: FOSSIL_LINE });
  await harness.giftChoiceTick();
  assert.equal(harness.calls.logs.length, 1);
});

test("when the dex already has 宝宝暴龙's line the advice flips to 冰雪龙", () => {
  const harness = giftHarness({
    ids: [696, 698],
    data: FOSSIL_LINE,
    // 图鉴里已经有 697 怪颚龙 = 宝宝暴龙这一家补齐了。
    dex: { 697: { caught: 1 } },
  });
  const advice = harness.giftChoiceAdvice(["696", "698"]);
  assert.ok(advice);
  assert.equal(advice.index, 1, "缺的是冰雪龙那一家");
  assert.match(advice.why, /图鉴里还没有冰雪龙这一家/);
});

test("a higher final-form base stat total beats thicker bulk", () => {
  const data = {
    species: {
      1: { n: "甲", s: [40, 40, 40, 40, 40, 40] },
      2: { n: "甲的进化", s: [100, 100, 100, 100, 100, 100] }, // BST 600
      3: { n: "乙", s: [40, 40, 40, 40, 40, 40] },
      4: { n: "乙的进化", s: [90, 90, 120, 90, 130, 90] }, // BST 610
    },
    evolutions: { 1: [{ to: 2, level: 20 }], 3: [{ to: 4, level: 20 }] },
  };
  const harness = giftHarness({ ids: [1, 3], data });
  const advice = harness.giftChoiceAdvice(["1", "3"]);
  assert.ok(advice);
  assert.equal(advice.index, 1, "610 > 600，哪怕另一条双防更厚");
  assert.match(advice.why, /最终形态乙的进化 610 种族值，比甲的进化多 10/);
});

test("evolution families are followed all the way down and back up the chain", () => {
  const data = {
    species: { 10: { n: "一段", s: [1, 1, 1, 1, 1, 1] }, 11: { n: "二段", s: [2, 2, 2, 2, 2, 2] }, 12: { n: "终段", s: [9, 9, 9, 9, 9, 9] } },
    evolutions: { 10: [{ to: 11, level: 16 }], 11: [{ to: 12, level: 32 }] },
  };
  const harness = giftHarness({ ids: [10], data });
  assert.deepEqual([...harness.evolutionFamily(10)].sort((a, b) => a - b), [10, 11, 12], "送到一段也要算到终段");
  assert.deepEqual([...harness.evolutionFamily(12)].sort((a, b) => a - b), [10, 11, 12], "从终段也能找回整条线");
});

test("an id the data does not know yields no advice instead of a guess", () => {
  const harness = giftHarness();
  assert.equal(harness.giftChoiceAdvice(["495", "99999"]), null);
  assert.equal(harness.giftSpeciesIds(["495", "99999"]), null);
});

// ── busy 里自我救援 ─────────────────────────────────────────────────────
test("a busy tick does not touch a gift it is not allowed to force", async () => {
  const harness = giftHarness({ ids: [696, 698], data: FOSSIL_LINE });
  harness.runtime.busy = true;
  assert.equal(await harness.giftChoiceTick(), false, "没 force 就交给正在跑的那一步");
  assert.equal(harness.calls.ball.length, 0);
});

test("a forced tick picks the gift even while another action holds the lock", async () => {
  // 真机 2026-12-09 19:50:22「全屏结算点了 12 次还停在同一格」——
  // 那一屏压住时正在跑的动作只会等到超时，必须由 busy 分支自己把它收掉。
  const harness = giftHarness({ ids: [696, 698], data: FOSSIL_LINE });
  harness.runtime.busy = true;
  assert.equal(await harness.giftChoiceTick({ force: true }), true);
  assert.deepEqual(harness.calls.ball, [696]);
  assert.equal(harness.calls.go, 1);
  assert.equal(harness.calls.pointerdown, 1, "confirm 那一下必须是 pointerdown");
  assert.equal(harness.calls.error, undefined, "force 下不抢锁，所以不会因为拿不到锁而失败");
});

test("a forced tick with a tie still picks one instead of waiting 60 seconds", async () => {
  const harness = giftHarness();
  harness.runtime.busy = true;
  assert.equal(await harness.giftChoiceTick({ force: true }), true);
  assert.equal(harness.calls.notes.length, 0, "force 是自救，不是问人");
  assert.deepEqual(harness.calls.ball, [495], "打平就按游戏给的顺序拿第一个");
});

test("a paused assistant leaves the gift alone even when forced", async () => {
  const harness = giftHarness({ ids: [696, 698], data: FOSSIL_LINE });
  harness.runtime.busy = true;
  harness.runtime.paused = true;
  assert.equal(await harness.giftChoiceTick({ force: true }), false);
  assert.equal(harness.calls.ball.length, 0);
});

// ── 与通用过场的关系 ────────────────────────────────────────────────────
test("the generic cut-scene tapper leaves gift choices alone", () => {
  const tapThrough = block("  async function tapThroughFx(", "  // ── 礼物 / 选择界面");
  // 刚开场那一帧 `.gift-balls` 已经建好、球还没渲染，一个 `.gift-ball` 都没有 ——
  // 只认 `.gift-ball` 就会去点那颗还隐着的「点击继续」（真机那 12 次空点）。
  assert.ok(tapThrough.includes('layer.classList.contains("gift") || layer.querySelector(".gift-balls")'),
    "礼物层不能走过场那条路，否则又是点「继续」点不动");
  const tick = block("      // 全屏结算层压在所有东西上面", "      if (runtime.manualFixedTeam || nativeFixedEditor())");
  assert.ok(tick.indexOf("giftChoiceTick()") < tick.indexOf("tapThroughFx()"), "礼物要先于通用过场处理");
  const busy = block("    if (runtime.busy) {", "    try {");
  assert.ok(busy.indexOf("giftChoiceTick({ force: true })") > 0, "busy 分支里也要能自救");
  assert.ok(busy.indexOf("acceptGameUpdate()") < busy.indexOf("giftChoiceTick({ force: true })"),
    "更新窗口（会整个 reload）永远排第一");
  assert.ok(busy.indexOf("giftChoiceTick({ force: true })") < busy.indexOf("tapThroughFx({ force: true })"),
    "礼物选择要排在通用过场之前");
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
  assert.match(harness.calls.logs[0], /^info\|兰萨果（金币 \+25%）：背包里有货/, '半渲染是时机问题，不是错误，不该是红字');
  // 换一颗树果各记各的。
  harness.noteBerryMissing("razz-berry");
  assert.equal(harness.calls.logs.length, 2);
});
