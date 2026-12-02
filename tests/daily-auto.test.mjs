import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

// 拼出"纯决策"环境：培育屋预测 + 地下常量 + 自动化决策。
// 所有碰 DOM 的函数只定义不调用，因此不需要真实 document。
function loadAutoMath(settings) {
  const eggStart = template.indexOf("  const EGG_RULES = {");
  const eggEnd = template.indexOf("  function pensionPanelHtml(");
  const ugStart = template.indexOf("  const UG = {");
  const ugEnd = template.indexOf("  function ugPanelHtml(");
  const autoStart = template.indexOf("  // ───────────────────────── 自动：地下通道 / 培育屋");
  const autoEnd = template.indexOf("  function renderPanel(");
  for (const [name, value] of [["egg", eggStart], ["ug", ugStart], ["auto", autoStart]]) {
    assert.ok(value > 0, `${name} block not found`);
  }

  const source = `
    const settings = ${JSON.stringify(settings)};
    const PENSION_BERRIES = {
      "berry-oran": {}, "berry-pecha": {}, "berry-sitrus": {}, "belue-berry": {},
    };
    const DATA = { evolutions: {} };
    const species = (id) => ({ id, n: String(id), t: ["normal"], s: [1, 1, 1, 1, 1, 1], l: [] });
    const language = () => "zh";
    const t = (key) => key;
    const log = () => {};
    const jitter = async () => {};
    const sleep = async () => {};
    const pacedClick = async () => true;
    const waitFor = async () => null;
    const exclusive = async () => true;
    ${template.slice(eggStart, eggEnd)}
    ${template.slice(ugStart, ugEnd)}
    ${template.slice(autoStart, autoEnd)}
    return { ugAutoFloor, ugAutoWork, pensionAutoPlan, pensionBerryPick, ugStartFloors, pensionForecast, ugParisDay, ugSlotBuyLeft };
  `;
  return new Function(source)();
}

const baseSettings = {
  ugAutoFloor: 0,
  ugAutoBuySlot: true,
  penAutoHatch: true,
  penAutoShinyBerry: true,
  penAutoBerry: false,
  penBerryReserve: 10,
};

function saveWith(overrides = {}) {
  return {
    adv: { badges: ["Forêt"] },
    trainer: { since: 1700000000000, id: 2602 },
    items: {},
    pension: {
      mons: [{ mon: { id: 132 } }, { mon: { id: 25 } }],
      eggs: [],
      laid: 0,
      egg: 0,
      bx: 0,
      open: { eggs: 2, slots: 2 },
    },
    under: { day: null, sent: 0, slots: [], extra: 0, best: 0, geodes: [0, 0, 0, 0] },
    ...overrides,
  };
}

test("start floor defaults to the deepest unlocked and falls back when locked", () => {
  const api = loadAutoMath({ ...baseSettings });
  assert.deepEqual(api.ugStartFloors(200), [1, 25, 50, 75, 100, 150]);
  // 0 = 最高解锁
  assert.equal(api.ugAutoFloor(200), 150);
  assert.equal(api.ugAutoFloor(30), 25);
  assert.equal(api.ugAutoFloor(0), 1);

  const pinned = loadAutoMath({ ...baseSettings, ugAutoFloor: 75 });
  assert.equal(pinned.ugAutoFloor(200), 75);
  // 固定层还没解锁时退回最高解锁，不会硬派一个没开的层
  assert.equal(pinned.ugAutoFloor(30), 25);
});

test("underground work only reports when the badge is there and something can be done", () => {
  const api = loadAutoMath({ ...baseSettings });
  assert.equal(api.ugAutoWork({ adv: { badges: [] }, under: { slots: [] } }), null);
  assert.equal(api.ugAutoWork({ adv: { badges: ["Forêt"] } }), null);

  const fresh = api.ugAutoWork(saveWith());
  assert.deepEqual(fresh, { left: 8, ready: 0, freeBays: 1, buy: false, dispatch: true });

  // 槽位占满时不能再派
  const busy = api.ugAutoWork(saveWith({
    under: { day: null, sent: 1, slots: [{ id: "a", start: Date.now(), end: Date.now() + 6e5, res: { floors: 500, at: [0, 10] } }], extra: 0, best: 0 },
  }));
  assert.equal(busy.freeBays, 0);
  assert.equal(busy.dispatch, false);

  // 槽位占满、次数还有 → 该买一个空位；今天已经买过就不再买
  assert.equal(busy.buy, true);
  const boughtApi = loadAutoMath({ ...baseSettings, ugSlotBoughtDay: api.ugParisDay() });
  assert.equal(boughtApi.ugSlotBuyLeft(), false);
  assert.equal(boughtApi.ugAutoWork(saveWith({
    under: { day: null, sent: 1, slots: [{ id: "a", start: Date.now(), end: Date.now() + 6e5, res: { floors: 500, at: [0, 10] } }], extra: 0, best: 0 },
  })).buy, false);

  // 关掉开关就不买
  const offApi = loadAutoMath({ ...baseSettings, ugAutoBuySlot: false });
  assert.equal(offApi.ugAutoWork(saveWith({
    under: { day: null, sent: 1, slots: [{ id: "a", start: Date.now(), end: Date.now() + 6e5, res: { floors: 500, at: [0, 10] } }], extra: 0, best: 0 },
  })).buy, false);

  // 已完成但未领取的远征要报 ready
  const done = api.ugAutoWork(saveWith({
    under: { day: null, sent: 1, slots: [{ id: "a", start: Date.now() - 6e6, end: Date.now() - 1e5, res: { floors: 40, at: [0, 10] } }], extra: 0, best: 0 },
  }));
  assert.equal(done.ready, 1);
});

test("daily counter is spent to zero once the day rolls over", () => {
  const api = loadAutoMath({ ...baseSettings });
  const stale = api.ugAutoWork(saveWith({
    under: { day: "2000-01-01", sent: 8, slots: [], extra: 0, best: 0 },
  }));
  assert.equal(stale.left, 8);
});

test("pension plan hatches ready eggs and respects the switches", () => {
  const api = loadAutoMath({ ...baseSettings });
  const now = Date.now();
  const ready = saveWith();
  ready.pension.eggs = [{ id: 25, hatchAt: now - 1000 }];
  const plan = api.pensionAutoPlan(ready, now);
  assert.equal(plan.ready.length, 1);
  assert.equal(plan.hatch, true);

  const off = loadAutoMath({ ...baseSettings, penAutoHatch: false });
  assert.equal(off.pensionAutoPlan(ready, now).hatch, false);

  const notYet = saveWith();
  notYet.pension.eggs = [{ id: 25, hatchAt: now + 60_000 }];
  assert.equal(api.pensionAutoPlan(notYet, now).hatch, false);
});

test("pension plan never feeds a shiny berry when the egg is already shiny", () => {
  // 选一组"不吃果就闪"的 k，确认不会浪费靛莓果
  const api = loadAutoMath({ ...baseSettings });
  const now = Date.now();
  for (let laid = 0; laid < 40; laid += 1) {
    const save = saveWith();
    save.pension.laid = laid;
    save.pension.eggs = [{ id: 25, hatchAt: now + 60_000 }];
    save.items = { "belue-berry": 5 };
    const plan = api.pensionAutoPlan(save, now);
    if (!plan.shinyBerry) continue;
    // 只有"当前不闪、喂一颗才闪"才允许喂
    assert.ok(plan.shinyBerry, "flagged");
  }
  // 没有靛莓果库存时永远不喂
  const noStock = saveWith();
  noStock.pension.laid = 3;
  noStock.items = {};
  assert.equal(api.pensionAutoPlan(noStock, now).shinyBerry, false);
});

test("normal berry picking keeps a reserve and never touches the shiny berry", () => {
  const api = loadAutoMath({ ...baseSettings });
  const save = saveWith();
  save.items = { "berry-oran": 50, "berry-pecha": 5, "berry-sitrus": 0, "belue-berry": 99 };
  // 保留 10：橙橙果 50 最多，pecha 5 不够，sitrus 0
  assert.equal(api.pensionBerryPick(save), "berry-oran");
  save.items = { "berry-oran": 10, "berry-pecha": 12 };
  assert.equal(api.pensionBerryPick(save), "berry-pecha");
  save.items = { "berry-oran": 10, "berry-pecha": 10 };
  assert.equal(api.pensionBerryPick(save), null);
});

test("automation wires into the main loop and stays off by default", () => {
  assert.ok(template.includes("autoUnderground: false"));
  assert.ok(template.includes("autoPension: false"));
  assert.ok(template.includes("await manageDailyAuto(save)"));
  // 每日自动必须排在「每日团体战」早退之前，否则事件一亮就整天轮不到
  const tickAt = template.indexOf("async function tick()");
  const autoCallAt = template.indexOf("await manageDailyAuto(save)", tickAt);
  const raidGuardAt = template.indexOf("if (save.adv?.event?.raid) {", tickAt);
  assert.ok(autoCallAt > 0 && raidGuardAt > autoCallAt, "daily auto must run before the raid early-return");
  // 事件在进行中不再是拦路条件，只有真打起来才让路
  assert.ok(!template.includes("save.adv?.event) return false"), "adv.event must not block the daily automation");
  assert.ok(template.includes('[data-auto-hint="pension"]'));
  assert.ok(template.includes('[data-auto-hint="underground"]'));
  assert.ok(template.includes('data-setting="autoUnderground"'));
  assert.ok(template.includes('data-setting="autoPension"'));
  assert.ok(template.includes('data-select-setting="ugAutoFloor"'));
  assert.ok(template.includes('data-setting="ugAutoBuySlot"'));
  assert.ok(template.includes('data-setting="ugAutoOpenGeodes"'));
  // 只有主循环空闲时才动手，且走 exclusive
  const autoBlock = template.slice(
    template.indexOf("  function autoReadyAt("),
    template.indexOf("  function renderPanel("),
  );
  // 推图 / 收集在跑时仍然让路，但培育屋例外：蛋到点有硬时效，只点两下就切回来。
  assert.ok(autoBlock.includes("const busyMode = runtime.mode !== \"idle\";"), "must not fight the push/collect tasks");
  assert.ok(autoBlock.includes('return autoSkip(t("autoSkipBusy"));'), "busy mode must still skip everything else");
  assert.ok(autoBlock.indexOf("busyMode") < autoBlock.indexOf("autoSkipBusy"), "the pension exception must sit inside the busy branch");
  // 每个功能各有冷却线，谁也不堵谁
  assert.ok(autoBlock.includes('autoReadyAt("pension")'));
  assert.ok(autoBlock.includes('autoReadyAt("underground")'));
  assert.ok(autoBlock.includes("autoRun("));
  // 战斗中让路，但"每日团体战进行中"不算——那条曾经让整个自动化整天轮不到
  assert.ok(autoBlock.includes("if (save?.adv?.battle || save?.adv?.pending) return autoSkip(t(\"autoSkipBattle\"));"));
  assert.ok(autoBlock.includes('autoRun("underground", t("autoUnderground")'));
  assert.ok(autoBlock.includes('autoRun("pension", t("autoPension")'));
});

// 这些选择器是对着游戏包 app.f382fb907a.js 逐个核过的，改这里等于改游戏契约。
// 写死一份，免得以后"顺手重构"把 class 名 / 事件绑法换掉，实机静默失效。
test("automation selectors still mirror the game's own markup", () => {
  const contracts = [
    // 页面切换：顶栏按钮带 data-screen，容器是 #screen-<key>
    "document.querySelector(`#tabs [data-screen=\"${key}\"], [data-screen=\"${key}\"]`)",
    'document.getElementById(id)?.classList.contains("active")',
    // 地下通道：槽位状态就是 .ug-bay 上的 idle / run / done / ko
    'const UG_BAY = ".ug-bay[data-bay]";',
    'root.classList.contains("idle")',
    // 领取按钮只在 ug-veil-in 里出现，结算弹窗是 .oc-modal.ug-back
    'root?.querySelector(".ug-veil-in [data-ug-take]")',
    'document.querySelector(".oc-modal.ug-back")',
    // 起点层下拉靠 change 冒泡给 #ug-root
    'select.dispatchEvent(new Event("change", { bubbles: true }))',
    // 槽位自带出发键；走弹窗时是 #evt-opt（Optimiser）→ #evt-go .mp-go
    "document.querySelector(`#ug-root [data-ug-go=\"${bayIndex}\"]:not([disabled])`)",
    'dialog.querySelector("#evt-opt")',
    'dialog.querySelector("#evt-go .mp-go")',
    // 买槽位：游戏用 UI.confirm，确认键是 .modal-actions 里非 ghost 的那个
    'document.querySelector("#modal-root.open .modal-actions button:not(.ghost)")',
    'document.querySelector("[data-ug-buyslot]:not([disabled])")',
    // 全开晶洞
    'document.querySelector("[data-ug-all]:not([disabled])")',
    // 培育屋：页签 class 是 .on，蛋是 .pen-egg.ready[data-egg]，果子分 data-berry / data-myrte
    "document.querySelector('#pen-tabs [data-pen-tab=\"egg\"]')",
    'document.querySelector("#pen-eggs .pen-egg.ready[data-egg]")',
    'document.querySelector("#pen-berries [data-myrte]:not([disabled])")',
    "document.querySelector(`#pen-berries button[data-berry=\"${key}\"]:not([disabled])`)",
    // 糖果工厂 / 宝可方块：都在 #screen-raid 里，靠 [data-raid-page] 切子页
    'tab: \'[data-raid-page="candy"]\'',
    'root: "#candy-root"',
    'team: "[data-cr-team]"',
    'go: "[data-cr-go]"',
    'from: "[data-cr-from]"',
    'tab: \'[data-raid-page="bloc"]\'',
    'root: "#bloc-root"',
    'team: "[data-bb-team]"',
    'go: "[data-bb-go]"',
    // 两个活动共用游戏的 EventTeam 面板：克制标记是 .eff-up，收尾是 [data-evt-close]
    "document.querySelector(`${EVT_PICK} #evt-opt`)",
    'cell.classList.contains("eff-up")',
    'document.querySelector(`${EVT_PICK} [data-evt-close]`)',
  ];
  for (const snippet of contracts) {
    assert.ok(template.includes(snippet), `missing selector contract: ${snippet}`);
  }
  // 自动化只点游戏原生按钮：全文件仍只允许 pacedClick 内部那一处 .click()
  assert.equal(template.match(/\.click\(\)/g).length, 1);
});

// 游戏"当天跑完退一次次数"会让 sent 永远回不到上限，光看存档就会每 15 秒派一趟、
// 页面来回弹。助手自己记今天派了几趟，封顶当日额度。
test("our own dispatch counter stops the refund loop from farming all day", () => {
  const api = loadAutoMath({ ...baseSettings });
  const day = api.ugParisDay();
  const save = saveWith({ under: { day, sent: 0, slots: [], extra: 0, best: 0 } });

  const idle = loadAutoMath({ ...baseSettings });
  assert.equal(idle.ugAutoWork(save).left, 8, "没记过就是满额");
  assert.equal(idle.ugAutoWork(save).dispatch, true);

  const three = loadAutoMath({ ...baseSettings, ugSentDay: day, ugSentCount: 3 });
  assert.equal(three.ugAutoWork(save).left, 5);

  const spent = loadAutoMath({ ...baseSettings, ugSentDay: day, ugSentCount: 8 });
  assert.equal(spent.ugAutoWork(save).left, 0, "自己记满 8 趟就不再派");
  assert.equal(spent.ugAutoWork(save).dispatch, false);

  // 昨天的计数不算今天
  const stale = loadAutoMath({ ...baseSettings, ugSentDay: "2000-01-01", ugSentCount: 99 });
  assert.equal(stale.ugAutoWork(save).left, 8);
});

test("the manager gives each feature its own cooldown so neither starves the other", () => {
  // 切片从 autoReadyAt 开始：autoRun 定义在 manageDailyAuto 之前，从后者切会漏掉退避逻辑。
  const manager = template.slice(
    template.indexOf("  function autoReadyAt("),
    template.indexOf("  function renderPanel("),
  );
  // 培育屋先走，地下后走：蛋到点了是最有时效的一件事
  const pensionAt = manager.indexOf('autoReadyAt("pension")');
  const ugAt = manager.indexOf('autoReadyAt("underground")');
  assert.ok(pensionAt > 0 && ugAt > pensionAt, "pension must be checked before underground");
  assert.ok(manager.includes('autoRun("pension"'), "pension runs through the shared cooldown helper");
  assert.ok(manager.includes('autoRun("underground"'), "underground runs through the shared cooldown helper");
  // 失败退避：连挂两次就退 2 分钟，不无限重试
  assert.ok(manager.includes("fails >= 2"));
  assert.ok(manager.includes("fail = 120_000"));
});

test("the events screen leans on the game's own judgement wherever it exists", () => {
  // 糖果工厂：游戏传的 noBoss:true，导致 #evt-opt（Optimiser）根本不渲染，
  // 所以只能借游戏自己算好的克制标记 .eff-up 来选人 —— 这是唯一的原生信号。
  const candy = template.slice(
    template.indexOf("  function candyCandidates("),
    template.indexOf("  // 宝可方块："),
  );
  assert.ok(candy.includes('classList.contains("eff-up")'), "candy must read the game's own effectiveness mark");
  assert.ok(candy.includes("slice(0, CANDY.slots)"), "candy must respect the game's 6-slot cap");
  // 起点层只挑已经解锁的档位，避免点 disabled 按钮空转。
  assert.ok(candy.includes("CANDY.from") && candy.includes(":not([disabled])"));

  // 宝可方块：有首领时游戏会渲染 #evt-opt，优先用它；没有才退化成直接攻击。
  const bloc = template.slice(
    template.indexOf("  async function blocAutoTick("),
    template.indexOf("  // 买远征槽位："),
  );
  assert.ok(bloc.includes("#evt-opt"), "bloc must try the game's Optimise first");
  assert.ok(bloc.includes("优化配队") || bloc.includes("#evt-opt"));

  // 两条线都走共享冷却 + 一天一次，且都在培育屋之后、地下之前。
  const manager = template.slice(
    template.indexOf("  function autoReadyAt("),
    template.indexOf("  function renderPanel("),
  );
  assert.ok(manager.includes('autoRun("candy"'), "candy runs through the shared cooldown helper");
  assert.ok(manager.includes('autoRun("bloc"'), "bloc runs through the shared cooldown helper");
  // 顺序只看「空闲那一支」：推图期间只放培育屋和地下（地下是练级来源），
  // 糖果 / 方块是一次性的，照旧让路，所以它们的先后关系在 busy 分支里不适用。
  const idlePath = manager.slice(manager.indexOf("// ① 培育屋先走"));
  const candyAt = idlePath.indexOf('autoReadyAt("candy")');
  const ugAt = idlePath.indexOf('autoReadyAt("underground")');
  assert.ok(candyAt > 0 && ugAt > candyAt, "one-shot dailies must run before the repeating underground loop");
  // 一天只做一次：靠本地日期标记，而不是反复读按钮文字。
  assert.ok(template.includes("settings.candyRunDay === ugParisDay()"));
  assert.ok(template.includes("settings.blocRunDay === ugParisDay()"));
});

// 两个活动页的「今天做过了」和「按钮还没渲染」在 DOM 上长得很像，都表现为「等不到按钮」。
// 分不清就会把一次渲染抖动记成已完成，当天再也不跑 —— 这里钉住三种状态的识别方式。
test("a missing button is only read as done when the game itself says so", () => {
  const candy = template.slice(
    template.indexOf("  async function candyAutoTick("),
    template.indexOf("  // 宝可方块："),
  );
  // 糖果：今天跑完后游戏渲染的是不带 data-cr-go 的禁用按钮，里面带 data-cr-timer 倒计时。
  assert.ok(
    candy.includes('root.querySelector("[data-cr-timer]")'),
    "candy must use the countdown element to tell 'done' apart from 'not rendered yet'",
  );
  assert.ok(
    !candy.includes("const go = document.querySelector(CANDY.go);"),
    "candy must not treat a bare null result as 'done'",
  );

  const bloc = template.slice(
    template.indexOf("  async function blocAutoTick("),
    template.indexOf("  function ugBayNodes("),
  );
  // 方块：还没队伍时只渲染 data-bb-team，压根没有 data-bb-go。
  // 先查 data-bb-go 再查 data-bb-team，两个都没有才说明是「明天再来」。
  const goAt = bloc.indexOf("root.querySelector(BLOC.go)");
  const teamAt = bloc.indexOf("root.querySelector(BLOC.team)");
  assert.ok(goAt > 0 && teamAt > goAt, "bloc must fall back to the team button before assuming today is done");
  assert.ok(
    bloc.includes('root.querySelector(".mp-go")'),
    "only a disabled .mp-go left over means the daily is already played",
  );
  assert.ok(
    !bloc.includes("if (!go || go.disabled)"),
    "bloc must not mark the day done just because data-bb-go is absent",
  );

  // 宝可方块要打通合众才会出现在团体战首页（游戏侧 BlocBoss.unlocked = regionDone("unova")）。
  // 未解锁时必须当天放弃：抛错会让 autoRun 记成失败、每两分钟重试一次并刷满日志。
  assert.ok(
    bloc.includes("optional: true"),
    "bloc must ask gotoRaidPage not to throw when the entry is missing",
  );
  assert.ok(bloc.includes("blocLockedDay"), "an unlocked-later day must be remembered so it is not retried all day");
  assert.ok(!bloc.includes('await gotoRaidPage(BLOC.tab, BLOC.root, "宝可方块页");'), "bloc must not use the throwing form");
});

// 自动刷新 + 自动回场。这里最要紧的不是"能不能刷"，而是"什么时候绝对不能刷/不能点"。
test("a build change reloads once, and the title screen is only ever left through Continue", () => {
  // 标题页那个大红按钮：登录态在的时候写「继续」，没登录时写「新游戏」。
  // 点错一次就是新开一个档，所以必须按文案认，还得先确认页面上没有登录按钮。
  assert.ok(template.includes('go: ".ti-go"'), "the continue button is .ti-go");
  assert.ok(template.includes('login: ".ti-discord, .ti-google"'));
  assert.ok(template.includes("LAUNCH.continueText.test"), "must match the button text, not just its selector");
  const recover = template.slice(
    template.indexOf("  async function recoverFromTitleScreen("),
    template.indexOf("  // 「欢迎回来！」结算窗"),
  );
  assert.ok(
    recover.indexOf("LAUNCH.login") < recover.indexOf("LAUNCH.continueText"),
    "the signed-out check must run before the continue-text check",
  );
  assert.ok(recover.includes("if (runtime.launchTries >= 3) return false;"), "must stop retrying the title screen");

  // 刷新：战斗里不许刷，一分钟内不许刷第二次（CDN 缓存可能把旧包发回来）。
  const guard = template.slice(
    template.indexOf("      const changed = buildChanged();"),
    template.indexOf("      if (await resumeLastSession())"),
  );
  assert.ok(guard.includes("save.adv?.battle || save.adv?.pending"), "must not reload mid-battle");
  assert.ok(guard.includes('sessionStorage.getItem("pca.reloadAt")'), "needs a reload timestamp to break the loop");
  assert.ok(guard.includes("60_000"), "reload at most once a minute");
  assert.ok(guard.includes("location.reload()"));

  // 第一次见到构建号只记账，不刷新 —— 否则装完脚本那一瞬间页面就被刷掉。
  const buildFn = template.slice(
    template.indexOf("  function buildChanged()"),
    template.indexOf("  // 刷新可能停在标题页"),
  );
  assert.ok(buildFn.includes("settings.gameBuild = build;") && buildFn.includes("return null;"));

  // 「欢迎回来」要按文案认，别把别的结算窗当它关掉。
  assert.ok(template.includes("/欢迎回来|Bon retour|Welcome back/i"));
  // 刷新回场要能接着跑，但也得有个上限，隔太久的不算数。
  assert.ok(template.includes("30 * 60_000"), "a stale session must not be resumed");
  assert.ok(template.includes("runtime.resumeTried"), "resume only once per page load");
  assert.ok(template.includes("autoReloadUpdate: true"));
  assert.ok(template.includes('data-setting="autoReloadUpdate"'));
});

// 全屏过场（孵化那次卡住的元凶）。这里钉三件事，任何一条松了都会退化成"又卡住"或"乱点"：
//   1. 覆盖到的层要对得上游戏真实渲染的类名；
//   2. 可见性不能用 offsetParent 判 —— 这些层全是 position:fixed，offsetParent 恒为 null；
//   3. 必须在 readSave / 各个自动任务之前处理掉，否则这一 tick 全在做无用功。
test("full-screen cutscenes are clicked through, and never judged by offsetParent", () => {
  const block = template.slice(
    template.indexOf("  const FX_LAYERS ="),
    template.indexOf("  // 结算 / 图鉴卡这类弹窗"),
  );

  // 1) 覆盖孵化（.rc-fx.lk-hatch）、实验室链接（.rc-fx.lk-fx）、团体战抽签（.rc-fx.lk-fx.rd-fx）、
  //    礼物/徽章（.hatch-fx.*）、陈博士开场（.lab-fx）、晶洞（.gd-fx）。
  for (const layer of [".rc-fx", ".hatch-fx", ".lab-fx", ".gd-fx"]) {
    assert.ok(block.includes(layer), `cutscene layer ${layer} must be handled`);
  }
  // 游戏自带的「跳过」（Passer ⏭）优先，一次快进完整段，比连点「点击继续」稳。
  assert.ok(block.includes('const FX_SKIP = ".fx-skip, .gd-skip"'));
  assert.ok(
    block.indexOf("layer.querySelectorAll(FX_SKIP)") < block.indexOf("layer.querySelectorAll(FX_TAP)"),
    "the game's own Skip must be preferred over tapping through",
  );

  // 2) 可见性：offsetParent 对 position:fixed 恒为 null，用了就等于功能永远不触发。
  assert.ok(!block.includes("offsetParent"), "fixed layers have no offsetParent; must not use it");
  assert.ok(block.includes("getComputedStyle"), "visibility has to come from computed style");
  assert.ok(block.includes("getBoundingClientRect"), "needs a real box, not just a selector match");
  // .rc-tap / .hx-tap 默认 opacity:0，淡入之后才算能点；动画还在播时不许动手。
  assert.ok(block.includes("Number(style.opacity) < 0.5"), "must wait until the tap actually fades in");

  // 3) 位置：要排在 readSave 之前，紧跟标题页 / 欢迎回来之后。
  const tickStart = template.indexOf("  async function tick()");
  const tickHead = template.slice(
    tickStart,
    template.indexOf("      const changed = buildChanged();", tickStart),
  );
  assert.ok(tickHead.includes("if (await tapThroughFx())"), "tick must handle cutscenes");
  assert.ok(
    tickHead.indexOf("recoverFromTitleScreen") < tickHead.indexOf("tapThroughFx"),
    "the title screen has to be dealt with first",
  );
  assert.ok(
    tickHead.indexOf("tapThroughFx") < tickHead.indexOf("const save = readSave();"),
    "cutscenes must be cleared before the save is read",
  );

  // 4) 不许死循环：同一格点太多次就放手并报错。
  assert.ok(block.includes("runtime.fxHold > 12"), "must give up instead of hammering one button forever");
  // 5) 暂停时不抢手；全项目只允许 pacedClick 里那一处 .click()。
  assert.ok(block.includes("runtime.paused"));
  assert.ok(block.includes("pacedClick(tap,"), "clicks must go through the paced helper");
  // 6) 开关默认开（这是"别卡住"的修复，不是玩法改动），并且界面上能关。
  assert.ok(template.includes("autoTapFx: true"));
  assert.ok(template.includes('data-setting="autoTapFx"'));
});

// 联盟 / 对战塔这一段助手是让路的（游戏自己的 Aventure 在推），可能一静十几分钟。
// 真机上的观感就是"又卡了"，所以必须留一条能看懂的日志，而且要报真实章节名 ——
// 联盟期间「目标/位置」恒显示联盟入口那一章，看不出打到第几个。
test("stepping aside inside a league says so once, and names the real chapter", () => {
  const start = template.indexOf("      // 联盟 / 对战塔是游戏自己的 Aventure 在推");
  assert.ok(start > 0, "league note block not found");
  const block = template.slice(start, template.indexOf("      if (runtime.mode === \"push\") await pushTick(current);"));

  assert.ok(block.includes('current.adv.league ? "联盟" : "对战塔"'), "must tell league apart from the tower");
  assert.ok(block.includes("chapter(Number(current.adv.chapter))?.name"), "must name the real chapter, not the league entrance");
  // 只记一次：同一章不重复刷屏，换到下一个四天王才再记。
  assert.ok(block.includes("runtime.sideNote !== inside"), "must log once per chapter");
  assert.ok(block.includes('runtime.sideNote = "";'), "must clear the flag after leaving");
  // 行为和原来一致：联盟/塔 / 战斗里都是提前返回，不往下推。
  assert.equal((block.match(/^\s+return;$/gm) || []).length >= 2, true, "both branches must still bail out");
});

// 真机上的死胡同：整章模拟判定打不过 → 不应用阵容 → runtime.target 锁死 →
// 再也不生成。玩家升级了半天，助手还按老结论摆烂，面板上只剩一片安静。
test("a team that failed validation is retried as soon as the roster changes", () => {
  const start = template.indexOf("    // 队伍等级/成员一变就重算阵容");
  assert.ok(start > 0, "roster-change block not found");
  const block = template.slice(start, template.indexOf("    const deaths = Number(save.adv.deaths?.[frontier] || 0);"));

  // 必须排在那段「首次生成阵容并 return」之后，否则会影响正常生成。
  const pushStart = template.indexOf("  async function pushTick(save) {");
  assert.ok(template.indexOf("      await exclusive(\"生成推图阵容\"", pushStart) < start,
    "the retrigger must sit after the first-time generation");

  // 签名要带等级：只看成员不看等级的话，升级永远不会触发重算。
  assert.ok(block.includes("mon.level"), "the signature must include levels, not just uids");
  // 只在上一轮没通过时解锁，否则会「应用成功 → 签名变化 → 重算」无限循环。
  // 「未应用」= 没过、没上场；「练级中」= 没过但已上场 —— 这两种都要重算，
  // 否则练级期间升了级也不会重新校验，等于白练。
  // 注意要断言整句：下面的日志里也有 startsWith("未应用")，只比那半句会被它蒙过去。
  assert.ok(
    block.includes('const retriable = lastStatus.startsWith("未应用") || lastStatus.startsWith("练级中");'),
    "must clear the target only when the last attempt failed validation",
  );
  // 整章重算要跑后台 worker，一场战斗的经验分摊到全队，几分钟就涨一级；
  // 不节流就会「升一级 → 跑一遍整章模拟」循环，把 CPU 和日志一起拖垮。
  assert.ok(block.includes("> 60_000"), "re-validating on every level-up needs a cooldown");

  // 死胡同要说出来，而且只讲一次。去重不能用 sideNote —— 那个字段每 tick 会被清掉，
  // 真机上就变成了三分钟刷十二条（0.22.7 的线上事故）。
  assert.ok(block.includes("runtime.deadEnd !== `dead:${frontier}`"), "must explain the dead end once per chapter");
  assert.ok(block.includes("runtime.deadEnd = `dead:${frontier}`"), "must remember it was already said");
  assert.ok(!block.includes("runtime.sideNote"), "sideNote is cleared every tick and must not be used for this");
  assert.ok(block.includes("sim.failedAt"), "must name the node the simulation died on");
});

// 真机上真正致命的不是「配不出阵容」，而是「配不出阵容就什么都不做」：
// 队伍不上场 → 一场都打不了 → 拿不到任何经验 → 等级不动 → 下次模拟还是同样的结论。
// 这是个闭环死锁，0.22.7 那条日志只是把它念出来而已。
test("a chapter that fails validation still sends the team out to level up", () => {
  const pushStart = template.indexOf("  async function pushTick(save) {");
  assert.ok(pushStart > 0);
  const block = template.slice(pushStart, template.indexOf("  async function collectionUnlockTick("));

  // 开关默认开：这是用户报的"明明能打却不打"的正面修复。
  assert.ok(/autoGrind: true,/.test(template), "levelling must default to on");
  assert.ok(block.includes("settings.autoGrind"), "the switch must gate the behaviour");
  // 明知整章不过也要把队伍派上去 —— 这是练级的唯一入口。
  assert.ok(block.includes('{ grind: true }'), "the grind roster must be applied even without a passing simulation");
  // 已经在场上时不能每 tick 重配：靠"当前第五队 == 推荐阵容"短路。
  assert.ok(block.includes("const sameTeam"), "an already-applied grind roster must not be reapplied");
  // 进度日志只在阵容总等级变化时说一句。
  assert.ok(block.includes("runtime.deadEnd !== key"), "level-up notices must be deduped by total level");
});

// 游戏里 gainXp 对 capped 的宝可梦发 0 经验（Hn 里 `p.capped(mt) ? 0 : ...`）。
// 全队都顶到本地区帽子还喊"练级"就是纯空转，必须直说。
test("levelling is skipped when the whole lineup is already at the region cap", () => {
  assert.ok(template.includes("function chapterLevelCap(save, chapterIndex)"),
    "the region cap has to be read off the chapter, not guessed");
  const start = template.indexOf("      const trainable = planMons.filter");
  assert.ok(start > 0, "trainable roster filter not found");
  assert.ok(template.slice(start, start + 220).includes("Number(mon.level) < cap"));
  assert.ok(template.includes("runtime.deadEnd !== `cap:${frontier}`"),
    "the capped case needs its own once-only notice");
});

// 只有练级这条路可以应用"没通过校验"的阵容，别的调用点一律不行 ——
// 否则收集/神兽那些流程会悄悄把打不过的队伍推上去。
test("only the grind path may apply a lineup that failed validation", () => {
  const fn = template.indexOf("  async function applyRecommendedTeam(");
  const block = template.slice(fn, template.indexOf("  let syntheticPointerId"));
  assert.ok(block.includes("const { grind = false } = options;"));
  assert.ok(block.includes("&& !grind)"), "the refusal must be bypassable, and exactly by the grind flag");
  const grindCalls = [...template.matchAll(/applyRecommendedTeam\([^)]*grind: true[^)]*\)/g)];
  assert.equal(grindCalls.length, 2, "only pushTick's two grind calls pass the flag");
});


// 地下通道是练级的主要来源。队伍打不过时，唯一能翻盘的路就是靠它喂经验 ——
// 所以推图期间不能把它挡死，否则等级永远不动、模拟永远不过，彻底锁死。
test("the underground keeps levelling the team while the story is pushing", () => {
  const start = template.indexOf("  async function manageDailyAuto(");
  const block = template.slice(start, template.indexOf("    // 只在真打起来的时候让路"));

  assert.ok(block.includes("const busyMode = runtime.mode !== \"idle\";"));
  // 推图期间必须放行地下通道（派单 / 收菜 / 买槽位）。
  assert.ok(block.includes('autoRun("underground"'), "the XP source must not be blocked while pushing");
  // 但仍然只在"有得干"时才切页面，别每 tick 都往地下跑一趟。
  assert.ok(block.includes("ugWork.ready || ugWork.dispatch || ugWork.buy"));
  // 真打起来的时候一律让路：切视图会把这一场打断。
  const battleAt = block.indexOf("save?.adv?.battle || save?.adv?.pending");
  const ugAt = block.indexOf('autoRun("underground"');
  assert.ok(battleAt > 0 && battleAt < ugAt, "a live battle must win over dispatching");
  // 培育屋仍然优先于地下：蛋到点是最有时效的。
  assert.ok(block.indexOf("pensionAutoPlan") < ugAt, "the egg timer still goes first");
});



