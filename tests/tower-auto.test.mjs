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

// 纯函数（按周记账）+ 真正动手的那一段。
const PURE = block("  // ── 对战塔：按周记账的纯函数", "  function dailyLabelOf(key) {");
const TICK = block("  // ── 对战塔（每周）", "  function ugBayNodes() {");

// 本周 / 上周的周键：towerAutoTick 用的是真实 Date.now()，所以测试里也按真实时间算，
// 免得跨周那天跑一次就红一片。
function weekKeyOf(now) {
  const date = new Date(now);
  const back = (date.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - back)).toISOString().slice(0, 10);
}
const WEEK = weekKeyOf(Date.now());
const LAST_WEEK = weekKeyOf(Date.now() - 7 * 86_400_000);

// 塔页只有三种互斥按钮（游戏 `A(M)` 里写死的）：
//   正在冒险页里跑 → [data-tw-follow] + [data-tw-quit]
//   中途停下       → [data-tw-go] + [data-tw-quit]
//   还没开跑       → 只有 [data-tw-go]
// 另外还有两个页签（塔 / 商店），停在商店上时上面三种按钮一个都不渲染。
function loadTower(world = {}) {
  const clicks = [];
  const opened = [];
  const notes = {};
  const logs = [];
  const notifications = [];
  const settings = {
    autoTower: true,
    towerRunWeek: "",
    towerDoneWeek: "",
    towerSkipWeek: "",
    towerLockedWeek: "",
    ...(world.settings || {}),
  };
  const runtime = {};

  const source = `
    const t = (key) => key;
    const log = (message, level) => logs.push({ message, level: level || "info" });
    const notifyUser = (title, body) => notifications.push({ title, body });
    const readSave = () => world.save;
    const saveSettings = () => {};
    const sleep = async () => {};
    const autoNote = (key, text) => { notes[key] = text; };
    const autoSkip = (reason) => { notes.skip = reason; return false; };
    const pacedClick = async (element, label) => {
      clicks.push(label);
      if (label === "切回对战塔页签") {
        world.onTowerTab = true;
        world.go = world.goAfterTab ?? null;
        world.quit = world.quitAfterTab ?? null;
        world.follow = world.followAfterTab ?? null;
      }
      return true;
    };
    // 测试里 waitFor 只求值一次：null 就当超时。真实页面靠轮询，这里要的是分支判断。
    const waitFor = async (probe) => {
      const value = probe();
      if (value == null) throw new Error("timeout");
      return value;
    };
    const tabButton = { disabled: false };
    const rootNode = {
      querySelector: (selector) => {
        if (selector === "[data-tw-follow]") return world.follow ?? null;
        if (selector === "[data-tw-go]") return world.go ?? null;
        if (selector === "[data-tw-quit]") return world.quit ?? null;
        if (selector === '[data-tw-tab="tower"]') return world.shop ? tabButton : null;
        if (selector === '[data-tw-tab="tower"]:not(.on)') return world.shop && !world.onTowerTab ? tabButton : null;
        return null;
      },
    };
    const document = {
      querySelector: (selector) => {
        if (selector === "#tower-root") return world.entry === false ? null : rootNode;
        if (selector === "#tower-root [data-tw-go]") return world.entry === false ? null : (world.go ?? null);
        return null;
      },
    };
    // 塔单开一屏（#screen-tower），侧栏入口是 [data-screen="tower"]（未解锁带 .locked）。
    // #tower-root 是 boot.js 静态壳：人不在塔屏时它也照样在文档里（空的 / 旧的）。
    let onTower = Boolean(world.startsOnTower);
    const gameScreenActive = (key) => key === "tower" && onTower;
    const entryButton = {
      disabled: false,
      classList: { contains: (name) => name === "locked" && Boolean(world.locked) },
    };
    const findScreenButton = (key) => (key === "tower" && world.entry !== false ? entryButton : null);
    const openGameScreen = async (key) => {
      opened.push(key);
      if (key !== "tower") throw new Error("unexpected screen " + key);
      if (!findScreenButton("tower")) throw new Error("找不到对战塔入口");
      if (world.locked) throw new Error("等待对战塔页面超时");
      if (world.openFails) throw new Error("等待对战塔页面超时");
      onTower = true;
      return true;
    };
    const gotoRaidPage = async () => { throw new Error("the tower no longer lives inside the events page"); };
    ${PURE}
    ${TICK}
    return { towerAutoTick, towerPageState, towerSnapshot, towerWeekKey, towerTodoThisWeek };
  `;

  const factory = new Function("world", "settings", "runtime", "clicks", "opened", "notes", "logs", "notifications", source);
  const api = factory(world, settings, runtime, clicks, opened, notes, logs, notifications);
  return { ...api, clicks, opened, notes, logs, notifications, settings, runtime, world };
}

const freshSave = (extra = {}) => ({ adv: {}, tower: {}, ...extra });

test("a fresh week starts a run with one click and no team picking", async () => {
  const api = loadTower({ save: freshSave(), go: { disabled: false } });
  assert.equal(await api.towerAutoTick(), true);
  assert.deepEqual(api.clicks, ["开始对战塔"], "the tower needs no team panel — the game picks from the PC itself");
  assert.equal(api.settings.towerRunWeek, WEEK);
  assert.equal(api.settings.towerSkipWeek, "");
});

test("a paused run is resumed, and the abandon button is never touched", async () => {
  const api = loadTower({
    save: freshSave({ tower: { run: { week: WEEK, floor: 12 } } }),
    go: { disabled: false },
    quit: { disabled: false },
  });
  assert.equal(await api.towerAutoTick(), true);
  assert.deepEqual(api.clicks, ["继续对战塔"]);
  assert.equal(api.clicks.some((label) => label.includes("放弃")), false, "Abandonner throws the floor away");
  // 源码层面再钉一遍：TOWER.quit 只能出现在 querySelector 里，绝不能进 pacedClick。
  assert.equal(/pacedClick\([^)]*TOWER\.quit/.test(TICK), false);
});

test("a run already going on the adventure page is left alone", async () => {
  const api = loadTower({
    save: freshSave({ adv: { tower: { back: 9 } }, tower: { run: { week: WEEK, floor: 30 } } }),
    follow: { disabled: false },
    quit: { disabled: false },
  });
  assert.equal(await api.towerAutoTick(), true);
  assert.deepEqual(api.clicks, [], "only 'Suivre la run' is on the page, and that just navigates");
  assert.equal(api.notes.tower, "towerRunning");
});

test("a candy run shares adv.tower but must not be mistaken for a tower run", async () => {
  const api = loadTower({
    save: freshSave({ adv: { tower: { back: 9, kind: "candy" } } }),
    go: { disabled: false },
  });
  assert.equal(await api.towerAutoTick(), true);
  assert.deepEqual(api.clicks, ["开始对战塔"]);
});

test("a week that already has a result is not climbed again", async () => {
  const api = loadTower({ save: freshSave({ tower: { best: { week: WEEK, floor: 44, ms: 9 } } }) });
  assert.equal(await api.towerAutoTick(), false);
  assert.deepEqual(api.clicks, [], "only first-time floors pay out, so a second run is wasted");
  assert.equal(api.settings.towerDoneWeek, WEEK);
  assert.equal(api.notes.skip, "autoSkipTower");
});

test("last week's result does not stop this week's run", async () => {
  const api = loadTower({
    save: freshSave({ tower: { best: { week: LAST_WEEK, floor: 44, ms: 9 } } }),
    go: { disabled: false },
  });
  assert.equal(await api.towerAutoTick(), true);
  assert.deepEqual(api.clicks, ["开始对战塔"]);
});

test("a locked sidebar entry means the Hoenn league is not cleared yet", async () => {
  const api = loadTower({ save: freshSave(), locked: true });
  assert.equal(await api.towerAutoTick(), false);
  assert.equal(api.settings.towerLockedWeek, WEEK, "remembered so it is not retried all week");
  assert.equal(api.notes.skip, "towerLocked");
  assert.deepEqual(api.clicks, []);
  assert.deepEqual(api.opened, [], "a locked button does nothing — never click it");
});

test("the tower opens its own screen instead of hunting for a card inside the events page", async () => {
  const api = loadTower({ save: freshSave(), go: { disabled: false } });
  assert.equal(await api.towerAutoTick(), true);
  assert.deepEqual(api.opened, ["tower"], "go through openGameScreen('tower'), not gotoRaidPage");
  assert.deepEqual(api.clicks, ["开始对战塔"]);
});

test("already sitting on the tower screen needs no navigation", async () => {
  const api = loadTower({ save: freshSave(), startsOnTower: true, go: { disabled: false } });
  assert.equal(await api.towerAutoTick(), true);
  assert.deepEqual(api.opened, []);
  assert.deepEqual(api.clicks, ["开始对战塔"]);
});

test("the static #tower-root shell is not the tower page until #screen-tower is active", () => {
  const api = loadTower({ save: freshSave(), startsOnTower: false, go: { disabled: false } });
  assert.equal(api.towerPageState(), "missing", "an empty shell that exists on every screen is not a recognisable tower page");
});

test("a tower entry that refuses to open is reported as a failed open, not an unknown page", async () => {
  const api = loadTower({ save: freshSave(), openFails: true });
  await assert.rejects(() => api.towerAutoTick(), /对战塔页没打开/);
  assert.equal(api.settings.towerSkipWeek, "");
});

test("a missing sidebar entry fails loudly instead of pretending the league is not cleared", async () => {
  const api = loadTower({ save: freshSave(), entry: false });
  await assert.rejects(() => api.towerAutoTick(), /对战塔页没打开/);
  assert.equal(api.settings.towerLockedWeek, "");
  assert.deepEqual(api.clicks, []);
});

test("the tower code never routes through the events sub-pages again", () => {
  assert.equal(TICK.includes("data-raid-page"), false, "the tower left the events page");
  assert.ok(TICK.includes('openGameScreen("tower")'), "and enters its own screen");
});

test("a disabled button is not an unrecognised page — it just waits", async () => {
  const api = loadTower({ save: freshSave(), go: { disabled: true } });
  assert.equal(await api.towerAutoTick(), true);
  assert.deepEqual(api.clicks, []);
  assert.equal(api.notes.tower, "towerBusy");
  assert.equal(api.settings.towerSkipWeek, "", "a cloud hold must not strike the week out");
});

test("a button that stays disabled for too long finally gives up the week", async () => {
  const api = loadTower({ save: freshSave(), go: { disabled: true } });
  for (let i = 0; i < 5; i += 1) await api.towerAutoTick();
  assert.equal(api.settings.towerSkipWeek, WEEK);
  assert.equal(api.notifications.length, 1);
});

test("a page parked on the shop tab is switched back before anything else", async () => {
  const api = loadTower({
    save: freshSave(),
    shop: true,
    goAfterTab: { disabled: false },
  });
  assert.equal(await api.towerAutoTick(), true);
  assert.deepEqual(api.clicks, ["切回对战塔页签", "开始对战塔"]);
});

test("an unrecognisable page fails loudly, and three strikes skip the week", async () => {
  const api = loadTower({ save: freshSave() });
  await assert.rejects(() => api.towerAutoTick(), /没认出可用状态/);
  await assert.rejects(() => api.towerAutoTick(), /没认出可用状态/);
  assert.equal(api.settings.towerSkipWeek, "", "two strikes are not enough");
  await assert.rejects(() => api.towerAutoTick(), /没认出可用状态/);
  assert.equal(api.settings.towerSkipWeek, WEEK);
  assert.equal(api.notifications.length, 1);
  assert.ok(api.logs.some((item) => item.level === "error"));
});

test("resuming a run that never moves gives up instead of hammering the button", async () => {
  const api = loadTower({
    save: freshSave({ tower: { run: { week: WEEK, floor: 12 } } }),
    go: { disabled: false },
    quit: { disabled: false },
  });
  for (let i = 0; i < 8; i += 1) assert.equal(await api.towerAutoTick(), true);
  assert.equal(api.clicks.length, 8);
  assert.equal(api.settings.towerSkipWeek, "", "eight resumes are still allowed");
  assert.equal(await api.towerAutoTick(), false, "the ninth is refused");
  assert.equal(api.settings.towerSkipWeek, WEEK);
});

test("the tower is scheduled after candy and bloc, and never during a raid", () => {
  const manage = template.slice(
    template.indexOf("  async function manageDailyAuto(save) {"),
    template.indexOf("  function renderDailyList()"),
  );
  const candyAt = manage.indexOf('autoRun("candy"');
  const blocAt = manage.indexOf('autoRun("bloc"');
  const towerAt = manage.indexOf('autoRun("tower"');
  const raidGuardAt = manage.indexOf("if (save?.adv?.event?.raid) {");
  assert.ok(candyAt > 0 && blocAt > candyAt && towerAt > blocAt, "tower goes last of the three");
  assert.ok(raidGuardAt > 0 && raidGuardAt < towerAt, "an in-flight raid holds the tower back too");
  assert.ok(manage.slice(raidGuardAt, towerAt).includes('autoNote("tower", t("towerWaitingRaid"))'),
    "and the panel says what it is waiting for");
  assert.ok(manage.includes("towerTodoThisWeek(save)"), "the scheduler asks the pure weekly check first");
});

test("the weekly switch exists, and re-ticking it clears this week's skip", () => {
  // 261226.1：开关从独立一行挪进每周玩法每行右侧的勾选框（`setting` → `data-setting`）。
  assert.ok(template.includes('setting: "autoTower"'), "the weekly row must carry the switch key");
  assert.ok(template.includes('data-setting="${row.setting}"'), "the weekly row renders its own checkbox");
  assert.ok(template.includes('data-auto-hint="tower"'), "and a place to say why it is not moving");
  const change = template.slice(
    template.indexOf('panel.addEventListener("change"'),
    template.indexOf('const berry = event.target.dataset.berry;'),
  );
  assert.ok(change.includes('setting === "autoTower"'), "re-ticking must reset the weekly bookkeeping");
  assert.ok(change.includes('settings.towerSkipWeek = ""') && change.includes('settings.towerLockedWeek = ""'));
});
