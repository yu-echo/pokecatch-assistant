import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

// 活动页收成一张卡：清单五行（含团体战），每行自带开关；说明折在同一张卡里。
// 原来糖果/方块是两张独立卡片，团体战开关还留在推图页 —— 同一件事要翻三个页签。
test("the daily checklist carries every daily switch, including the raid", () => {
  const start = template.indexOf("  function dailyChecklist(save, { dryRun = false } = {}) {");
  assert.ok(start > 0, "dailyChecklist not found");
  const block = template.slice(start, template.indexOf("  function candyCandidates("));

  for (const key of ["pension", "candy", "bloc", "underground", "raid"]) {
    assert.ok(block.includes(`add("${key}",`), `${key} row missing from the checklist`);
  }
  for (const setting of ["autoPension", "autoCandy", "autoBloc", "autoUnderground", "prioritizeDailyRaid"]) {
    assert.ok(block.includes(`"${setting}"`), `${setting} is not bound to a checklist row`);
  }
  // 团体战的完成状态必须落盘：原来只有 runtime.dailyRaidCompletedDate，刷新即忘，
  // 清单会一直显示"还没打"。糖果/方块早就有 candyRunDay / blocRunDay。
  assert.ok(template.includes("settings.raidDoneDay = date;"), "raid completion must persist across reloads");
  assert.ok(template.includes('raidDoneDay: ""'), "and start empty");
  // 地下未解锁时开关照样可点，只是这一行说"未解锁" —— 别把它藏成禁用项。
  assert.ok(block.includes("settings.autoUnderground && ugUnlocked"), "underground keeps its unlock gate");
});

test("the activity tab is one card: checklist plus folded notes", () => {
  const start = template.indexOf('data-tabpanel="raid"');
  assert.ok(start > 0, "activity tabpanel not found");
  const block = template.slice(start, template.indexOf('data-tabpanel="diagnostics"'));

  assert.ok(block.includes('id="pca-daily-list"'), "the checklist is the whole point of this tab");
  assert.ok(block.includes("<details"), "the long notes fold into the same card");
  // 上一轮运行记录（data-auto-hint）不能因为合并而丢掉。
  for (const hint of ["pension", "candy", "bloc", "underground"]) {
    assert.ok(block.includes(`data-auto-hint="${hint}"`), `${hint} last-run line must survive the merge`);
  }
  // 糖果 / 方块不再各占一张卡，否则活动页又变回三张卡。
  assert.ok(!block.includes('<h4>${t("autoCandy")}</h4>'), "the candy card must be gone");
  assert.ok(!block.includes('<h4>${t("autoBloc")}</h4>'), "the bloc card must be gone");
  // 推图页不该再留着团体战开关。
  assert.ok(!template.includes('data-setting="prioritizeDailyRaid"'), "the raid switch moved out of the push tab");
  // 行内勾选后要立刻重算状态文字，不能停在旧状态。
  assert.ok(template.includes("DAILY_SETTING_KEYS.has(setting)"), "toggling a row must refresh the checklist");
  // 清单每行渲染自己的勾选框，而不是写死某个 setting。
  assert.ok(template.includes('data-setting="${row.setting}"'), "rows render their own switch");
});
