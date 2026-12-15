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

const DAY = "2026-12-07";

// 每日优先是纯决策：喂一份 settings + 一份存档就能跑，不需要真实 DOM。
function loadHold({ settings = {}, runtime = {} } = {}) {
  const source = `
    const settings = ${JSON.stringify(settings)};
    const runtime = ${JSON.stringify(runtime)};
    const logs = [];
    const ugParisDay = () => "${DAY}";
    const t = (key) => key;
    const log = (message, level) => logs.push({ message, level: level || "info" });
    const renderStatus = () => {};
    const regionChampionDone = () => false;
    ${block("  // 每天能跑几趟", "  // 糖果工厂：一天一趟")}
    ${block("  // ── 每日优先：糖果 / 团体战 / 方块 挡在推图·收集前面", "  async function manageDailyAuto(save) {")}
    return { dailyTodoToday, dailyHoldTick, releaseDailyHold, runtime, settings, logs,
      DAILY_HOLD_LIMIT, DAILY_BATTLE_LIMIT, DAILY_HOLD_RETRIES };
  `;
  return new Function(source)();
}

const pendingSave = (extra = {}) => ({
  adv: {},
  candy: { played: null, run: null },
  ...extra,
});

function ready(overrides = {}, runtime = {}) {
  return loadHold({
    settings: { autoCandy: true, autoBloc: true, prioritizeDailyRaid: true, ...overrides },
    runtime: { mode: "push", paused: false, error: null, tabYield: null, dailyHoldRetries: 0, ...runtime },
  });
}

// 用户原话：「每日糖果工厂，每日团体站，每日宝可方块都要优先跑，脚本启动的，
// 优先完成这些每日再执行目标比如推图，收集等等」。
// 0.22.39 之前这三件只在 idle 分支里排队，推图一跑就整天轮不到。
test("starting the story pushes the dailies to the front instead of starving them", () => {
  const api = ready();
  assert.deepEqual(api.dailyTodoToday(pendingSave()), ["candy", "raid", "bloc"],
    "all three dailies are pending at the start of the day");
  assert.equal(api.dailyHoldTick(pendingSave()), true, "the hold arms and the goal steps aside");
  assert.equal(api.runtime.dailyHold, true);
  assert.ok(api.logs.some((item) => item.message.includes("每日任务先做完")), "and it says so");
  assert.deepEqual(api.runtime.dailyHoldLeft, ["candy", "raid", "bloc"]);
  // 每日做完了才轮到推图；这条日志是用户判断"脚本为什么不推图"的唯一线索。
  const done = pendingSave({
    candy: { played: DAY, run: null },
  });
  api.settings.raidDoneDay = DAY;
  api.settings.blocRunDay = DAY;
  assert.deepEqual(api.dailyTodoToday(done), [], "nothing left once every daily is recorded");
  assert.equal(api.dailyHoldTick(done), false, "the goal gets the screen back");
  assert.equal(api.runtime.dailyHold, false);
  assert.ok(api.logs.some((item) => item.message.includes("都处理完了")), "and the release is logged");
});

test("the hold never arms while idle, paused, or already armed today", () => {
  const idle = ready({}, { mode: "idle" });
  assert.equal(idle.dailyHoldTick(pendingSave()), false, "an idle script does not need a hold");
  const paused = ready({}, { paused: true });
  assert.equal(paused.dailyHoldTick(pendingSave()), false, "a paused task must not start dailies");
  const yielded = ready({}, { tabYield: "other-tab" });
  assert.equal(yielded.dailyHoldTick(pendingSave()), false, "a yielded page must not touch anything");

  const done = ready({}, { dailyHoldBypassDay: DAY });
  assert.equal(done.dailyHoldTick(pendingSave()), false, "a day that already gave up stays off");
});

// 跳过 / 未解锁 / 入口退避都不算挡路，否则一个打不开的页面就能把推图冻死。
test("only dailies we can actually do are allowed to block the goal", () => {
  const api = ready();
  api.settings.candySkipDay = DAY;
  api.settings.blocLockedDay = DAY;
  api.runtime.dailyRaidRetryAt = Date.now() + 5 * 60_000;
  assert.deepEqual(api.dailyTodoToday(pendingSave()), [],
    "skipped, locked and deferred dailies must not block the main task");

  // 团体战退避过期后重新算作待办。
  const later = ready();
  later.settings.candySkipDay = DAY;
  later.settings.blocRunDay = DAY;
  later.runtime.dailyRaidRetryAt = Date.now() - 1;
  assert.deepEqual(later.dailyTodoToday(pendingSave()), ["raid"]);

  // 糖果那一趟还在跑（存档里 run 没清）：那趟占的就是冒险屏，推图也跑不动，照样算没做完。
  const running = ready({ prioritizeDailyRaid: false }, {});
  running.settings.raidDoneDay = DAY;
  running.settings.blocRunDay = DAY;
  assert.deepEqual(running.dailyTodoToday(pendingSave({ candy: { played: DAY, run: { floor: 41 } } })), ["candy"],
    "an unfinished candy run still occupies the adventure screen");
});

test("the hold lets go after an hour instead of freezing the story all day", () => {
  const api = ready({ autoBloc: false, prioritizeDailyRaid: false });
  const save = pendingSave();
  assert.equal(api.dailyHoldTick(save), true);
  api.runtime.dailyHoldFrom = Date.now() - (api.DAILY_HOLD_LIMIT + 1_000);
  assert.equal(api.dailyHoldTick(save), false, "the hour cap releases the goal");
  assert.equal(api.runtime.dailyHoldBypassDay, DAY, "and the day is marked so it cannot re-arm");
  assert.ok(api.logs.some((item) => item.level === "error" && item.message.includes("一个小时")), "with an explanation");
  assert.equal(api.dailyHoldTick(save), false, "second call in the same day stays released");
});

// 推图停手之后这一场该自然结束。若游戏自己在连场，挡着就等于把推图冻死。
test("a battle that never ends releases the hold and retries later", () => {
  const api = ready({ autoBloc: false, prioritizeDailyRaid: false });
  api.runtime.dailyHoldBypassAt = 0;
  assert.equal(api.dailyHoldTick(pendingSave()), true);
  api.runtime.dailyHoldBattleAt = Date.now() - (api.DAILY_BATTLE_LIMIT + 1_000);
  assert.equal(api.dailyHoldTick(pendingSave({ adv: { battle: true } })), false, "the battle valve opens");
  assert.equal(api.runtime.dailyHold, false);
  assert.ok(api.runtime.dailyHoldBypassAt > Date.now(), "but it comes back twenty minutes later");
  assert.equal(api.dailyHoldTick(pendingSave()), false, "not within the retry window");
  assert.ok(api.logs.some((item) => item.level === "error" && item.message.includes("战斗一直不停")));

  // 每天最多三次：数满了当天就彻底放开，别让推图在"挡一下 / 让一下"之间反复抽。
  for (let i = 0; i < api.DAILY_HOLD_RETRIES; i += 1) {
    api.runtime.dailyHoldBypassAt = 0;
    api.runtime.dailyHoldBypassDay = "";
    assert.equal(api.dailyHoldTick(pendingSave()), true, `retry ${i + 1} arms again`);
    api.runtime.dailyHoldBattleAt = Date.now() - (api.DAILY_BATTLE_LIMIT + 1_000);
    api.dailyHoldTick(pendingSave({ adv: { battle: true } }));
  }
  assert.equal(api.runtime.dailyHoldBypassDay, DAY, "after enough retries the day is given up");
  api.runtime.dailyHoldBypassAt = 0;
  assert.equal(api.dailyHoldTick(pendingSave()), false, "no more holds that day");
});

test("the main loop steps aside for the hold before it drives the goal", () => {
  const tick = template.slice(template.indexOf("  async function tick() {"), template.indexOf("  function startMode(mode) {"));
  const holdAt = tick.indexOf("if (runtime.dailyHold) {");
  const pushAt = tick.indexOf('if (runtime.mode === "push") await pushTick(current);');
  const raidAt = tick.indexOf("await prioritizeDailyRaid(save)");
  assert.ok(holdAt > 0, "the loop must know about the hold");
  assert.ok(pushAt > holdAt, "the goal runs only after the hold is gone");
  assert.ok(raidAt > 0 && raidAt < holdAt, "the daily raid is still reachable while the hold is on");
  // 每日优先期间不能把页面从糖果 / 团体战页拽回冒险页。
  assert.ok(tick.indexOf("if (strandedAdventure(current)) {") > holdAt,
    "page-drift recovery must not steal the daily pages");

  const manage = template.slice(template.indexOf("  async function manageDailyAuto(save) {"), template.indexOf("  function renderDailyList()"));
  assert.ok(manage.includes("const hold = dailyHoldTick(save);"), "the scheduler asks the hold every tick");
  assert.ok(manage.indexOf("dailyHoldTick(save)") < manage.indexOf('t("autoSkipBusy")'),
    "and asks before it decides the goal is busy");
});

// 糖果跑到一半被记成「今天跳过」的老坑：candyAutoTick 认出 watching 时返回 false，
// autoRun 会把它当成"没认出页面状态"，三个 tick 就把当天关了。
test("a candy run in flight is never counted as an unrecognised page", () => {
  const manage = template.slice(template.indexOf("  async function manageDailyAuto(save) {"), template.indexOf("  function renderDailyList()"));
  const guardAt = manage.indexOf("if (candyOn && save?.candy?.run) {");
  const candyAt = manage.indexOf('autoRun("candy"');
  assert.ok(guardAt > 0, "an in-flight candy run must be short-circuited");
  assert.ok(candyAt > guardAt, "before the tick is handed to autoRun");
  assert.ok(manage.slice(guardAt, candyAt).includes("return true"), "and it holds the tick instead of failing");
});

// 用户报的：「同时开每日团体和糖果，团体还没打完就打开糖果了」。
// 糖果工厂、宝可方块、每日团体战用的是**同一块冒险屏**，谁先进去谁被顶掉 ——
// 所以必须排队：raid 在跑时糖果等，糖果在跑时 raid 等。反过来那一半也得管住。
test("the candy run and the daily raid never fight over the adventure screen", () => {
  const manage = template.slice(template.indexOf("  async function manageDailyAuto(save) {"), template.indexOf("  function renderDailyList()"));
  const raidGuardAt = manage.indexOf("if (save?.adv?.event?.raid) {");
  const candyAt = manage.indexOf('autoRun("candy"');
  const blocAt = manage.indexOf('autoRun("bloc"');
  assert.ok(raidGuardAt > 0, "an in-flight raid must hold the candy back");
  assert.ok(candyAt > raidGuardAt && blocAt > raidGuardAt, "and hold it before candy or bloc takes the screen");
  const guard = manage.slice(raidGuardAt, candyAt);
  assert.ok(guard.includes('t("dailyCandyWaitingRaid")'), "the panel has to say what it is waiting for");
  assert.ok(guard.includes("return autoSkip("), "and it is a skip, not a failure (autoRun would strike it out)");
  // 只拦 raid。`adv.event` 一刀切曾经把整天的自动化饿死（见 dailyTodoToday 上的注释）。
  assert.equal(/save\?\.adv\?\.event\)\s*\{/.test(manage), false, "other events must still let the dailies through");

  const raid = template.slice(template.indexOf("  async function prioritizeDailyRaid(save) {"), template.indexOf("  function leagueChapters("));
  const candyGuardAt = raid.indexOf('save?.adv?.tower?.kind === "candy"');
  const exclusiveAt = raid.indexOf("return exclusive(");
  assert.ok(candyGuardAt > 0, "a candy run in flight must hold the raid back");
  assert.ok(candyGuardAt < exclusiveAt, "before the raid page is opened");
  assert.ok(raid.slice(candyGuardAt, exclusiveAt).includes("return true"), "and it holds the tick instead of opening the raid page");

  // 面板两行都要说清楚在等谁
  const list = template.slice(template.indexOf("function dailyChecklist(save"), template.indexOf("function renderDailyList()"));
  assert.ok(list.includes('t("dailyCandyWaitingRaid")') && list.includes('t("dailyRaidWaitingCandy")'));
});
