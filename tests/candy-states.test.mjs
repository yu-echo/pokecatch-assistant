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

// 真机（2026-12-03 12:23）：糖果工厂停在第 58 层，按钮是「继续挑战」，助手在旁边闲着。
// 根因：0.22.12 只认「开始挑战」，点完就把 candyRunDay 记成今天做完，之后再也不进这个页面。
// 261216：新包把「Nouveau run dans …」也挂到了标题栏（非 played 状态页面上也有 [data-cr-timer]），
// 旧判据只看整个 root 的 [data-cr-timer]，禁用按钮的 team / day / locked 全被认成「今天打完了」。
test("candy factory recognises the resume button, not just start", () => {
  const source = block("  function candyPageState(", "  // 每天能跑几趟");
  const api = new Function(`const CANDY = { root: "#candy-root", go: "[data-cr-go]" };\n${source}\nreturn candyPageState;`)();

  const el = (props = {}) => ({ disabled: false, ...props });
  const rootWith = (parts) => ({
    querySelector: (selector) => parts[selector] ?? null,
  });

  // 「继续挑战」= data-cr-go + data-cr-stop（和开始挑战共用 go，只能靠 stop 区分）
  assert.equal(api(rootWith({ "[data-cr-go]": el(), "[data-cr-stop]": el() })), "resume");
  // 还没开跑：只有 go
  assert.equal(api(rootWith({ "[data-cr-go]": el() })), "start");
  // 正在冒险页里跑：只有 follow
  assert.equal(api(rootWith({ "[data-cr-follow]": el() })), "watching");
  // 今天打完：没有 data-cr-go，禁用的 .mp-go 按钮里挂着倒计时
  assert.equal(api(rootWith({ ".mp-go [data-cr-timer]": el() })), "played");
  // 新包非 played 状态：禁用 go + 标题栏也有 [data-cr-timer]，但不能算打完
  assert.equal(api(rootWith({
    "[data-cr-go]": el({ disabled: true }), ".cr-team": el(), ".cr-type": el(), "[data-cr-timer]": el(),
  })), "team", "禁用按钮 + 队伍面板 + 今日属性 = 还没配队");
  assert.equal(api(rootWith({
    "[data-cr-go]": el({ disabled: true }), ".cr-team": el(), "[data-cr-timer]": el(),
  })), "day", "禁用按钮 + 队伍面板、没有今日属性 = 云端日计划还没到");
  assert.equal(api(rootWith({
    "[data-cr-go]": el({ disabled: true }), "[data-cr-timer]": el(),
  })), "locked", "禁用按钮 + 没有队伍面板 = 丰缘联盟没通关");
  assert.equal(api(rootWith({})), "unknown");
  assert.equal(api(null), "missing");
});

test("the candy tick keeps resuming instead of calling it a day", () => {
  const tick = block("  async function candyAutoTick() {", "  // 宝可方块：有首领时游戏自己的「优化」按钮就在面板里");
  // 不再用 candyRunDay 冒充"今天做完了"。
  assert.ok(!tick.includes("const started = settings.candyRunDay"), "the old one-shot guard must be gone");
  // 只有页面确认过打完（倒计时）且存档没否定，或当天已放弃，才彻底不碰。
  assert.ok(tick.includes("settings.candyPlayedDay === day && candyFinishedToday(save)"), "only a finished or skipped day is off limits");
  assert.ok(tick.includes("settings.candySkipDay === day"), "a skipped day is off limits");
  // 存档说跑满也要开页面确认：新包云端可以重掷当天的糖果（day 带 reset）。
  assert.ok(tick.indexOf("await gotoRaidPage(CANDY.tab") > 0, "the page is always checked before calling it done");
  assert.ok(tick.includes('if (state === "played") {'), "played is only recorded after the page says so");
  // 禁用按钮的 day / team / locked 分开办：day 不记失败，locked 记当天未解锁，team 走配队。
  assert.ok(tick.includes('if (last === "day") {') && tick.includes("return false;"), "a missing cloud day plan is not a failure");
  assert.ok(tick.includes('if (state === "locked") {') && tick.includes("settings.candyLockedDay = day;"), "the Hoenn lock is remembered for the day");
  // 「继续挑战」必须真的点，并且记账。守的是这个分支本身 —— 把它短路掉
  // （比如 && false）就等于回到"点了也不往前走"，测试要能抓到。
  assert.ok(tick.includes('if (state === "resume") {'), "the resume branch must actually run");
  assert.ok(tick.includes('"继续挑战"'), "the resume button is clicked");
  assert.ok(tick.includes("runtime.candyResumes"), "and resume clicks are counted");
  assert.ok(tick.includes("CANDY.resumeLimit"), "with a cap so a dead run cannot loop forever");
  // 点了上限次还在原地 = 卡住 → 记当天跳过。
  assert.ok(tick.includes("settings.candySkipDay = day;"), "giving up is remembered for the day");
  const limitIndex = tick.indexOf("runtime.candyResumes > CANDY.resumeLimit");
  const clickIndex = tick.indexOf('await pacedClick(document.querySelector(`${CANDY.root} ${CANDY.go}`), "继续挑战")');
  assert.ok(limitIndex > 0 && clickIndex > limitIndex, "the cap is checked before the click");
});

test("the daily checklist reads candy completion from the save", () => {
  const checklist = block("  function dailyChecklist(save, { dryRun = false } = {}) {", "  // 糖果工厂唯一的「推荐」来源");
  assert.ok(checklist.includes("candyFinishedToday(save)"), "完成判据必须来自存档 / 页面确认，而不是今天开过跑");
  assert.ok(checklist.includes("settings.candySkipDay === day"), "老的两条判据保留");
  assert.ok(checklist.includes('t("dailyCandyRunning")'), "an unfinished run shows as in progress");
  assert.ok(checklist.includes('t("dailyCandySkipped")'), "and a skipped day says so");
  assert.ok(checklist.includes('t("dailyCandyOneLeft")'), "卡洛斯后第 1 趟跑完要说还剩一趟");
  assert.ok(checklist.includes('t("candyLocked")'), "丰缘没通关时说未解锁");
  // 进行中 = 存档里真有 run，而不是"我们今天开过跑"。
  assert.ok(checklist.includes("save?.candy?.run") && checklist.includes('? t("dailyCandyRunning")'), "running comes from the save");
  // 推图 / 收集在跑时糖果是让路的：那一行必须自己说出原因，
  // 不能只写「今天还没跑」让人干等（真机 2026-12-05 用户就是被这句骗了）。
  // 0.22.40 起脚本一启动就先做每日，那时候不算让路 —— 所以要排除 dailyHold。
  assert.ok(checklist.includes('const candyBusy = runtime.mode !== "idle" && !runtime.dailyHold;'), "the checklist knows when auto tasks are busy");
  assert.ok(checklist.includes('candyBusy ? t("dailyCandyWaitingBusy")'), "and says why candy is waiting");
  // 进行中 / 跳过 / 让路中 / 待办 / 还有一趟 / 未解锁 文案都要有中文和英文。
  for (const key of ["dailyCandyRunning", "dailyCandySkipped", "dailyCandyWaitingBusy", "dailyCandyOneLeft", "candyLocked"]) {
    assert.equal(template.split(`${key}:`).length - 1, 2, `${key} needs both zh and en`);
  }
});

// 真机 2026-12-04 12:56：游戏上写着「今天的挑战已完成 20/25 · 18 小时 03 分后可开始新挑战」，
// 面板却还说「糖果工厂 进行中，会接着点继续挑战」。
// 根因：推图期间糖果是让路的（0.22.8），我们根本没去看过糖果页，`candyPlayedDay` 记不上。
// 存档里其实一直有答案：游戏 `E().played` 记的是开跑那天的日期键，`run` 为空 = 这趟结束了。
// 261216：新包还加了 `runs`（今天已开几趟）和 `MORE:["kalos"]`（卡洛斯通关后每天两趟）——
// 只认 played===今天 会把第 1 趟跑完当成「今天跑完了」，那是用户截图里「没打就显示打完了」的来源之一。
test("candy completion is read from the save, not from having visited the page", () => {
  const source = block("  // 每天能跑几趟", "  // 糖果工厂：一天一趟");
  const api = new Function(`
    const ugParisDay = () => "2026-12-04";
    const settings = {};
    const regionChampionDone = (save, region) => (save?.adv?.badges || []).includes("KalosBadge");
    ${source}
    return { candyDoneToday, candyFinishedToday, blocDoneToday, blocFinishedToday, settings };
  `)();
  const day = "2026-12-04";

  // 今天开跑、跑完了 → 已完成（旧包存档没有 runs：按 1 趟算）
  assert.equal(api.candyDoneToday({ candy: { played: day, run: null } }), true);
  // 今天开跑、还在跑 → 没完成（这时候要接着点「继续挑战」）
  assert.equal(api.candyDoneToday({ candy: { played: day, run: { floor: 47 } } }), false);
  // 昨天开跑 → 今天还没做
  assert.equal(api.candyDoneToday({ candy: { played: "2026-12-03", run: null } }), false);
  // 从没跑过 / 存档里没有 candy
  assert.equal(api.candyDoneToday({ candy: { played: null, run: null } }), false);
  assert.equal(api.candyDoneToday({}), false);
  assert.equal(api.candyDoneToday(null), false);

  // 新包：卡洛斯通关后每天两趟。第 1 趟跑完（runs=1）不算完，第 2 趟跑完（runs=2）才算。
  const kalos = { adv: { badges: ["KalosBadge"] } };
  assert.equal(api.candyDoneToday({ ...kalos, candy: { played: day, run: null, runs: 1 } }), false, "卡洛斯后还有第 2 趟");
  assert.equal(api.candyDoneToday({ ...kalos, candy: { played: day, run: null, runs: 2 } }), true);
  assert.equal(api.candyDoneToday({ candy: { played: day, run: null, runs: 1 } }), true, "没通关卡洛斯只有 1 趟");

  // 旧版误记：candyPlayedDay=今天，但存档明说只跑了 1 趟、卡洛斯后还能再跑 → 不认旧账。
  api.settings.candyPlayedDay = day;
  assert.equal(api.candyFinishedToday({ ...kalos, candy: { played: day, run: null, runs: 1 } }), false);
  assert.equal(api.candyFinishedToday({ ...kalos, candy: { played: day, run: null, runs: 2 } }), true);
  // 页面确认过（今天打完了倒计时）且存档没反证 → 认。
  assert.equal(api.candyFinishedToday({ candy: { played: "2026-12-03", run: null, runs: 1 } }), true);
  // 存档说跑满 → 就算没页面记账也认。
  api.settings.candyPlayedDay = "";
  assert.equal(api.candyFinishedToday({ candy: { played: day, run: null, runs: 1 } }), true);

  // 宝可方块同款：卡洛斯后每天两次攻击。
  assert.equal(api.blocDoneToday({ ...kalos, bloc: { played: day, runs: 1 } }), false);
  assert.equal(api.blocDoneToday({ ...kalos, bloc: { played: day, runs: 2 } }), true);
  assert.equal(api.blocDoneToday({ bloc: { played: day, runs: 1 } }), true);
  api.settings.blocRunDay = day;
  assert.equal(api.blocFinishedToday({ ...kalos, bloc: { played: day, runs: 1 } }), false, "卡洛斯后只打了第 1 次不算完");
  assert.equal(api.blocFinishedToday({ ...kalos, bloc: { played: day, runs: 2 } }), true);
  api.settings.blocRunDay = "";

  // 自动任务要在页面上确认过倒计时才记 candyPlayedDay（存档说跑满也要确认，云端可能重掷当天糖果）。
  const tick = block("  async function candyAutoTick() {", "  // 宝可方块：有首领时游戏自己的「优化」按钮就在面板里");
  assert.ok(tick.includes('if (state === "played") {'), "the tick must only trust the page's countdown");
  assert.ok(tick.includes("settings.candyPlayedDay = day;"), "and backfill the record so the checklist agrees");
});

test("three unrecognised states in a row give up for the day", async () => {
  const source = block("  const AUTO_GIVE_UP_AT = 3;", "  async function manageDailyAuto(save) {");
  const api = new Function(`
    const logs = [];
    const notes = {};
    const notified = [];
    const settings = { candySkipDay: "", blocSkipDay: "", ugSkipDay: "" };
    const runtime = { autoFails: {}, autoNext: {}, busy: false };
    const ugParisDay = () => "2026-12-03";
    const saveSettings = () => {};
    const autoNote = (key, text) => { notes[key] = text; };
    const log = (message, level) => logs.push({ message, level });
    const notifyUser = (title) => notified.push(title);
    const autoSetReady = (key, delay) => { runtime.autoNext[key] = Date.now() + delay; };
    // 模拟"页面认不出来"：exclusive 吞掉异常后返回 false。
    const exclusive = async () => false;
    ${source}
    return { autoRun, settings, runtime, logs, notes, notified, AUTO_GIVE_UP_AT };
  `)();

  assert.equal(api.AUTO_GIVE_UP_AT, 3);
  assert.equal(await api.autoRun("candy", "糖果工厂", () => {}, { giveUpDay: "candySkipDay" }), false);
  assert.equal(api.settings.candySkipDay, "", "one failure must not skip the day");
  await api.autoRun("candy", "糖果工厂", () => {}, { giveUpDay: "candySkipDay" });
  assert.equal(api.settings.candySkipDay, "", "nor two");
  await api.autoRun("candy", "糖果工厂", () => {}, { giveUpDay: "candySkipDay" });
  assert.equal(api.settings.candySkipDay, "2026-12-03", "the third failure skips the day");
  assert.ok(api.logs.some((item) => item.level === "error" && item.message.includes("今天先跳过")), "and says so");
  assert.equal(api.notified.length, 1, "with one notification");
  assert.equal(api.runtime.autoFails.candy, 0, "the counter resets so tomorrow starts clean");

  // 忙碌不算失败：别的长动作占着 exclusive 时不该被记成"认不出状态"。
  api.runtime.busy = true;
  api.settings.blocSkipDay = "";
  for (let i = 0; i < 5; i += 1) await api.autoRun("bloc", "宝可方块", () => {}, { giveUpDay: "blocSkipDay" });
  assert.equal(api.settings.blocSkipDay, "", "being busy is not a stuck page");
});

test("every daily task that can stall passes a give-up day", () => {
  const manage = block("  async function manageDailyAuto(save) {", "  function renderDailyList()");
  for (const [key, day] of [["candy", "candySkipDay"], ["bloc", "blocSkipDay"], ["underground", "ugSkipDay"]]) {
    assert.ok(manage.includes(`autoRun("${key}"`), `${key} is scheduled`);
    assert.ok(manage.includes(`giveUpDay: "${day}"`), `${key} needs a give-up day`);
  }
  // 地下有两处调度（推图中 / 空闲），每一处都得带 —— 少一处就等于那条路径永远不放弃。
  const undergroundCalls = manage.split('autoRun("underground"').slice(1);
  assert.equal(undergroundCalls.length, 2, "underground is scheduled from both branches");
  for (const call of undergroundCalls) {
    assert.ok(call.slice(0, 220).includes('giveUpDay: "ugSkipDay"'), "both underground paths must be able to give up");
  }
  // 当天已放弃的不再重试。
  assert.ok(manage.includes('settings.ugSkipDay !== ugParisDay()'), "a skipped underground day is not retried");
  assert.ok(template.includes('if (settings.blocSkipDay === day) return autoSkip(t("autoSkipBloc"));'), "nor a skipped bloc day");
});
