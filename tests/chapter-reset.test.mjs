import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

// 真机 2026-12-05 09:00：用户发现地图上明明有「重玩本章」/「重新开始」，
// 助手却要「转去邻章再转回来」——两次完整的地图交互只为重置一章。
// 游戏侧（app.79501d32e8.js）：
//   Ls(Je,le) → 在地图里、不在 zone/event/tower/league、且 Qe.chapter >= Je 时渲染
//               <button class="mp-restart" data-restart="Je">
//   restartChapter(t) → setChapter(t) 重建章节 + healTeam + save，然后回冒险页
// 所以人就在目标章时，一下点击就够。
test("resetting a chapter tries the game's own restart button before a transit chapter", () => {
  const fn = source.slice(
    source.indexOf("  async function resetChapter("),
    source.indexOf("  async function applyRecommendedTeam("),
  );
  assert.ok(fn.length > 0, "resetChapter not found");

  const restartAt = fn.indexOf("restart: true");
  // 神兽分支里也有一个 normalTransitChapter，所以取最后一次 —— 那才是兜底那条。
  const transitAt = fn.lastIndexOf("normalTransitChapter(save, plan)");
  assert.ok(restartAt > 0, "must try the native 重玩本章 first");
  assert.ok(transitAt > restartAt, "the transit chapter is only a fallback now");

  // 按钮只在「目标章 <= 当前章、且不在特殊界面」时才渲染，判据要跟游戏一致。
  assert.ok(fn.includes("plan.chapter <= save.adv.chapter"), "the game renders the button for any chapter at or behind us");
  for (const flag of ["!save.adv.zone", "!save.adv.event", "!save.adv.league", "!save.adv.tower"]) {
    assert.ok(fn.includes(flag), `the button is hidden while ${flag.slice(1)} is set`);
  }

  // 神兽那条线保持原样：徘徊神兽的章节会变，不能在这里顺手改。
  assert.ok(fn.indexOf("if (plan.roaming)") < restartAt, "roaming keeps the transit route");
});

// 老 switchChapter 一进门就「已经在目标章 → 直接返回」，于是 restart 永远点不到 ——
// resetChapter 只能退回中转，这正是用户看到的「每次都要去别的地图中转」。
test("switchChapter only short-circuits when it is not being asked to restart", () => {
  const fn = source.slice(
    source.indexOf("  async function switchChapter("),
    source.indexOf("  async function openChapterMap("),
  );
  assert.ok(fn.includes("if (!restart"), "the early return must not swallow a restart request");
  assert.ok(fn.includes('.mp-restart[data-restart="${chapterIndex}"]'), "must use the game's own restart button");
  // 早退那句仍然要在，只是多了 restart 条件 —— 否则每次切章都会白白多跑一趟地图。
  assert.ok(fn.includes("runtime.expectedChapter = null;\n      return initial.adv.chapter;"), "the plain short-circuit must stay");
});

// 「重玩本章」不是到处都有：目标章在前方（还没打到）时游戏根本不渲染这个按钮。
// 所以必须留一条能看懂的日志，区分「点了重玩」和「退回中转」。
test("both reset routes say which one was used", () => {
  assert.ok(source.includes("重玩本章："), "a native restart has to be visible in the log");
  assert.ok(source.includes("中转已完成，立即返回："), "the transit fallback keeps its own line");
});
