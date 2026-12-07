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
test("candy factory recognises the resume button, not just start", () => {
  const source = block("  function candyPageState(", "  async function candyAutoTick() {");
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
  // 今天打完：倒计时
  assert.equal(api(rootWith({ "[data-cr-timer]": el() })), "played");
  // 按钮禁用又没有倒计时：渲染了一半，认不出来
  assert.equal(api(rootWith({ "[data-cr-go]": el({ disabled: true }) })), "busy");
  assert.equal(api(rootWith({})), "unknown");
  assert.equal(api(null), "missing");
});

test("the candy tick keeps resuming instead of calling it a day", () => {
  const tick = block("  async function candyAutoTick() {", "  // 宝可方块：有首领时游戏自己的「优化」按钮就在面板里");
  // 不再用 candyRunDay 冒充"今天做完了"。
  assert.ok(!tick.includes("const started = settings.candyRunDay"), "the old one-shot guard must be gone");
  // 只有真正看到倒计时，或当天已放弃，才彻底不碰。
  assert.ok(tick.includes("settings.candyPlayedDay === day || settings.candySkipDay === day"), "only a finished or skipped day is off limits");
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
  assert.ok(checklist.includes("candyDoneToday(save)"), "完成判据必须来自存档，而不是我们去看过页面");
  assert.ok(checklist.includes("settings.candyPlayedDay === day || settings.candySkipDay === day"), "老的两条判据保留");
  assert.ok(checklist.includes('t("dailyCandyRunning")'), "an unfinished run shows as in progress");
  assert.ok(checklist.includes('t("dailyCandySkipped")'), "and a skipped day says so");
  // 进行中 = 存档里真有 run，而不是"我们今天开过跑"。
  assert.ok(checklist.includes('save?.candy?.run\n          ? t("dailyCandyRunning")'), "running comes from the save");
  // 推图 / 收集在跑时糖果是让路的：那一行必须自己说出原因，
  // 不能只写「今天还没跑」让人干等（真机 2026-12-05 用户就是被这句骗了）。
  // 0.22.40 起脚本一启动就先做每日，那时候不算让路 —— 所以要排除 dailyHold。
  assert.ok(checklist.includes('const candyBusy = runtime.mode !== "idle" && !runtime.dailyHold;'), "the checklist knows when auto tasks are busy");
  assert.ok(checklist.includes('candyBusy ? t("dailyCandyWaitingBusy")'), "and says why candy is waiting");
  // 进行中 / 跳过 / 让路中 / 待办 四种文案都要有中文和英文。
  for (const key of ["dailyCandyRunning", "dailyCandySkipped", "dailyCandyWaitingBusy"]) {
    assert.equal(template.split(`${key}:`).length - 1, 2, `${key} needs both zh and en`);
  }
});

// 真机 2026-12-04 12:56：游戏上写着「今天的挑战已完成 20/25 · 18 小时 03 分后可开始新挑战」，
// 面板却还说「糖果工厂 进行中，会接着点继续挑战」。
// 根因：推图期间糖果是让路的（0.22.8），我们根本没去看过糖果页，`candyPlayedDay` 记不上。
// 存档里其实一直有答案：游戏 `E().played` 记的是开跑那天的日期键，`run` 为空 = 这趟结束了。
test("candy completion is read from the save, not from having visited the page", () => {
  const source = block("  function candyDoneToday(save) {", "  // 糖果工厂：一天一趟");
  const api = new Function(`
    const ugParisDay = () => "2026-12-04";
    ${source}
    return candyDoneToday;
  `)();

  // 今天开跑、跑完了 → 已完成
  assert.equal(api({ candy: { played: "2026-12-04", run: null } }), true);
  // 今天开跑、还在跑 → 没完成（这时候要接着点「继续挑战」）
  assert.equal(api({ candy: { played: "2026-12-04", run: { floor: 47 } } }), false);
  // 昨天开跑 → 今天还没做
  assert.equal(api({ candy: { played: "2026-12-03", run: null } }), false);
  // 从没跑过 / 存档里没有 candy
  assert.equal(api({ candy: { played: null, run: null } }), false);
  assert.equal(api({}), false);
  assert.equal(api(null), false);

  // 自动任务也要用同一条判据：推图期间不去糖果页，也能知道今天做完了。
  const tick = block("  async function candyAutoTick() {", "  // 宝可方块：有首领时游戏自己的「优化」按钮就在面板里");
  assert.ok(tick.includes("if (candyDoneToday(save)) {"), "the tick must skip the page when the save says done");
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
  assert.ok(template.includes('if (settings.blocSkipDay === ugParisDay()) return autoSkip(t("autoSkipBloc"));'), "nor a skipped bloc day");
});
