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
// 这一版只登记界面，所以这里测的是「面板里有没有这三行、锁没锁对」，不是谁来点它。
const CHAPTERS = [
  { index: 87, region: "kalos", steps: [{ kind: "gym", badge: "岩壁徽章" }] },
  { index: 91, region: "kalos", steps: [{ kind: "champion", badge: "卡洛斯冠军" }] },
  { index: 36, region: "unova", steps: [{ kind: "champion", badge: "合众冠军" }] },
];

function weeklyApi({ chapters = CHAPTERS } = {}) {
  return new Function(`
    const DATA = { chapters: arguments[0] };
    const t = (key) => key;
    ${block("  function regionChampionDone(save, region) {", "  function currentRegion(save) {")}
    ${block("  function weeklyRows(save) {", "  function renderWeekly() {")}
    return { weeklyRows, regionChampionDone };
  `)(chapters);
}

test("the weekly card lists the three activities the game shows", () => {
  const api = weeklyApi();
  const rows = api.weeklyRows({ adv: { badges: [] } });
  assert.deepEqual(rows.map((row) => row.key), ["tower", "worldboss", "legendraid"]);
  assert.deepEqual(rows.map((row) => row.label), ["weeklyTower", "weeklyBoss", "weeklyLegend"]);
  assert.deepEqual(rows.map((row) => row.cycle), ["weeklyTowerCycle", "weeklyBossCycle", "weeklyLegendCycle"]);
  // 前两项一律「待接入」—— 这一版故意不给它们任何状态推断。
  assert.equal(rows[0].status, "weeklyPending");
  assert.equal(rows[1].status, "weeklyPending");
});

test("the legendary super raid is shown as locked until the Kalos champion badge is in", () => {
  const api = weeklyApi();
  const locked = api.weeklyRows({ adv: { badges: ["岩壁徽章"] } });
  assert.equal(locked[2].locked, true);
  assert.equal(locked[2].status, "weeklyLegendLocked");

  const open = api.weeklyRows({ adv: { badges: ["岩壁徽章", "卡洛斯冠军"] } });
  assert.equal(open[2].locked, false);
  assert.equal(open[2].status, "weeklyLegendOpen");
});

test("only a champion step badge counts as finishing that league", () => {
  const api = weeklyApi();
  assert.equal(api.regionChampionDone({ adv: { badges: ["卡洛斯冠军"] } }, "kalos"), true);
  assert.equal(api.regionChampionDone({ adv: { badges: ["合众冠军"] } }, "kalos"), false, "别的地区的冠军不算");
  assert.equal(api.regionChampionDone({ adv: { badges: ["岩壁徽章"] } }, "kalos"), false, "道馆徽章不算通关联盟");
  assert.equal(api.regionChampionDone({ adv: {} }, "kalos"), false);
  assert.equal(api.regionChampionDone(null, "kalos"), false, "存档还没读到也不能炸");
  assert.equal(api.regionChampionDone({ adv: { badges: ["合众冠军"] } }, "unova"), true);
});

test("the events tab really renders the weekly card, and re-renders it", () => {
  assert.ok(template.includes('id="pca-weekly"'), "面板里要有容器");
  assert.ok(template.includes('t("weeklyTitle")'), "卡片标题走 i18n");
  assert.ok(template.includes("renderWeekly();"), "状态刷新时要重画（解锁状态会变）");
  const weekly = block("  function renderWeekly() {", "  function renderPanel(");
  assert.ok(weekly.includes('document.getElementById("pca-weekly")'), "画到那个容器里");
  assert.ok(weekly.includes("dataset.sig === html"), "内容没变就别重排");
  assert.ok(weekly.includes("escapeHtml(row.label)"), "名字要转义");
});

test("this pass is UI only — nothing in it clicks, navigates or fights", () => {
  const rows = block("  function weeklyRows(save) {", "  function renderWeekly() {");
  const render = block("  function renderWeekly() {", "  function renderPanel(");
  for (const forbidden of ["pacedClick(", "openGameScreen(", "dispatchEvent(", "exclusive(", "notifyUser(", "saveSettings("]) {
    assert.ok(!rows.includes(forbidden), `weeklyRows must not ${forbidden}`);
    assert.ok(!render.includes(forbidden), `renderWeekly must not ${forbidden}`);
  }
});

test("the two languages have every weekly label", () => {
  for (const key of ["weeklyTitle", "weeklyTower", "weeklyTowerCycle", "weeklyTowerNote", "weeklyBoss", "weeklyBossCycle", "weeklyBossNote", "weeklyLegend", "weeklyLegendCycle", "weeklyLegendLocked", "weeklyLegendOpen", "weeklyPending", "weeklyNote"]) {
    const hits = template.split(`${key}:`).length - 1;
    assert.ok(hits >= 2, `${key} needs a zh and an en string`);
  }
});
