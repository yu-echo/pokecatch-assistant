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

// 真机症状（2026-12-02 21:30~21:41）：同一章模拟通过 → 失败 → 通过 → 失败 → 通过。
// 模拟没有随机数，晃的是候选；重排落到更差的局部解就把"已验证通过"的阵容丢掉。
// 修法：按章记账（落盘），重排没赢过它就沿用。下面是这条约定的守卫。
test("a chapter that already cleared keeps its lineup instead of regressing", () => {
  const apply = block("  async function applyRecommendedTeam(plan, reason) {", "  let syntheticPointerId");
  // 只在推图目标下记账：收集 / 神兽的目标不是"打通这一章"，别互相污染。
  assert.ok(apply.includes('String(runtime.target || "").startsWith("push:")'), "reuse must be scoped to the push target");
  // 候选没过时先回头看上次那套；赢了才替换。守的是这个 if 本身 ——
  // 把它短路掉（哪怕函数还留着）就等于回到 0.22.11 的"通过→失败→通过"。
  // 0.22.30 起这个 if 多了一个 `&& !plan.guide`：攻略阵容不是本地重排出来的，
  // 用旧账本把它顶掉就等于攻略功能白做（见 tests/guide-team.test.mjs）。
  assert.ok(apply.includes("if (pushChapter != null && !plan.guide) {\n      const incumbent = replayPushBest(pushChapter);"), "the incumbent is re-simulated before giving up");
  assert.ok(apply.includes("incumbentScore >= candidateScore"), "reuse only when the new plan is not better");
  assert.ok(apply.includes("plan.reused = true"), "the log must be able to say it was reused");
  // 记账必须发生在真的换了队之后（锁队 / 手动接管的路径直接 return 了）。
  const applyIndex = apply.indexOf("await configurePreset(4,");
  const rememberIndex = apply.indexOf("rememberPushBest(pushChapter, plan)");
  assert.ok(rememberIndex > applyIndex, "only a lineup that actually went out may be remembered");
  // 落盘，不然刷新一次又忘了 —— 真机 21:37 刷新之后立刻又开始重排。
  assert.ok(template.includes("pushBest: {}"), "pushBest must start as a persisted settings field");
  assert.ok(template.includes("settings.pushBest = { ...(settings.pushBest || {}) };"), "and be written through saveSettings");
  assert.ok(template.includes("saveSettings();\n  }\n\n  // 上次通过的那套现在还能不能过"), "rememberPushBest persists immediately");
});

// 行为级：候选阵容没过、账本里那套过了 → 必须沿用它并报"已应用"，而不是报"未应用"。
test("a failing candidate falls back to the lineup that already cleared", async () => {
  const source = [
    block("  function chapterSimulationScore(result) {", "  // ── 本章「已通过」的阵容"),
    block("  async function applyRecommendedTeam(plan, reason) {", "  let syntheticPointerId"),
  ].join("\n");

  const incumbentMons = [{ uid: 1, id: 101 }, { uid: 2, id: 102 }];
  const incumbentSimulation = { clear: true, remainingHp: 0.77, completed: 5, total: 5, failedAt: null };

  const api = new Function(`
    const calls = { applied: null, logs: [] };
    const runtime = { target: "push:60", targetPlan: { chapter: 60 }, teamStatus: "未生成", teamPlan: null, userTeamOverride: false, lastTeamSignature: "" };
    const settings = { lockTeam5: false, pushBest: {} };
    const species = (id) => ({ n: "mon" + id });
    const log = (message) => calls.logs.push(message);
    const renderStatus = () => {};
    const recordDebugDecision = () => {};
    const fifthTeamSignature = () => "";
    const configurePreset = async (slot, uids) => { calls.applied = uids; };
    const readSave = () => ({ adv: { chapter: 60 }, mons: [] });
    // 0.22.15：日志级别由「队里还有没有能练的」决定，这里不测那条，给个能练的。
    const teamBelowCap = () => ({ cap: 100, size: 1, below: 1 });
    const rememberPushBest = () => {};
    const replayPushBest = () => ({ mons: ${JSON.stringify(incumbentMons)}, simulation: ${JSON.stringify(incumbentSimulation)} });
    ${source}
    return { applyRecommendedTeam, runtime, calls };
  `)();

  const plan = {
    mons: [{ uid: 9, id: 900 }],
    details: [{ uid: 9, id: 900, name: "候选" }],
    simulation: { clear: false, remainingHp: 0, completed: 3, total: 5, failedAt: "trainer" },
  };
  await api.applyRecommendedTeam(plan, "四天王");

  assert.deepEqual(plan.mons.map((mon) => mon.uid), [1, 2], "候选没过就该换回上次通过的那套");
  assert.equal(plan.reused, true);
  assert.match(api.runtime.teamStatus, /^已应用/, "状态必须是已应用，而不是未应用");
  assert.deepEqual(api.calls.applied, [1, 2], "而且要真的把它配到第五队上");
  assert.ok(api.calls.logs.some((line) => line.includes("沿用上次通过整章校验的阵容")), "日志要说清是沿用，不是重新通过");
});

test("the remembered lineup is re-simulated, never trusted blind", () => {
  const replay = block("  function replayPushBest(chapterIndex) {", "  function removeClearlyDominatedCandidates");
  // 队员被放生 / 交换掉就作废，不能拿着 uid 硬套。
  assert.ok(replay.includes("mons.length !== record.uids.length"), "a lineup whose members are gone must be dropped");
  assert.ok(replay.includes("forgetPushBest(chapterIndex);"), "and forgotten");
  // 判据是现在的模拟，不是记忆里的旧结论。
  assert.ok(replay.includes("const simulation = simulateChapterTeam(save, mons, chapterIndex);"), "the record is verified by a fresh simulation");
  assert.ok(replay.includes("if (!simulation.clear) return null;"), "a record that no longer clears must not be reused");
  assert.ok(!template.includes("record.score >"), "the stored score must not replace the simulation");
});

test("a stale record is called out instead of pretending the team changed", () => {
  const tick = block("  async function pushTick(save) {", "  async function collectionUnlockTick");
  // 走到"未应用"说明连上次通过的那套也不过关了 —— 日志要说清楚，
  // 否则用户会以为是助手又把验证过的队伍丢了。
  assert.ok(tick.includes('pushBestRecord(frontier) ? "；上次通过过的那套现在也过不了"'), "the dead-end log must mention the retired record");
});

// 地下通道：用户原话"不要一直去看，等结束了再去，除非一小时都没结束再主动去看"。
// 原来 buy 为真就每轮切一次页面（碎片不够买不成会一直切），这是他看到的现象。
test("the underground is only opened when there is something to do", () => {
  const work = block("  function ugAutoWork(save, { dryRun = false } = {}) {", "  async function ugDispatchBay");
  assert.ok(work.includes("running: slots.length"), "the decision needs to know how many runs are in flight");
  assert.ok(work.includes("ugWatchDecision"), "opening the page goes through one decision function");
  assert.ok(work.includes("const UG_QUIET_MS = 60 * 60 * 1000;"), "one hour of quiet before looking again");

  const tick = block("  async function undergroundAutoTick(save) {", "  async function restoreAdventure");
  assert.ok(tick.includes("if (!decision.look) return false;"), "the tick must obey the decision");
  assert.ok(!tick.includes("!work.buy) return false"), "buying a bay alone must not open the page any more");
  assert.ok(tick.includes("runtime.ugLastLookAt = Date.now();"), "record when the page was really opened");
  // 全都在跑、又没到一小时：什么都不做。
  assert.ok(tick.includes('if (decision.reason === "stale") log("地下通道：一小时没有结果，去看一眼");'), "the hourly forced look is explicit");
});

test("underground decisions behave", () => {
  const source = block("  const UG_QUIET_MS = 60 * 60 * 1000;", "  async function ugDispatchBay");
  const api = new Function(`${source}\nreturn { ugWatchDecision, UG_QUIET_MS };`)();
  const now = 1_700_000_000_000;
  const hour = 60 * 60 * 1000;

  // 有趟跑完了：马上去收。
  assert.deepEqual(api.ugWatchDecision({ ready: 1, dispatch: false, running: 3 }, now, now - 1000), { look: true, reason: "ready" });
  // 有空槽还有次数：去派。
  assert.deepEqual(api.ugWatchDecision({ ready: 0, dispatch: true, running: 1 }, now, now - 1000), { look: true, reason: "dispatch" });
  // 全在跑、刚看过：不看。
  assert.deepEqual(api.ugWatchDecision({ ready: 0, dispatch: false, running: 3 }, now, now - 5 * 60 * 1000), { look: false, reason: "wait" });
  // 全在跑、但一小时没结果了：去看一眼。
  assert.deepEqual(api.ugWatchDecision({ ready: 0, dispatch: false, running: 3 }, now, now - hour), { look: true, reason: "stale" });
  // 槽位空了、次数也没了：没什么可看。
  assert.deepEqual(api.ugWatchDecision({ ready: 0, dispatch: false, running: 0 }, now, 0), { look: false, reason: "wait" });
  // 没解锁。
  assert.deepEqual(api.ugWatchDecision(null, now, 0), { look: false, reason: "locked" });
});

// 诊断页：日志是主体，工具按钮挤在日志卡的标题行，自检结果收在下面的折叠块里。
test("the diagnostics tab leads with a tall log pane", () => {
  const panel = block('data-tabpanel="diagnostics"', 'const host = document.querySelector(".topbar .tb-sep");');
  const logIndex = panel.indexOf('id="pca-log"');
  const foldIndex = panel.indexOf('id="pca-selfcheck-box"');
  assert.ok(logIndex > 0 && foldIndex > 0, "日志和自检折叠块都要在");
  assert.ok(logIndex < foldIndex, "the log comes first — it is what people actually read");
  assert.ok(panel.includes('class="pca-card pca-log-card"'), "the log card carries its own sizing class");
  assert.ok(panel.includes('class="pca-tools"'), "工具按钮挤在标题行，不单占一片");
  for (const act of ["copydiag", "selfcheck", "selfcheck-copy"]) {
    assert.ok(panel.includes(`data-act="${act}"`), `${act} 按钮必须还在`);
  }
  // 瘦身之后这几张卡不许回潮
  for (const gone of ['t("notifications")', 't("debugMode")', 't("projectLinks")', "pca-diag-more\" open"]) {
    assert.equal(panel.includes(gone), false, `${gone} 不该再出现在诊断页`);
  }
  assert.ok(template.includes(".pca-log-card .pca-log{max-height:min(56vh,440px)"), "the log pane is tall");
  assert.ok(template.includes("runtime.logs.slice(0, LOG_RENDER_LINES)"), "and shows more than 25 lines");
  assert.ok(template.includes("const LOG_RENDER_LINES = 200"), "面板画最近 200 条（原来是 60）");
});
