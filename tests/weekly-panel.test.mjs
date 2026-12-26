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

// 真机 2026-12-09 用户给的三张活动卡：
//   每周 · 对战塔「4天11小时后进入新的一周」
//   世界首领 · 阿尔宙斯「下一期：星期六07:00 · 2天4小时」
//   每周二 · 传说超级团体战「🔒 在卡洛斯联盟获胜后，传说超级团体战就会开放。」
// 塔从 261209.16 起**已经接入自动化**（towerAutoTick），但面板这一层仍然只读存档：
// 它不点任何东西，状态全靠 towerSnapshot 推出来。
const CHAPTERS = [
  { index: 87, region: "kalos", steps: [{ kind: "gym", badge: "岩壁徽章" }] },
  // 游戏数据里冠军步骤的 kind 是 "gym"，靠 champion:true 区分（不是 kind:"champion"）。
  { index: 91, region: "kalos", league: true, champion: true, steps: [{ kind: "gym", champion: true, badge: "卡洛斯冠军" }] },
  { index: 36, region: "unova", league: true, champion: true, steps: [{ kind: "gym", champion: true, badge: "合众冠军" }] },
  { index: 65, region: "sinnoh", league: true, champion: true, steps: [{ kind: "gym", champion: true, badge: "神奥冠军" }] },
];

// 2026-12-14 是周一（UTC），用它当"本周"基准。
const MONDAY = Date.UTC(2026, 11, 14, 12, 0, 0);
const WEEK = "2026-12-14";

function weeklyApi({ chapters = CHAPTERS, settings = {} } = {}) {
  return new Function(`
    const DATA = { chapters: arguments[0] };
    const settings = arguments[1];
    const t = (key) => key;
    const ugParisDay = (now = 0) => new Date(now + 36e5).toISOString().slice(0, 10);
    ${block("  function regionChampionDone(save, region) {", "  function currentRegion(save) {")}
    ${block("  // ── 对战塔：按周记账的纯函数", "  function dailyLabelOf(key) {")}
    ${block("  function weeklyRows(save", "  function renderWeekly() {")}
    ${block("  function megaRaidTodoThisWeek(", "  // 今天还没处理掉的每日项")}
    return { weeklyRows, regionChampionDone, towerSnapshot, towerWeekKey, towerTodoThisWeek, megaRaidTodoThisWeek, settings };
  `)(chapters, settings);
}

test("the weekly card lists the three activities the game shows", () => {
  const api = weeklyApi();
  const rows = api.weeklyRows({ adv: { badges: [] } });
  assert.deepEqual(rows.map((row) => row.key), ["tower", "worldboss", "legendraid"]);
  assert.deepEqual(rows.map((row) => row.label), ["weeklyTower", "weeklyBoss", "weeklyLegend"]);
  assert.deepEqual(rows.map((row) => row.cycle), ["weeklyTowerCycle", "weeklyBossCycle", "weeklyLegendCycle"]);
  // 塔已经接入了：没成绩、没在跑、没记账 → 「本周可开跑」。
  assert.equal(rows[0].status, "weeklyTowerReady");
  assert.equal(rows[0].locked, false);
  // 261226.1：世界首领也自动化了 —— 没通关神奥时锁着；每行都带行内勾选框的 setting/on。
  assert.equal(rows[1].status, "weeklyBossLocked");
  assert.equal(rows[1].locked, true);
  assert.equal(rows[1].action, undefined, "261226.2 起没有「前往世界首领」按钮");
  assert.deepEqual(rows.map((row) => row.setting), ["autoTower", "autoWorldBoss", "autoMegaRaid"]);
  assert.deepEqual(rows.map((row) => row.on), [false, false, false]);
});

test("the world boss row follows the switch and today's bookkeeping", () => {
  const openSave = { adv: { unlocked: 66 } }; // 神奥最后一个联盟章是 65：unlocked 越过即通关
  const day = apiDay("2026-12-26T12:00:00Z");
  const row = (settings) => weeklyApi({ settings }).weeklyRows(openSave, Date.parse("2026-12-26T12:00:00Z"))[1];
  const off = row({});
  assert.equal(off.status, "weeklyBossReady");
  assert.equal(off.on, false);
  assert.equal(off.locked, false);
  assert.equal(row({ autoWorldBoss: true }).on, true);
  assert.equal(row({ autoWorldBoss: true, worldBossDoneDay: day }).status, "worldBossDone");
  assert.equal(row({ autoWorldBoss: true, worldBossLockedDay: day }).status, "worldBossLockedToday");
  assert.equal(row({ autoWorldBoss: true, worldBossDoneDay: "2026-12-25" }).status, "weeklyBossReady", "昨天的记账不算数");
});

function apiDay(iso) {
  return new Date(Date.parse(iso) + 36e5).toISOString().slice(0, 10);
}

test("the legendary super raid is shown as locked until the Kalos champion badge is in", () => {
  const api = weeklyApi();
  const locked = api.weeklyRows({ adv: { badges: ["岩壁徽章"] } });
  assert.equal(locked[2].locked, true);
  assert.equal(locked[2].status, "weeklyLegendLocked");

  const open = api.weeklyRows({ adv: { badges: ["岩壁徽章", "卡洛斯冠军"] } });
  assert.equal(open[2].locked, false);
  assert.equal(open[2].status, "weeklyLegendOpen");
});

// 261226.2：世界首领行没有任何动作按钮（无论开关开没开），只留勾选框；团体战行读自己的按周记账。
test("the world boss row carries no action button, whatever the switch says", () => {
  const off = weeklyApi().weeklyRows({ adv: {} })[1];
  assert.equal(off.action, undefined);
  assert.equal(off.actionLabel, undefined);
  const on = weeklyApi({ settings: { autoWorldBoss: true, autoMegaRaid: true } }).weeklyRows({ adv: {} })[1];
  assert.equal(on.action, undefined, "自动化开关不挂按钮");
  assert.equal(on.on, true);
});

test("the mega raid row reports this week's bookkeeping", () => {
  const rows = (settings, save = { adv: { badges: ["卡洛斯冠军"] } }) => weeklyApi({ settings }).weeklyRows(save, MONDAY)[2];
  assert.equal(rows({}).status, "weeklyLegendOpen", "开关关着：只说已开放，不说进度");
  assert.equal(rows({ autoMegaRaid: true }).status, "weeklyLegendReady", "开着但还没打：可以参战");
  assert.equal(rows({ autoMegaRaid: true, megaRaidDoneWeek: WEEK }).status, "megaRaidDone");
  assert.equal(rows({ autoMegaRaid: true, megaRaidLockedWeek: WEEK }).status, "megaRaidNoEntry");
  // 上周的记账不算数。
  assert.equal(rows({ autoMegaRaid: true, megaRaidDoneWeek: "2026-12-07" }).status, "weeklyLegendReady");
});

test("the mega raid only blocks other automation while it is really worth going", () => {
  const api = weeklyApi({ settings: { autoMegaRaid: true } });
  const todo = (save) => api.megaRaidTodoThisWeek(save, MONDAY);
  assert.equal(todo({ adv: {} }), false, "卡洛斯没通关 → 不挡路");
  assert.equal(todo({ adv: { badges: ["卡洛斯冠军"] } }), true, "通关了、本周还没去 → 挡路");
  assert.equal(todo({ adv: { badges: ["卡洛斯冠军"], event: { raid: { id: 1 } } } }), false, "团体战在跑 → 让路");
});

test("the tower row reports the real weekly state read from the save", () => {
  const api = weeklyApi();
  const row = (save, settings = {}) => weeklyApi({ settings }).weeklyRows(save, MONDAY)[0];

  // 本周还没有任何成绩：可以开跑。
  assert.equal(row({ adv: {} }).status, "weeklyTowerReady");

  // 本周有成绩、run 已经结束 → 报本周最高层。
  assert.equal(row({ adv: {}, tower: { best: { week: WEEK, floor: 37, ms: 1 } } }).status, "weeklyTowerBest");

  // 上周的成绩不算数（游戏 `best()` 只认本周）。
  assert.equal(row({ adv: {}, tower: { best: { week: "2026-12-07", floor: 99, ms: 1 } } }).status, "weeklyTowerReady");

  // 塔正在冒险页里跑（adv.tower 没有 kind）→ 报进行中 + 当前层。
  const running = row({ adv: { tower: { back: 12 } }, tower: { run: { week: WEEK, floor: 41 } } });
  assert.equal(running.status, "weeklyTowerRunning");

  // 糖果工厂也写 adv.tower，但它带 kind:"candy"，不能被当成塔在跑。
  assert.equal(row({ adv: { tower: { back: 12, kind: "candy" } }, tower: {} }).status, "weeklyTowerReady");

  // 记账：本周跳过 / 本周判定未解锁。
  assert.equal(row({ adv: {} }, { towerSkipWeek: WEEK }).status, "weeklyTowerSkipped");
  const lockedRow = row({ adv: {} }, { towerLockedWeek: WEEK });
  assert.equal(lockedRow.status, "weeklyTowerLocked");
  assert.equal(lockedRow.locked, true);
});

test("the tower week starts on UTC Monday, exactly like the game's weekKey", () => {
  const api = weeklyApi();
  // 2026-12-14 是周一。一周 = 周一 00:00 UTC 到周日 23:59:59。
  assert.equal(api.towerWeekKey(Date.UTC(2026, 11, 14, 0, 0, 0)), "2026-12-14");
  assert.equal(api.towerWeekKey(Date.UTC(2026, 11, 20, 23, 59, 59)), "2026-12-14", "周日晚上还属于这一周");
  assert.equal(api.towerWeekKey(Date.UTC(2026, 11, 13, 23, 59, 59)), "2026-12-07", "上一个周日属于上一周");
  assert.equal(api.towerWeekKey(Date.UTC(2026, 11, 21, 0, 0, 0)), "2026-12-21", "周一 00:00 准时换周");
  // 跨年：2027-01-01 是周五，往回退四天到 2026-12-28 周一。
  assert.equal(api.towerWeekKey(Date.UTC(2027, 0, 1, 12, 0, 0)), "2026-12-28");
});

test("a week that already has a result is not worth another run", () => {
  const api = weeklyApi({ settings: { autoTower: true } });
  const todo = (save) => api.towerTodoThisWeek(save, MONDAY);
  // 只有「首次过层」发奖励（cleared() 里 floor > best.floor 才发），所以有成绩就别重爬。
  assert.equal(todo({ adv: {} }), true, "nothing done yet → run it");
  assert.equal(todo({ adv: {}, tower: { best: { week: WEEK, floor: 20 } } }), false, "already has a result");
  assert.equal(todo({ adv: {}, tower: { best: { week: "2026-12-07", floor: 20 } } }), true, "last week's result does not count");
  assert.equal(todo({ adv: { tower: { back: 3 } }, tower: { run: { week: WEEK, floor: 5 } } }), false, "already running");
  assert.equal(todo({ adv: { tower: { back: 3, kind: "candy" } } }), true, "a candy run is not a tower run");
  assert.equal(todo({ adv: {}, tower: { run: { week: WEEK, floor: 5 } } }), true, "a paused run can be resumed");
});

test("only a champion step badge counts as finishing that league", () => {
  const api = weeklyApi();
  assert.equal(api.regionChampionDone({ adv: { badges: ["卡洛斯冠军"] } }, "kalos"), true);
  assert.equal(api.regionChampionDone({ adv: { badges: ["合众冠军"] } }, "kalos"), false, "别的地区的冠军不算");
  assert.equal(api.regionChampionDone({ adv: { badges: ["岩壁徽章"] } }, "kalos"), false, "道馆徽章不算通关联盟");
  assert.equal(api.regionChampionDone({ adv: {} }, "kalos"), false);
  assert.equal(api.regionChampionDone(null, "kalos"), false, "存档还没读到也不能炸");
  assert.equal(api.regionChampionDone({ adv: { badges: ["合众冠军"] } }, "unova"), true);
  // 游戏真实的冠军步骤是 kind:"gym" + champion:true，不是 kind:"champion"（261216 修掉恒 false 的坑）。
  assert.ok(CHAPTERS[1].steps.some((step) => step.kind === "gym" && step.champion),
    "the fixture must mirror the shipped champion step shape");
  // adv.unlocked 越过该地区最后一个联盟章，游戏 regionDone 同样算通关。
  assert.equal(api.regionChampionDone({ adv: { unlocked: 92 } }, "kalos"), true, "unlocked past the league counts too");
  assert.equal(api.regionChampionDone({ adv: { unlocked: 91 } }, "kalos"), false, "still sitting on the league chapter");
});

test("the events tab really renders the weekly card, and re-renders it", () => {
  assert.ok(template.includes('id="pca-weekly"'), "面板里要有容器");
  assert.ok(template.includes('t("weeklyTitle")'), "卡片标题走 i18n");
  assert.ok(template.includes("renderWeekly();"), "状态刷新时要重画（解锁状态会变）");
  const weekly = block("  function renderWeekly() {", "  function renderPanel(");
  assert.ok(weekly.includes('document.getElementById("pca-weekly")'), "画到那个容器里");
  assert.ok(weekly.includes("dataset.sig !== html"), "内容没变就别重排");
  assert.ok(weekly.includes("escapeHtml(row.label)"), "名字要转义");
});

test("the weekly panel itself never clicks — only towerAutoTick does", () => {
  const rows = block("  function weeklyRows(save", "  function renderWeekly() {");
  const render = block("  function renderWeekly() {", "  function renderPanel(");
  for (const forbidden of ["pacedClick(", "openGameScreen(", "dispatchEvent(", "exclusive(", "notifyUser(", "saveSettings("]) {
    assert.ok(!rows.includes(forbidden), `weeklyRows must not ${forbidden}`);
    assert.ok(!render.includes(forbidden), `renderWeekly must not ${forbidden}`);
  }
});

test("the two languages have every weekly label", () => {
  for (const key of ["weeklyTitle", "weeklyTower", "weeklyTowerCycle", "weeklyTowerNote", "weeklyBoss", "weeklyBossCycle", "weeklyBossNote", "weeklyLegend", "weeklyLegendCycle", "weeklyLegendLocked", "weeklyLegendOpen", "weeklyPending", "weeklyNote",
    "weeklyTowerLocked", "weeklyTowerReady", "weeklyTowerRunning", "weeklyTowerBest", "weeklyTowerSkipped",
    "autoTower", "autoTowerOn", "autoTowerNote", "autoSkipTower", "towerLocked", "towerWaitingRaid", "towerRunning", "towerBusy", "towerGaveUpWeek", "towerSkippedWeek", "towerShopTab"]) {
    const hits = template.split(`${key}:`).length - 1;
    assert.ok(hits >= 2, `${key} needs a zh and an en string`);
  }
});
