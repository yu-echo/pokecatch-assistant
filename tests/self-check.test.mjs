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

const DAY = "2026-12-04";

// 自检的用处是「没有控制台的浏览器里也能拿到运行快照」（WorkBuddy 内置浏览器
// 禁 DevTools、装不了扩展，2026-12-04 实测）。所以它必须**只读** ——
// 一旦它顺手改了记账，排查动作本身就成了新的故障源。
test("the self-check never changes state while reporting", () => {
  const report = block("  function selfCheckReport() {", "  function renderSelfCheck() {");
  for (const forbidden of ["saveSettings(", "pacedClick(", "dispatchEvent(", "notifyUser(", "localStorage.setItem"]) {
    assert.ok(!report.includes(forbidden), `self-check must not call ${forbidden}`);
  }
  // 而且不能有第二处点击派发 —— 全文件的点击只允许留在 pacedClick 里。
  assert.equal((template.match(/\.click\(\)/g) || []).length, 1, "the single-click invariant still holds");
});

test("the self-check covers every section a stuck report needs", () => {
  const report = block("  function selfCheckReport() {", "  function renderSelfCheck() {");
  for (const section of ["页面", "推图进度", "任务", "第五队", "每日任务", "地下通道", "当日记账", "最近日志"]) {
    assert.ok(report.includes(`section("${section}")`), `missing section ${section}`);
  }
  // 三个最常出问题的判据要在里面：卡住多久、是否离开战斗页、过场层能不能点。
  assert.ok(report.includes("adventureStalled(save)"), "the stall verdict must be part of the report");
  assert.ok(report.includes("adventureAway()"), "being on another screen must be part of the report");
  assert.ok(report.includes("selfCheckFx()"), "the cutscene layer must be part of the report");
  // 日志尾巴：卡住时最有用的往往是最后几条。
  assert.ok(report.includes("runtime.logs.slice(0, SELF_CHECK_LOG_LINES)"), "the log tail must be included");
});

test("the self-check is reachable from the diagnostics tab and can be copied", () => {
  assert.ok(template.includes('data-act="selfcheck"'), "a run button must exist");
  assert.ok(template.includes('data-act="selfcheck-copy"'), "a copy button must exist");
  assert.ok(template.includes('id="pca-selfcheck"'), "the output container must exist");
  assert.ok(template.includes('else if (action === "selfcheck") {\n        renderSelfCheck();'), "the button must render the report");
  // 报告留在 runtime 里，复制时不用重算（重算会拿到一个和屏幕上不一致的新快照）。
  assert.ok(template.includes("const text = runtime.selfCheck || renderSelfCheck();"), "copy reuses the rendered report");
});

// dryRun 是自检能保持只读的前提：地下计数每天允许校正一次，那一步会写 settings。
// 自检顺手把它用掉，等于把当天的校正额度偷走了。
test("a dry underground probe leaves today's bookkeeping alone", () => {
  const calls = { logs: [], saves: 0 };
  const settings = { ugSentCount: 8, ugSentDay: DAY, ugSentFixDay: "" };
  const factory = new Function(
    "settings", "saveSettings", "log", "ugState", "ugPerDay", "ugSentToday", "ugSelfSent",
    "ugParisDay", "ugSlotCap", "ugSlotProgress", "ugSlotBuyLeft", "UG", "ugGeodesPending",
    `${block("  function ugAutoWork(save, { dryRun = false } = {}) {", "  // 什么时候值得打开地下通道页面")}
     return ugAutoWork;`,
  );
  const ugAutoWork = factory(
    settings,
    () => { calls.saves += 1; },
    (message) => calls.logs.push(message),
    () => ({ day: DAY, sent: 0, best: 0, slots: [] }),
    () => 8,
    () => 0,
    () => (settings.ugSentDay === DAY ? Number(settings.ugSentCount) : 0),
    () => DAY,
    () => 1,
    (slot) => ({ done: Boolean(slot?.done) }),
    () => false,
    { openBadge: "Forêt" },
    () => 0,
  );
  const save = { adv: { badges: ["Forêt"] } };

  const dry = ugAutoWork(save, { dryRun: true });
  assert.equal(dry.left, 0, "a dry probe must not pretend the correction happened");
  assert.equal(settings.ugSentCount, 8, "a dry probe must not rewrite the counter");
  assert.equal(settings.ugSentFixDay, "", "a dry probe must not consume the daily correction");
  assert.equal(calls.saves, 0, "a dry probe must not persist settings");
  assert.equal(calls.logs.length, 0, "a dry probe must stay out of the log");

  const real = ugAutoWork(save);
  assert.equal(real.left, 8, "the real pass still corrects against what the game says");
  assert.equal(settings.ugSentCount, 0);
  assert.equal(settings.ugSentFixDay, DAY);
  assert.equal(calls.logs.length, 1);
});

test("the daily checklist passes dryRun through to the underground probe", () => {
  assert.ok(template.includes("function dailyChecklist(save, { dryRun = false } = {}) {"), "the checklist must accept dryRun");
  assert.ok(template.includes("const work = ugAutoWork(save, { dryRun });"), "and forward it");
  // 自检自己必须走 dryRun 那条路。
  assert.ok(template.includes("dailyChecklist(save, { dryRun: true })"), "the self-check asks for a dry checklist");
});

// adv.deaths 不是数字，是按章节编号索引的计数表（2026-12-05 实测：
// {0:6, 1:13, …, 68:40}）。直接 String() 会打印 [object Object]。
test("the defeat counter reads the per-chapter table, not a bare number", () => {
  const factory = new Function(
    `${block("  function selfCheckDeaths(adv) {", "  function selfCheckReport() {")}
     return selfCheckDeaths;`,
  );
  const selfCheckDeaths = factory();

  const table = { 0: 6, 3: 14, 68: 40, 69: 2 };
  assert.equal(selfCheckDeaths({ chapter: 68, deaths: table }), "本章 40 · 累计 62");
  assert.equal(selfCheckDeaths({ chapter: 5, deaths: table }), "本章 0 · 累计 62", "a chapter with no entry reads as zero");
  assert.equal(selfCheckDeaths({ chapter: 68 }), "0", "a save with no table still reports something");
  assert.equal(selfCheckDeaths({ chapter: 3, deaths: 7 }), "7", "a plain number is passed through");
  assert.ok(!String(selfCheckDeaths({ chapter: 68, deaths: table })).includes("[object"), "never print [object Object]");
});

// 上面那条只管函数本身。报告里还得**真的调用它** —— 否则函数写得再对，
// 报告仍可能绕过它去 String(adv.deaths)，照样打印 [object Object]。
test("the report actually calls the defeat formatter", () => {
  const report = block("  function selfCheckReport() {", "  function renderSelfCheck() {");
  assert.ok(report.includes('put("战败次数", selfCheckDeaths(adv))'), "the report must route through selfCheckDeaths");
  assert.ok(!report.includes("String(adv.deaths"), "the report must not stringify the raw table");
});
