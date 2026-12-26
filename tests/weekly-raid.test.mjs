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

// 游戏包 0.6.231 里的两处 DOM 约定（从 app.95e43dca13.js 里抠出来的）：
//   世界首领：护盾期只有 `[data-wb-atk]` 攻击键；破盾后是 `.wb-view.wb-capv` + `[data-wbz-go]`；
//            两个都活在 `.wb-view` 里，而宝可方块那一页用的是 `.wb-view.bb-view`。
//   超级团体战：`[data-mr-go]`（带 `data-mr-tier`）的回调就是 `goZone(zone, tier)`，
//            已经在打时只剩 `[data-mr-follow]`，配队按钮是 `[data-mr-team]` → EventTeam。
const CONSTS = block("  const WORLD_BOSS = {", "  // 世界首领那一页认三种锚");

test("the world boss / mega raid selectors match the game bundle", () => {
  assert.ok(CONSTS.includes("id: 493"), "阿尔宙斯的区域编号是 493");
  assert.ok(CONSTS.includes('region: "sinnoh"'), "解锁条件是神奥（CONFIG.WORLDBOSS.UNLOCK）");
  assert.ok(CONSTS.includes('root: ".wb-view:not(.bb-view)"'), "宝可方块也用 .wb-view，必须排除");
  assert.ok(CONSTS.includes('go: "[data-wbz-go]"'));
  assert.ok(CONSTS.includes('atk: "[data-wb-atk]"'));
  assert.ok(CONSTS.includes('drawer: \'[data-raid-drawer="mega"]\''), "超级团体战是活动页里的抽屉");
  assert.ok(CONSTS.includes('root: ".mr-pn"'));
  assert.ok(CONSTS.includes('go: "[data-mr-go]"'));
  assert.ok(CONSTS.includes('team: "[data-mr-team]"'));
  assert.ok(CONSTS.includes('follow: "[data-mr-follow]"'));
});

const WB_PAGE = block("  function wbPageOpen() {", "  // 世界首领：地图 → 神奥页签");
const WB_OPEN = block("  async function openWorldBoss() {", "  // 活动首页 → 世界首领子页");
const WB_VIEW = block("  async function worldBossOpenView() {", "  // 传说超级团体战");
const WB_TICK = WB_VIEW.slice(WB_VIEW.indexOf("  async function worldBossAutoTick() {"));

test("recognising the world boss page uses both of its two views, and clicks nothing", () => {
  assert.ok(WB_PAGE.includes("document.querySelector(WORLD_BOSS.root)"), "先看共有的 .wb-view");
  assert.ok(WB_PAGE.includes("document.querySelector(WORLD_BOSS.go)"), "开放期只有 [data-wbz-go]");
  assert.ok(WB_PAGE.includes("document.querySelector(WORLD_BOSS.atk)"), "护盾期只有 [data-wb-atk]");
  assert.ok(!WB_PAGE.includes("pacedClick("), "认页面不许点东西");
});

test("the world boss map helper only navigates — it never throws the punch", () => {
  assert.ok(!WB_OPEN.includes("data-wb-atk"), "地图导航不碰攻击键");
  assert.ok(!WB_OPEN.includes("data-wb-cap"), "也不碰捕获结算键");
  assert.ok(!WB_OPEN.includes("WORLD_BOSS.go"), "连 [data-wbz-go] 都不点");
  const clicks = WB_OPEN.match(/pacedClick\(/g) || [];
  assert.equal(clicks.length, 2, "只点两下：神奥地图标签 + 世界首领地图条目");
  assert.ok(WB_OPEN.includes('data-ch="Z${WORLD_BOSS.id}"'), "地图条目按 Z<id> 找");
  assert.ok(WB_OPEN.includes('classList.contains("lz-seal")'), "碑文封印要如实报出来，不能硬点");
  assert.ok(WB_OPEN.includes("await openChapterMap()"), "复用已有的地图打开逻辑");
  assert.ok(WB_OPEN.includes('autoNote("worldboss"'), "面板上要说「已经切过去了」");
});

// 261226.1：世界首领接入自动化。护盾期点 `[data-wb-atk]`（游戏 `autoTeam` 自动填队），
// 每天 3 次、每次等存档 `wb.n` 加一；破盾后点 `[data-wbz-go]` 进区域 493 的捕获战。
test("the world boss tick refuses to run when the switch is off or Sinnoh is not cleared", () => {
  assert.ok(WB_TICK.trimStart().startsWith("async function worldBossAutoTick() {"), "刀口要对准这个函数");
  const off = WB_TICK.indexOf("if (!settings.autoWorldBoss) return false;");
  const save = WB_TICK.indexOf("const save = readSave();");
  const sinnoh = WB_TICK.indexOf('regionChampionDone(save, "sinnoh")');
  assert.ok(off > 0 && off < save, "总开关必须挡在读存档之前");
  assert.ok(sinnoh > save, "解锁判断要在拿到存档之后，且看神奥（CONFIG.WORLDBOSS.UNLOCK）");
  assert.ok(WB_TICK.includes("settings.worldBossLockedDay = day;"), "没解锁记当天，不每分钟重试");
  assert.ok(WB_TICK.includes("settings.worldBossDoneDay = day;"), "当天处理完要记账");
});

test("the world boss shield phase taps the game's own attack and waits for wb.n to tick up", () => {
  assert.ok(WB_TICK.includes("document.querySelector(WORLD_BOSS.atk)"), "找攻击键");
  assert.ok(WB_TICK.includes("(Number(readSave()?.wb?.n) || 0) > before"), "以存档 wb.n 加一为准");
  assert.ok(WB_TICK.includes("timeout: 25_000"), "攻击动画 / 提交要等结算");
  assert.ok(WB_TICK.includes("round < 3"), "每天最多 3 次（PER_DAY）");
  assert.ok(!WB_TICK.includes("data-wb-cap"), "绝不点 [data-wb-cap]（只关客户端结算动画）");
  assert.ok(!WB_TICK.includes("data-wb-pick"), "不碰手动配队（游戏 autoTeam 自动填）");
});

test("the world boss capture phase enters zone 493 through [data-wbz-go] and records it", () => {
  const capAt = WB_TICK.indexOf("WORLD_BOSS.go");
  assert.ok(capAt > 0, "捕获期要认 [data-wbz-go]");
  assert.ok(WB_TICK.includes("Number(readSave()?.adv?.zone?.id) === WORLD_BOSS.id"), "进的是区域 493（阿尔宙斯）");
  assert.ok(WB_TICK.includes("await pacedClick(capGo,"), "点挑战键进捕获战");
});

test("the world boss view helper enters through the events banner, never the map row", () => {
  assert.ok(WB_VIEW.includes('.rh-hb.wb[data-wb-go]'), "活动首页横幅才是新包的入口");
  assert.ok(WB_VIEW.includes('await openScreen("raid")'), "先切活动屏");
  assert.ok(!WB_VIEW.includes("pacedClick(row"), "不重复地图导航");
});

const TICK = block("  async function megaRaidAutoTick() {", "  // ── 每周玩法");

test("the mega raid tick refuses to run when the switch is off or Kalos is not cleared", () => {
  assert.ok(TICK.trimStart().startsWith("async function megaRaidAutoTick() {"), "刀口要对准这个函数");
  const off = TICK.indexOf("if (!settings.autoMegaRaid) return false;");
  const save = TICK.indexOf("const save = readSave();");
  const kalos = TICK.indexOf('regionChampionDone(save, "kalos")');
  assert.ok(off > 0 && off < save, "总开关必须挡在读存档之前");
  assert.ok(kalos > save, "解锁判断要在拿到存档之后");
  // 没通关时把「本周未解锁」记下来，别每周每分钟重试。
  assert.ok(TICK.includes("settings.megaRaidLockedWeek = week;"));
  assert.ok(TICK.includes("settings.megaRaidDoneWeek === week"), "本周已参战就别再开");
});

test("a raid that is already running is left alone", () => {
  const follow = TICK.indexOf("MEGA_RAID.follow");
  assert.ok(follow > 0, "要先认 [data-mr-follow]");
  const goClick = TICK.indexOf("await pacedClick(go,");
  assert.ok(follow < goClick, "「已在打」的分支必须排在点出发之前");
  // 那个分支不许出现任何点击：战斗是游戏自己跑的。
  const branch = TICK.slice(follow, TICK.indexOf("const team =", follow));
  assert.ok(!branch.includes("pacedClick("), "跟随状态下什么都不点");
  assert.ok(branch.includes('autoNote("megaRaid"'), "要说清楚现在在跟着");
});

test("the mega raid sets the team with the game's own Optimise, then joins", () => {
  const teamAt = TICK.indexOf("const team = document.querySelector");
  const optimizeAt = TICK.indexOf("${EVT_PICK} #evt-opt");
  const goAt = TICK.indexOf("await pacedClick(go,");
  assert.ok(teamAt > 0 && optimizeAt > teamAt && goAt > optimizeAt, "配队 → 优化 → 出发，顺序不能乱");
  assert.ok(TICK.includes("evtPickClose()"), "配完要关掉队伍面板");
  assert.ok(!TICK.includes("data-mr-force"), "绝不点强制出发");
});

test("a disabled join button is reported, not clicked", () => {
  const disabledAt = TICK.indexOf("if (go.disabled) {");
  assert.ok(disabledAt > 0, "按钮禁用要单独处理");
  const branch = TICK.slice(disabledAt, TICK.indexOf("await pacedClick(go,", disabledAt));
  assert.ok(!branch.includes("pacedClick("), "禁用状态下不许点");
  assert.ok(branch.includes("go.textContent"), "把按钮上写的原因抄给人看");
});

test("joining is only recorded once the save really shows a zone", () => {
  const enterAt = TICK.indexOf("readSave()?.adv?.zone");
  const markAt = TICK.indexOf("settings.megaRaidDoneWeek = week;");
  assert.ok(enterAt > 0 && markAt > enterAt, "先等存档进区域，再记「本周已参战」");
  assert.ok(TICK.includes('autoNote("megaRaid", t("megaRaidNoEnter"))'), "没进去要说出来");
});

test("the daily scheduler runs the mega raid after the tower and before the underground", () => {
  const manage = block("  async function manageDailyAuto(save) {", "  function renderDailyList() {");
  const tower = manage.indexOf('autoRun("tower"');
  const mega = manage.indexOf('autoRun("megaRaid"');
  // 推图分支里也有一处 autoRun("underground"，从 mega 之后开始找才是空闲分支那处。
  const ug = manage.indexOf('autoRun("underground"', mega);
  assert.ok(tower > 0 && mega > tower && ug > mega, "塔 → 超级团体战 → 地下");
  assert.ok(manage.includes("const megaRaidOn = Boolean(settings.autoMegaRaid);"));
  assert.ok(manage.includes("const worldBossOn = Boolean(settings.autoWorldBoss);"));
  assert.ok(manage.includes("!towerOn && !megaRaidOn && !worldBossOn"), "开关全关时要提前返回");
});

test("the panel gives the mega raid a switch, a hint slot and a real status row", () => {
  // 261226.1：每周玩法的开关都是行内勾选框（`setting` → `data-setting`）。
  assert.ok(template.includes('setting: "autoMegaRaid"'), "每周行要带超级团体战的开关键");
  assert.ok(template.includes('setting: "autoWorldBoss"'), "每周行要带世界首领的开关键");
  assert.ok(template.includes('data-setting="${row.setting}"'), "行内勾选框统一渲染");
  assert.ok(template.includes('data-auto-hint="megaRaid"'), "要有「为什么没动手」的提示位");
  assert.ok(template.includes('data-auto-hint="worldBoss"'), "世界首领也要有提示位");
  assert.ok(template.includes('t("autoMegaRaidNote")'), "开关下面要有说明");
  assert.ok(template.includes("autoNoteOf(\"megaRaid\")"), "提示位要接上运行时笔记");
  assert.ok(template.includes("autoNoteOf(\"worldBoss\")"), "世界首领的提示位也要接上");
  const rows = block("  function weeklyRows(save", "  function renderWeekly() {");
  assert.ok(rows.includes('action: "wb-open"'), "世界首领那一行挂一个「前往」按钮");
  assert.ok(rows.includes("settings.megaRaidDoneWeek === week"), "团体战那一行读自己的记账");
  const render = block("  function renderWeekly() {", "  function renderPanel(");
  assert.ok(render.includes("row.action"), "渲染时要画出按钮");
});

test("the go-to-world-boss button goes through exclusive like the other automation", () => {
  const at = template.indexOf('else if (action === "wb-open")');
  assert.ok(at > 0, "动作链里要接上 wb-open");
  const body = template.slice(at, at + 500);
  assert.ok(body.includes("exclusive("), "点击要串行，别和自动化抢屏幕");
  assert.ok(body.includes("await openWorldBoss()"));
  assert.ok(!body.includes("pacedClick("), "这里只管导航，点击都在 openWorldBoss 里");
});

test("both languages have the new weekly raid labels", () => {
  for (const key of [
    "weeklyBossManual", "weeklyLegendReady", "wbOpen", "wbOpened",
    "autoMegaRaid", "autoMegaRaidOn", "autoMegaRaidNote", "megaRaidTodo",
    "megaRaidLocked", "megaRaidNoEntry", "megaRaidRunning", "megaRaidDone",
    "megaRaidWait", "megaRaidNoEnter", "megaRaidJoined",
  ]) {
    const hits = template.split(`${key}:`).length - 1;
    assert.ok(hits >= 2, `${key} needs a zh and an en string`);
  }
});

test("both languages agree that the world boss is automated now, and the copy says so", () => {
  // 261226.1 起世界首领由助手自己点攻击 / 进捕获战（每天最多 3 次护盾期攻击，以存档 wb.n 为准）。
  assert.ok(template.includes("护盾期每天 3 次攻击、每次游戏自己换下一队"));
  assert.ok(template.includes("The assistant taps the game's own Attack"));
  assert.ok(template.includes("autoWorldBossOn"));
  const hits = template.split("autoWorldBossNote:").length - 1;
  assert.ok(hits >= 2, "autoWorldBossNote needs a zh and an en string");
});

test("the weekly raid code adds no second click site", () => {
  // 全文件只允许一处 `.click()`，而且只能在 pacedClick 里 —— 这条是硬不变式，新代码不许破。
  assert.equal(template.split(".click()").length - 1, 1);
});

// 真机 2026-12-13 10:23 自检：本章连着战败 56 次、`adv.battle` 恒真，
// 培育屋的蛋到点不孵、地下通道还有 1 趟待领也不领，面板只写「战斗进行中，等这一场打完」。
// 那句永远等不到 —— 因为 idle 分支原来拿 `adv.battle` 当总闸。
test("a live battle only blocks the tasks that need the whole adventure screen", () => {
  const manage = block("  async function manageDailyAuto(save) {", "  function renderDailyList() {");
  const idle = manage.slice(manage.indexOf("const battleLive"));
  assert.ok(idle.length > 0, "battleLive must be computed in the idle branch");
  // 「当场要做选择」仍然是一票否决，而且必须排在 battleLive 之前。
  assert.ok(manage.indexOf('if (save?.adv?.pending) return autoSkip(t("autoSkipBattle"))') > 0);
  assert.ok(manage.indexOf('if (save?.adv?.pending)') < manage.indexOf("const battleLive ="));
  assert.ok(!idle.includes("save?.adv?.pending"), "pending is settled before battleLive");
  // 要占整屏的四件：糖果 / 方块 / 塔 / 团战 —— 都必须带 !battleLive。
  for (const key of ["candyOn", "blocOn", "towerOn", "megaRaidOn"]) {
    assert.ok(new RegExp(`${key} && !battleLive`).test(idle), `${key} must wait for the battle to end`);
  }
  // 培育屋与地下通道只「看一眼就走」，不许被 battleLive 挡住。
  const pensionAt = idle.indexOf("if (pensionAny)");
  assert.ok(pensionAt > 0, "the egg timer must still run");
  assert.ok(!idle.slice(0, pensionAt).includes("return autoSkip"), "nothing may bail before the egg timer");
  assert.ok(idle.includes('autoRun("underground"'), "the XP source must still run during a battle");
  assert.ok(idle.includes("if (battleLive) return autoSkip(t(\"autoSkipBattle\"));"), "and the panel still says why");
});
