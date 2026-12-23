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
    // ugSlotBuyLeft 现在会查"买槽位失败后的退避"，这块状态挂在 runtime 上。
    const runtime = {};
    const PENSION_BERRIES = {
      "berry-oran": {}, "berry-pecha": {}, "berry-sitrus": {}, "belue-berry": {},
    };
    const DATA = { evolutions: {} };
    const species = (id) => ({ id, n: String(id), t: ["normal"], s: [1, 1, 1, 1, 1, 1], l: [] });
    const language = () => "zh";
    const t = (key) => key;
    const log = () => {};
    const saveSettings = () => {};
    const jitter = async () => {};
    const sleep = async () => {};
    const pacedClick = async () => true;
    const waitFor = async () => null;
    const exclusive = async () => true;
    ${template.slice(eggStart, eggEnd)}
    ${template.slice(ugStart, ugEnd)}
    ${template.slice(autoStart, autoEnd)}
    return { ugAutoFloor, ugAutoWork, ugNoteDispatch, pensionAutoPlan, pensionBerryPick, ugStartFloors, pensionForecast, ugParisDay, ugSlotBuyLeft, settings };
  `;
  return new Function(source)();
}

const baseSettings = {
  ugAutoFloor: 0,
  ugAutoBuySlot: true,
  autoPension: true,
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

  // issue #1：设成 1 是「固定第 1 层」，不能当成没设（旧写法 wanted > 1 把 1 回退成最高解锁）
  const first = loadAutoMath({ ...baseSettings, ugAutoFloor: 1 });
  assert.equal(first.ugAutoFloor(200), 1);
  assert.equal(first.ugAutoFloor(30), 1);
  assert.equal(first.ugAutoFloor(0), 1);
});

test("underground work only reports when the badge is there and something can be done", () => {
  const api = loadAutoMath({ ...baseSettings });
  assert.equal(api.ugAutoWork({ adv: { badges: [] }, under: { slots: [] } }), null);
  assert.equal(api.ugAutoWork({ adv: { badges: ["Forêt"] } }), null);

  const fresh = api.ugAutoWork(saveWith());
  // running / soonestEnd 是给「等跑完再去看」用的：没有在跑的趟就是 0。
  assert.deepEqual(fresh, { left: 8, ready: 0, freeBays: 1, buy: false, dispatch: true, running: 0, soonestEnd: 0, geodes: 0 });

  // 槽位占满时不能再派
  const busy = api.ugAutoWork(saveWith({
    under: { day: null, sent: 1, slots: [{ id: "a", start: Date.now(), end: Date.now() + 6e5, res: { floors: 500, at: [0, 10] } }], extra: 0, best: 0 },
  }));
  assert.equal(busy.freeBays, 0);
  assert.equal(busy.dispatch, false);
  assert.equal(busy.running, 1);
  assert.ok(busy.soonestEnd > Date.now(), "在跑的趟要给出结束时间，才能算「等多久再来看」");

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

test("hatching does not need the Day Care master switch", () => {
  // 真机 2026-12-05：孵化栏里有一颗蛋过期 14 分钟没人孵 —— 因为「培育屋自动」默认关着，
  // 而孵化被写在了这个总开关后面。蛋到点是必然要发生的事，拖着的唯一后果是孵化栏被占住。
  const api = loadAutoMath({ ...baseSettings, autoPension: false, penAutoHatch: true });
  const now = Date.now();
  const save = saveWith();
  save.pension.eggs = [{ id: 25, hatchAt: now - 1000 }];
  const plan = api.pensionAutoPlan(save, now);
  assert.equal(plan.hatch, true, "a ready egg must hatch even with the master switch off");
  // 但会花资源的动作仍然要总开关开着才允许
  assert.equal(plan.shinyBerry, false, "no berry spending without the master switch");
  assert.equal(plan.berry, false, "no egg-speed berries without the master switch");
  // 主循环也得按同一条口径放行，否则 plan 是对的、却根本轮不到执行
  const auto = template.slice(template.indexOf("async function manageDailyAuto(save) {"), template.indexOf("function renderDailyList()"));
  assert.ok(auto.includes("const hatchOn = Boolean(settings.penAutoHatch"), "the loop must treat hatching as its own switch");
  assert.ok(auto.includes("const pensionAny = pensionOn || hatchOn"), "both switches must feed the same gate");
  assert.ok(auto.includes("if (pensionAny) {"), "the gate must accept either switch, not just the master one");
  assert.ok(!auto.includes("if (pensionOn && Date.now() >= autoReadyAt"), "the master switch alone must not gate hatching");
});

test("a hatch the server refuses backs off instead of hammering the egg", () => {
  // 真机 2026-12-05 13:5x：真实鼠标点下去 300ms 内弹出「无法连接服务器：蛋会等着你，请稍后再试。」，
  // 蛋的 class 还是 `pen-egg ready`、`pension.eggs` 一颗没少。游戏孵蛋要服务器确认
  // （bundle：`F(egg)` → `await la.openEgg(uid)`），离线时点了就是这个结果。
  // 助手原来把这种情况写成「孵化点了，但存档里这颗蛋还没消失」，像自己的 bug；现在分开报 + 退避。
  const tick = template.slice(template.indexOf("async function pensionAutoTick(save) {"), template.indexOf("function autoSkip(reason)"));
  assert.ok(tick.includes("pensionHatchBlocked"), "the hatch action must ask the game whether it refused");
  assert.ok(tick.includes("PENSION_HATCH_BLOCK_MS") && tick.includes("PENSION_HATCH_SOON_MS"),
    "a refusal must start a cooldown, and the short one for 'wait a few minutes'");
  assert.ok(tick.indexOf("pensionHatchBlocked") < tick.indexOf("孵化结果卡"), "the refusal must be checked before waiting for the result card");
  // toast 判据要按节点取，不能拿整页 innerText 去搜（页面上任何地方出现那串字都会误判）。
  // 只认 `.toast`：`#toast` / `[data-toast]` 在游戏包里从来没有过（兼容性自检每次报假缺失），已删。
  const helper = template.slice(template.indexOf("function pensionHatchBlocked()"), template.indexOf("function pensionBlockNote()"));
  const selectorStart = helper.indexOf("querySelectorAll(");
  const selector = helper.slice(selectorStart, selectorStart + 80);
  assert.ok(selector.includes('".toast"'), "the toast must be read from its own container");
  assert.equal(selector.includes("data-toast"), false, "别再把不存在的属性选择器写回去");
  assert.ok(helper.includes("无法连接服务器"), "the offline wording must be recognised");
  // ★ 中文原文是「登录后即可让这颗蛋孵化。」—— 原来那条 `/请先登录/` 是照法语直译瞎猜的，
  // 中文里根本没有这四个字，于是「没登录」一直被记成「孵化点了，但存档里这颗蛋还没消失」。
  assert.ok(helper.includes("登录后即可让这颗蛋孵化"), "the zh sign-in wording must be recognised verbatim");
  assert.equal(helper.includes("请先登录"), false, "别再拿不存在的措辞去匹配");
  // `soon` 这一类原来完全没有：「请稍等：几分钟后再试。」
  assert.ok(helper.includes("请稍等：几分钟后再试"), "the 'try again in a few minutes' wording must be recognised");
  assert.ok(helper.indexOf('return "auth"') < helper.indexOf('return "offline"'), "auth must be checked before the catch-all offline case");
  assert.ok(template.includes('penBlockedOffline:') && template.includes('penBlockedAuth:') && template.includes('penBlockedSoon:'),
    "the panel must explain every refusal");
  // 闸门：被拦下时不再去点
  assert.ok(template.includes("Number(runtime.pensionBlockedUntil || 0) <= Date.now()"), "the gate must respect the cooldown");
});

test("the shiny outcome is the server's roll, so the plan only ever quotes odds", () => {
  // 游戏 0.6.x 起：带 `k` 的新蛋在孵化前必须 `await Cloud.eggOpen({k,id,sp,bx,g})`，
  // 服务器返回的 `s` 写进 `egg.so`；`hatchEgg` 里 `Number.isInteger(ca.so) ? ca.so === 1 : Jo(ca)`
  // —— 有 `so` 就完全用服务器结果，本地哈希只作兜底。
  // 所以本地「这颗会不会闪」已经算不出来了，只能给概率。
  const forecast = template.slice(template.indexOf("function pensionForecast("), template.indexOf("function pensionEggIsShiny("));
  assert.ok(forecast.includes("shiny: null"), "a future egg must not claim an outcome");
  assert.ok(forecast.includes("serverDecided: true"), "and must say who decides");
  assert.equal(forecast.includes("eggRoll(save, k, 0) < rate"), false, "the local roll must not be presented as the result");

  const isShiny = template.slice(template.indexOf("function pensionEggIsShiny("), template.indexOf("// 这颗蛋的异色是不是**还没定"));
  assert.ok(isShiny.includes("Number.isInteger(egg.so)") && isShiny.includes("egg.so === 1"), "a server-answered egg reports the server's answer");
  assert.ok(isShiny.includes("eggServerDecided(egg)) return undefined"), "an unopened server egg is undetermined");

  const decided = template.slice(template.indexOf("function eggServerDecided("), template.indexOf("function pensionAdvice("));
  assert.ok(decided.includes('!("shiny" in egg)'), "legacy eggs with the result written on them are not server-decided");

  // 建议改成比期望，不再数「几颗会闪」。
  const advice = template.slice(template.indexOf("function pensionAdvice("), template.indexOf("function pensionMinutes("));
  assert.ok(advice.includes("expected") && advice.includes("egg.rate"), "advice compares expected odds");
  assert.equal(advice.includes("egg.shiny)"), false, "and never counts local shiny results");
});

test("the shiny berry is fed on expectation, not on a prediction that no longer exists", () => {
  // 原来只在「不吃果是普通、吃一颗就变闪」的那一颗上喂 —— 那个判据是拿本地骰子算的，
  // 服务器一接管就等于瞎喂。`bx` 仍然会随 `eggOpen` 报给服务器（概率 ×2），
  // 只是没法预知翻盘，所以现在不挑蛋：有果、有百变怪、孵化栏没满、层数没到上限就喂。
  const api = loadAutoMath({ ...baseSettings });
  const now = Date.now();
  const save = saveWith();
  save.pension.eggs = [{ id: 25, hatchAt: now + 60_000 }];
  save.items = { "belue-berry": 5 };
  assert.equal(api.pensionAutoPlan(save, now).shinyBerry, true, "a berry in stock with room in the incubator is fed");

  // 层数到上限（SHINY_BERRY_MAX = 4）就不再喂
  const full = saveWith();
  full.pension.eggs = [{ id: 25, hatchAt: now + 60_000 }];
  full.pension.bx = 4;
  full.items = { "belue-berry": 5 };
  assert.equal(api.pensionAutoPlan(full, now).shinyBerry, false, "the game's own cap still applies");

  // 孵化栏满了游戏也不让喂（`usePensionBerry`：`Ra.eggs.length < aa("eggs")`）
  const packed = saveWith();
  packed.pension.open = { eggs: 1, slots: 2 };
  packed.pension.eggs = [{ id: 25, hatchAt: now + 60_000 }];
  packed.items = { "belue-berry": 5 };
  assert.equal(api.pensionAutoPlan(packed, now).shinyBerry, false, "a full incubator leaves nothing to buff");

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
  // 0.22.40 起「每日优先」也会让 busyMode 暂时失效：目标刚开跑、当天糖果 / 团体战 / 方块
  // 还没做完时，先把屏幕让出来把每日跑完，再回去接着推。
  assert.ok(autoBlock.includes('const busyMode = runtime.mode !== "idle" && !hold;'),
    "daily-first suspends busy mode until the dailies are done");
  assert.ok(autoBlock.includes('return autoSkip(t("autoSkipBusy"));'), "busy mode must still skip everything else");
  assert.ok(autoBlock.indexOf("busyMode") < autoBlock.indexOf("autoSkipBusy"), "the pension exception must sit inside the busy branch");
  // 每个功能各有冷却线，谁也不堵谁
  assert.ok(autoBlock.includes('autoReadyAt("pension")'));
  assert.ok(autoBlock.includes('autoReadyAt("underground")'));
  assert.ok(autoBlock.includes("autoRun("));
  // 战斗中让路，但"每日团体战进行中"不算——那条曾经让整个自动化整天轮不到。
  // 261213.3 起只拦 `adv.pending`；`adv.battle` 记成 battleLive，只挡要占整屏的那几件。
  assert.ok(autoBlock.includes('if (save?.adv?.pending) return autoSkip(t("autoSkipBattle"));'));
  assert.ok(autoBlock.includes('autoRun("underground", t("autoUnderground")'));
  assert.ok(autoBlock.includes('autoRun("pension", t("autoPension")'));
});

// 这些选择器是对着游戏包 app.6cf4932077.js 逐个核过的，改这里等于改游戏契约。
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
    // 2026-12-23：远征的「正在战斗中…仍然要派出吗？」确认框（ghost=取消 / primary=仍然派出）
    // 与队伍弹窗里的换人目标（游戏 EventTeam 的同一套 DOM，已在专属队伍编辑器里用着）
    'document.querySelector("#modal-root.open .modal .modal-actions")',
    'actions.querySelector(".btn.ghost")',
    'actions.querySelector(".btn.primary:not([disabled])")',
    'dialog.querySelectorAll("#evt-team .slot.filled[data-uid]")',
    'dialog.querySelectorAll("#evt-pc .pc-cell[data-uid]:not(.evt-lock)")',
    'dialog.querySelector("#evt-team .slot.empty")',
    'readSave()?.eventTeams',
    'teams[`under:${bayIndex}`]',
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

  // 自己记满 8 趟：不再派。
  const spent = loadAutoMath({ ...baseSettings, ugSentDay: day, ugSentCount: 8, ugSentFixDay: day });
  assert.equal(spent.ugAutoWork(save).left, 0, "自己记满 8 趟就不再派");
  assert.equal(spent.ugAutoWork(save).dispatch, false);

  // 昨天的计数不算今天
  const stale = loadAutoMath({ ...baseSettings, ugSentDay: "2000-01-01", ugSentCount: 99 });
  assert.equal(stale.ugAutoWork(save).left, 8);
});

// 真机 2026-12-04：面板写着「今日剩余 7/8 · 槽位 0/1」，助手一趟都没派。
// 根因：游戏团灭时会退还次数（sent 减 1），我们的 ugSentCount 只增不减，
// 虚高到 8 就整天不动。每天允许校正一次，以游戏为准。
test("a counter that drifted above what the game says is corrected once a day", () => {
  const day = loadAutoMath({ ...baseSettings }).ugParisDay();
  // 游戏侧 sent=1 → 还剩 7；我们自己记满 8。
  const save = saveWith({ under: { day, sent: 1, slots: [], extra: 0, best: 0 } });

  const drifted = loadAutoMath({ ...baseSettings, ugSentDay: day, ugSentCount: 8 });
  assert.equal(drifted.ugAutoWork(save).left, 7, "以游戏为准，还能派 7 趟");
  assert.equal(drifted.ugAutoWork(save).dispatch, true);
  assert.equal(drifted.settings.ugSentCount, 1, "把计数校正回游戏侧已用掉的一次");
  assert.equal(drifted.settings.ugSentFixDay, day, "记下今天已经校正过");

  // 校正只有一次：同一天再记满就真的不派了 —— 否则游戏侧压根不记账时会无限派。
  const again = loadAutoMath({ ...baseSettings, ugSentDay: day, ugSentCount: 8, ugSentFixDay: day });
  assert.equal(again.ugAutoWork(save).left, 0, "校正过就不再校正");
  assert.equal(again.settings.ugSentCount, 8, "计数不被改写");

  // 游戏侧本来就没剩，不触发校正。
  const empty = saveWith({ under: { day, sent: 8, slots: [], extra: 0, best: 0 } });
  const full = loadAutoMath({ ...baseSettings, ugSentDay: day, ugSentCount: 8 });
  assert.equal(full.ugAutoWork(empty).left, 0);
  assert.equal(full.settings.ugSentFixDay, undefined, "没得派就不该动设置");
});

// 真机 2026-12-20 07:00（巴黎 00:00 刚换日）：
//   07:00:03 派出第 1 号槽位（今日还肯派 8 趟）
//   07:00:08 我们记的次数和游戏对不上（游戏还剩 7 趟），按游戏的重算一次
// 根因：ugNoteDispatch 先把 ugSentDay 写成今天，再调 ugSelfSent() —— 它看到「今天」就
// 把昨天剩下的计数（7）带过来 +1 = 8，第一趟就被记成满额，下一次只好触发校正。
test("crossing midnight: the first dispatch starts from 0, not from yesterday's counter", () => {
  const api = loadAutoMath({ ...baseSettings, ugSentDay: "2000-01-01", ugSentCount: 7, ugSentFixDay: "2000-01-01" });
  api.ugNoteDispatch();
  assert.equal(api.settings.ugSentDay, api.ugParisDay(), "记到今天");
  assert.equal(api.settings.ugSentCount, 1, "第一趟就是 1，不是 7 + 1");
  api.ugNoteDispatch();
  assert.equal(api.settings.ugSentCount, 2, "同一天继续累加");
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
  // 一天只做一次：靠本地日期标记 + 存档里的 runs，而不是反复读按钮文字。
  // 糖果要看"真打完"（candyFinishedToday / candySkipDay）—— candyRunDay 只是"开过跑"，
  // 中途停下还会出现「继续挑战」，拿它当完成会整天不再进页面（真机卡住就是这么来的）。
  // 261216：新包每天多趟后，完成判据还得看 candy/bloc 存档里的 runs（见 candyDoneToday / blocDoneToday）。
  assert.ok(template.includes("settings.candyPlayedDay === day && candyFinishedToday(save)"));
  assert.ok(template.includes("candyDoneToday(save)") && template.includes("blocDoneToday(save)"));
  assert.ok(template.includes("dailyRunsPerDay(save)"), "卡洛斯后每天多一趟的趟数要从地区通关算出来");
});

// 两个活动页的「今天做过了」和「按钮还没渲染」在 DOM 上长得很像，都表现为「等不到按钮」。
// 分不清就会把一次渲染抖动记成已完成，当天再也不跑 —— 这里钉住三种状态的识别方式。
test("a missing button is only read as done when the game itself says so", () => {
  // 状态判定搬到 candyPageState：四种按钮组合分开认（played / watching / resume / start）。
  const candy = template.slice(
    template.indexOf("  function candyPageState("),
    template.indexOf("  async function candyAutoTick("),
  );
  // 糖果：今天跑完后游戏渲染的是不带 data-cr-go 的禁用按钮，里面带 data-cr-timer 倒计时。
  // 261216：新包把倒计时也挂到了标题栏，必须限定在 .mp-go 按钮里的那个才算打完。
  assert.ok(
    candy.includes('root.querySelector(".mp-go [data-cr-timer]")'),
    "candy must only read the countdown inside the disabled .mp-go button as 'done'",
  );
  assert.ok(
    !candy.includes("const go = document.querySelector(CANDY.go);"),
    "candy must not treat a bare null result as 'done'",
  );

  const bloc = template.slice(
    template.indexOf("  async function blocAutoTick("),
    template.indexOf("  // ── 对战塔（每周）"),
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
  // 主路径上标题页先处理；忙碌分支里那个 force 版本是另一回事（它跑不到标题页那一步，
  // 因为 busy 时 tick 早就 return 了），不能拿它当"过场排在标题页前面"的证据。
  assert.ok(
    tickHead.indexOf("recoverFromTitleScreen") < tickHead.indexOf("if (await tapThroughFx())"),
    "the title screen has to be dealt with first",
  );
  assert.ok(
    tickHead.indexOf("if (await tapThroughFx())") < tickHead.indexOf("const save = readSave();"),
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

  assert.ok(block.includes('current.adv.league ? "联盟" : (candyTower ? "糖果挑战" : "对战塔")'), "must tell league / candy / tower apart");
  assert.ok(block.includes("chapter(Number(current.adv.chapter))?.name"), "must name the real chapter, not the league entrance");
  // 糖果挑战也挂在 adv.tower 上（kind: "candy"），不能一律当成对战塔：
  // 真机 2026-12-05 日志写着「在对战塔里…当前 甲虫徽章」，其实机器在跑糖果第 N 层。
  assert.ok(block.includes('current.adv.tower?.kind === "candy"'), "candy runs must be recognised by tower.kind");
  assert.ok(block.includes("current.candy?.run?.floor"), "and the note must report the real candy floor");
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
  // 0.22.15 把这句抽成了 wasFailing：断言定义 + 用法，两处都得在，
  // 光断言半句会被下面那段诊断日志里的 startsWith("未应用") 蒙过去。
  assert.ok(
    block.includes('const wasFailing = String(runtime.teamStatus || "").startsWith("未应用");'),
    "the failing flag must still come from teamStatus",
  );
  assert.ok(
    block.includes("if (wasFailing && Date.now() - Number(runtime.teamRetryAt || 0) > 60_000)"),
    "must clear the target only when the last attempt failed validation",
  );
  // 整章重算要跑后台 worker，一场战斗的经验分摊到全队，几分钟就涨一级；
  // 不节流就会「升一级 → 跑一遍整章模拟」循环，把 CPU 和日志一起拖垮。
  assert.ok(block.includes("> 60_000"), "re-validating on every level-up needs a cooldown");
  assert.ok(block.includes("runtime.teamRetryAt"), "the cooldown needs its own clock, not the merge with sideNote");

  // 死胡同要说出来，而且只讲一次。去重不能用 sideNote —— 那个字段每 tick 会被清掉，
  // 真机上就变成了三分钟刷十二条（0.22.7 的线上事故）。
  assert.ok(block.includes("runtime.deadEnd !== `dead:${frontier}`"), "must explain the dead end once per chapter");
  assert.ok(block.includes("runtime.deadEnd = `dead:${frontier}`"), "must remember it was already said");
  assert.ok(!block.includes("runtime.sideNote"), "sideNote is cleared every tick and must not be used for this");
  // 诊断要有用：差几个节点、剩多少血、还差多少级，玩家才知道该练到什么程度。
  assert.ok(block.includes("sim.completed}/${sim.total}"), "must say how far the simulation got");
  assert.ok(block.includes("sim.remainingHp"), "must say how close the last fight was");
});

// 上游铁律：整章模拟不通过就不换队 —— 玩家自己去练级，助手只负责判断和报告。
// 0.22.9 曾经在这里"打不过也派上场"，等于绕过模拟替玩家换队；用户明确否掉了。
test("a lineup that failed validation never replaces the player's team", () => {
  const applyStart = template.indexOf("  async function applyRecommendedTeam(");
  const applyBlock = template.slice(applyStart, template.indexOf("  let syntheticPointerId"));

  // 拒绝分支必须无条件：不接受任何参数绕过。
  assert.ok(applyBlock.includes("if (plan.simulation && !plan.simulation.clear) {"),
    "the refusal must be unconditional");
  assert.ok(!applyBlock.includes("grind"), "no bypass flag may survive on this path");

  const pushStart = template.indexOf("  async function pushTick(save) {");
  const pushBlock = template.slice(pushStart, template.indexOf("  async function collectionUnlockTick("));
  // pushTick 里不许有任何"没过也应用"的调用，也不许再出现练级开关。
  assert.ok(!pushBlock.includes("grind: true"), "pushTick must never force-apply a failing lineup");
  assert.ok(!pushBlock.includes("settings.autoGrind"), "the grind switch must be gone, not merely defaulted off");
  assert.ok(!template.includes("autoGrind"), "no leftover switch, label or note");
  // 连败重配保持上游原样：只有我方最低等级不低于对手时才认为是阵容问题。
  assert.ok(pushBlock.includes("ourMin >= enemyMax && series.count >= 3"),
    "the retry gate stays exactly as upstream wrote it");

  // 不换队，但要说清楚差在哪 —— 面板安静才是真机的原始投诉。
  assert.ok(pushBlock.includes("队伍不动"), "the log must say the team is left alone");
  // 「还有没有成长空间」必须看真正上场的第五队。真机 2026-12-04 23:17：第五队六只全 Lv.27
  // （上限也是 27），日志却说「还有 1 只没到 Lv.27」—— planMons 是模拟阵容，混着没上场的个体。
  assert.ok(pushBlock.includes("const teamMons = (save.teamSets?.list?.[4] || [])"), "the cap check reads the real fifth team");
  assert.ok(pushBlock.includes("teamBelowCap(save, teamMons.length ? teamMons : planMons)"), "and falls back to the plan only when the team is empty");
  // 全队顶上限 = 再打 0 经验，等下去不会有变化，必须喊人。
  assert.ok(pushBlock.includes('notifyUser("全队顶到上限了"'), "a fully capped team needs a notification");
});

// 上游 buddyLevelCap 把地区写死成 "kanto"：章节是全局连续编号的（kanto 0-13、
// johto 14-30、hoenn 31-47、sinnoh 48-65、unova 66-83），通关关都后
// adv.unlocked 早就 >13，关都再也找不到下一座道馆 → 恒返回 100。
// 于是"未到本地区徽章上限才轮换"在神奥/合众完全失效，伙伴会挂在一只已经
// 顶帽子（打赢也是 0 经验）的宝可梦身上。这是明显 bug，按用户要求可以改。
test("the buddy cap follows the region the player is actually in", () => {
  const fnStart = template.indexOf("  function buddyLevelCap(save, mon) {");
  assert.ok(fnStart > 0, "buddyLevelCap not found");
  const block = template.slice(fnStart, template.indexOf("  function buddyTrainingCandidates("));

  assert.ok(!/region\s*=\s*save\?\.link\s*\?\s*pokemonHomeRegion\(mon\)\s*:\s*"kanto"/.test(block),
    "the region must not be hardcoded to kanto");
  assert.ok(block.includes("return regionLevelCap(save);"), "the normal path must read the live region cap");
  // link 模式仍按宝可梦归属地区算，跟上游一致。
  assert.ok(block.includes("pokemonHomeRegion(mon)"), "link mode keeps the upstream per-Pokemon rule");

  // regionLevelCap 必须复刻游戏的 nextGymOf：按当前地区 + 未拿到徽章的道馆。
  // 卡洛斯（REGIONS[].everyCap）例外：普通剧情章也封顶 —— 只认 gym 会跳过密阿雷市（22）
  // 直接取岩壁徽章（32），真机 2026-12-08 就是这么报错的。
  const capStart = template.indexOf("  function regionEveryChapterCap(region) {");
  assert.ok(capStart > 0, "regionEveryChapterCap not found");
  const capBlock = template.slice(capStart, template.indexOf("  function currentRegion("));
  assert.ok(capBlock.includes('(everyCap || (item.steps || []).some((step) => step.kind === "gym"))'),
    "everyCap regions must count non-gym chapters too");
  assert.ok(capBlock.includes("DATA.regionEveryCaps"), "everyCap must come from the generated game data");
  assert.ok(capBlock.includes("step.kind === \"gym\" && step.champion && badges.includes(step.badge)"), "must skip league chapters whose champion badge is owned");
  assert.ok(capBlock.includes("item.region === region"), "must stay inside the current region");
  assert.ok(capBlock.includes("levelCap"), "must read the cap off the chapter data, not guess");
  // 两个入口都得走同一条判定，不能有一条还在按 gym 硬筛。
  const levelCapBlock = template.slice(template.indexOf("  function regionLevelCap(save) {"), template.indexOf("  function currentRegion("));
  assert.ok(levelCapBlock.includes("nextCapChapter(save, region)"), "regionLevelCap must delegate to nextCapChapter");
  assert.ok(block.includes("nextCapChapter(save, home)"), "link mode must delegate to nextCapChapter too");
});

// 地下通道是练级的主要来源。队伍打不过时，唯一能翻盘的路就是靠它喂经验 ——
// 所以推图期间不能把它挡死，否则等级永远不动、模拟永远不过，彻底锁死。
// 真机 2026-12-05：面板写着「战斗进行中，等这一场打完」，一整天一次都没动。
// 实测那个判据永远成立 —— 推图时每 500ms 读一次存档、连采 60 次，`adv.battle` 100% 为真，
// 战斗一场接一场没有空档。所以"战斗里让路"在推图模式下等价于"永远让路"。
test("the underground keeps levelling the team while the story is pushing", () => {
  const start = template.indexOf("  async function manageDailyAuto(");
  const block = template.slice(start, template.indexOf("    // 只在真打起来的时候让路"));

  // 每日优先挡着的时候 busyMode 要失效（否则糖果 / 团体战 / 方块永远轮不到）。
  assert.ok(block.includes('const busyMode = runtime.mode !== "idle" && !hold;'),
    "the daily-first hold must be able to suspend busy mode");
  // 推图期间必须放行地下通道（派单 / 收菜 / 买槽位）。
  assert.ok(block.includes('autoRun("underground"'), "the XP source must not be blocked while pushing");
  // 但仍然只在"有得干"时才切页面，别每 tick 都往地下跑一趟。
  assert.ok(block.includes("ugWork.ready || ugWork.dispatch || ugWork.buy"));
  // `adv.battle` 不许当让路判据：它在推图里恒为真（60/60 采样）。
  assert.equal(block.indexOf("save?.adv?.battle"), -1,
    "adv.battle is always set while pushing, so it can never gate the daily tasks");
  // 仍然避让当场要做选择的状态（碑文这类），并且要排在派单之前。
  assert.ok(block.includes('if (save?.adv?.pending) return autoSkip(t("autoSkipBattle"));'), "a pending choice still wins");
  assert.ok(block.indexOf("save?.adv?.pending") < block.indexOf('autoRun("underground"'),
    "the pending guard must stay ahead of the dispatch");
  // 培育屋仍然优先于地下：蛋到点是最有时效的。
  assert.ok(block.indexOf("pensionAutoPlan") < block.indexOf('autoRun("underground"'), "the egg timer still goes first");
});

// 外层放行了，里层还得放行一次 —— 两个 tick 自己也有一句同样的判据，
// 只改外层等于白改（0.22.28 之前就是这么互相抵消的）。
test("the daily ticks themselves only yield to a pending choice, not to a battle", () => {
  const blocks = [
    ["pensionAutoTick", "  async function pensionAutoTick(", "  // 调度：跟 manageBuddy 一个路子"],
    ["undergroundAutoTick", "  async function undergroundAutoTick(", "  // 干完活把界面还给冒险页"],
  ];
  for (const [name, from, to] of blocks) {
    const start = template.indexOf(from);
    assert.ok(start > 0, `${name} not found`);
    const body = template.slice(start, template.indexOf(to, start));
    assert.ok(!body.includes("save.adv?.battle"), `${name} must not bail on a live battle`);
    assert.ok(body.includes("if (save.adv?.pending) return false;"), `${name} must still bail on a pending choice`);
    assert.ok(body.includes("gameOverlayOpen()"), `${name} must still bail on a real overlay`);
  }
});

// 推图时面板要能说清楚培育屋在等什么 —— 否则「卡着」和「在等倒计时」长得一模一样。
test("the panel explains what the incubator is waiting for on both paths", () => {
  assert.ok(template.includes("function notePensionWait("), "the waiting text needs one shared helper");
  const fn = template.slice(
    template.indexOf("  function notePensionWait("),
    template.indexOf("  async function pensionAutoTick("),
  );
  assert.ok(fn.includes('t("pensionWaiting")'), "must say how long until the next egg");
  assert.ok(fn.includes('t("autoSkipPension")'), "must fall back when there is nothing pending");
  const manager = template.slice(
    template.indexOf("  async function manageDailyAuto("),
    template.indexOf("  function renderPanel("),
  );
  assert.equal((manager.match(/notePensionWait\(save/g) || []).length >= 2, true, "both the idle and the push path must write it");
  const busyAt = manager.indexOf("if (busyMode) {");
  const idleAt = manager.indexOf("// 只在真打起来的时候让路");
  assert.ok(busyAt > 0 && idleAt > busyAt, "both branches must be locatable");
  assert.ok(manager.slice(busyAt, idleAt).includes("notePensionWait(save"), "the push path must say what it is waiting for");
  assert.ok(manager.slice(idleAt).includes("notePensionWait(save"), "the idle path must say what it is waiting for");
});

// 真机 2026-12-05 08:48：用户看到「收集」变空闲，分不清是跑完了、被停了，还是卡住了。
// 三种结局必须在日志里长得不一样。
test("finishing the dex collection reads differently from stopping it", () => {
  // 正常收工：写「完成」，并且说清楚剩下的目标为什么抓不了。
  assert.ok(template.includes("图鉴收集完成："), "a finished collection has to say 完成");
  assert.ok(!template.includes('log("没有可自动刷取的缺失目标，已进入等待状态")'),
    "the old line was indistinguishable from a stop");
  assert.ok(template.includes("剩余只能靠进化"), "must say why nothing is left to farm");

  // 手动停止：写清楚停的是哪条线，且不能出现「完成」二字。
  const stop = template.slice(
    template.indexOf('  function stopMode(reason = "") {'),
    template.indexOf("  async function copyTeam()"),
  );
  // 人点的停止才写「点了「停止」」；自动收工写自己的原因（见下一条用例）。
  assert.ok(stop.includes('${reason || "点了「停止」"}'), "a stop must name itself");
  assert.ok(!stop.includes("完成"), "a stop must never read like a completion");
  for (const label of ["推图", "普通图鉴收集", "神兽收集", "协同收集"]) {
    assert.ok(stop.includes(label), `stop must be able to name ${label}`);
  }
});




// 真机 2026-12-06 14:56：换完实例后助手去开团体战页超时，
// 一条「等待raid页面超时」把整条推图按成 paused，还得手动点启动。
// 团体战是每天一次的软任务 —— 打不开就推迟，绝不能牵连主线。
test("a daily raid page that will not open defers instead of killing the task", () => {
  const start = template.indexOf('exclusive(language() === "en" ? "Check daily raid"');
  assert.ok(start > 0, "daily raid check not found");
  // 切到第一个 entry 判断为止：deferDailyRaidCheck 在 catch 里出现过，不能拿它当终点。
  const block = template.slice(start, template.indexOf('if (entry.type === "login")', start));
  assert.ok(block.includes('await openScreen("raid")'), "the page still gets opened");
  assert.ok(block.includes("} catch (error) {"), "but a failed open must be caught");
  const catchAt = block.indexOf("} catch (error) {");
  const deferAt = block.indexOf("deferDailyRaidCheck(", catchAt);
  assert.ok(deferAt > catchAt, "and it must defer rather than throw");
  assert.ok(block.slice(catchAt).includes("return;"), "must return after deferring");
});

// 真机 2026-12-07：用户明确要求「过关后自动关闭推关功能，进入空闲就行」。
// 所以这里既不能自动转收集，也不能把收工写成「点了「停止」」——那句话会让人以为有人按了按钮。
test("finishing a region stops push mode and says why", () => {
  const start = template.indexOf("    if (frontier === finalRegionChapter?.index && finalBadge && save.adv.badges?.includes(finalBadge)) {");
  assert.ok(start > 0, "the region-complete branch must exist");
  const block = template.slice(start, template.indexOf('    if (save.adv.chapter !== frontier && !runtime.busy) {', start));
  assert.ok(block.includes('stopMode("本地区已通关")'), "it must stop push mode with an explicit reason");
  assert.ok(!block.includes('startMode("collect")'), "the user asked for idle, not an automatic hand-over to collection");
  // 收工原因必须能传进日志：只有人点的「停止」才写「点了「停止」」。
  const stop = template.slice(template.indexOf("  function stopMode(reason = \"\") {"), template.indexOf("  async function copyTeam() {"));
  assert.ok(stop.includes('function stopMode(reason = "")'), "stopMode must accept a reason");
  assert.ok(stop.includes('reason || "点了「停止」"'), "an automatic stop must not claim a button was pressed");
});

// 真机 2026-12-23 23:46:03 → 00:18:03：地下通道派第 2 号槽位时选队弹窗卡了 32 分钟 ——
// 弹窗里只剩 1 只、出发键灰着、runtime.busy 不释放、日志一条不出。原因是标签页切到后台，
// 浏览器把 setTimeout 节流到分钟级，而补员走 dragPokemon（每条 5 个计时器 + 落点几何），
// 撤人 + 补人被拉成半小时；回到前台 waitFor 超时才抛出来。
// 现在：补员改成点一下 PC 卡片（ugTapPokemon，游戏 pointerup 判定没移动就是点选加入），
// 循环带上限，后台不开选队弹窗、不派；半路切后台的走「关弹窗、不退避」那条收尾。
test("expedition team repair taps to add, is capped, and never opens the picker in a background tab", async () => {
  const source = template.slice(
    template.indexOf("  const UG_TEAM_ADD_TRIES = 6;"),
    template.indexOf("  async function ugBattleConfirm("),
  );
  assert.ok(source.length > 0, "ugSafeExpeditionTeam block not found");

  function loadSafeTeam({ hidden = false, dragEffect = "remove", tapEffect = "add" } = {}) {
    const deps = `
      let team = ["100", "101"];
      const calls = { drags: [], taps: [] };
      const pcCells = ["100", "101", "102", "103", "104"].map((uid) => ({ dataset: { uid } }));
      const dialog = {
        querySelectorAll(selector) {
          if (selector === "#evt-team .slot.filled[data-uid]") return team.map((uid) => ({ dataset: { uid } }));
          if (selector === "#evt-pc .pc-cell[data-uid]:not(.evt-lock)") return pcCells;
          return [];
        },
        querySelector(selector) {
          if (selector === "#evt-pc") return {};
          const onTeam = selector.match(/^#evt-team \\[data-uid="(.+)"\\]$/);
          if (onTeam) return team.includes(onTeam[1]) ? { dataset: { uid: onTeam[1] } } : null;
          const onPc = selector.match(/^#evt-pc \\.pc-cell\\[data-uid="(.+)"\\]$/);
          if (onPc) return pcCells.find((cell) => cell.dataset.uid === onPc[1]) || null;
          return null;
        },
        classList: { contains: () => true },
      };
      const document = { hidden: ${hidden} };
      const CSS = { escape: (value) => String(value) };
      const ugPickerTeam = () => [...team];
      const dragPokemon = async (slot, grid, label, allowed) => {
        if (!allowed()) return;
        calls.drags.push(slot.dataset.uid);
        ${dragEffect === "remove" ? "team = team.filter((uid) => uid !== slot.dataset.uid);" : ""}
      };
      const ugTapPokemon = async (cell) => {
        calls.taps.push(cell.dataset.uid);
        ${tapEffect === "add" ? "if (!team.includes(cell.dataset.uid)) team.push(cell.dataset.uid);" : ""}
        ${tapEffect === "replace" ? "team = [cell.dataset.uid];" : ""}
      };
      const waitFor = async (getter) => {
        const value = getter();
        if (!value) throw new Error("等待超时");
        return value;
      };
    `;
    return new Function(`
      ${deps}
      ${source}
      return { ugSafeExpeditionTeam, UG_TEAM_ADD_TRIES, calls, dialog, teamNow: () => [...team] };
    `)();
  }

  // 正常：撤掉正在出战的 100（拖），再点一下 102 补回 2 只（点选），返回 true。
  const ok = loadSafeTeam();
  const okResult = await ok.ugSafeExpeditionTeam(ok.dialog, new Set(["100"]));
  assert.equal(okResult, true, "the repaired team must be accepted");
  assert.deepEqual(ok.calls.drags, ["100"], "only the road member gets dragged out");
  assert.deepEqual(ok.calls.taps, ["102"], "one tap per refill — the team only needed one more");
  assert.deepEqual(ok.teamNow(), ["101", "102"]);

  // 点进去被顶掉（长度不涨）：循环必须封顶并返回 false，交给 ugDispatchBay 关弹窗。
  const stuck = loadSafeTeam({ tapEffect: "replace" });
  const stuckResult = await stuck.ugSafeExpeditionTeam(stuck.dialog, new Set(["100"]));
  assert.equal(stuckResult, false, "a refill that never grows the team must fail, not loop");
  assert.equal(stuck.calls.taps.length, stuck.UG_TEAM_ADD_TRIES, "the refill loop is capped by UG_TEAM_ADD_TRIES");

  // 后台标签页：一开始就认输，不拖也不点。
  const hidden = loadSafeTeam({ hidden: true });
  const hiddenResult = await hidden.ugSafeExpeditionTeam(hidden.dialog, new Set(["100"]));
  assert.equal(hiddenResult, false);
  assert.deepEqual(hidden.calls, { drags: [], taps: [] }, "nothing may be touched while the tab is hidden");

  // 静态契约：无上限 while 已删；点选加入 + 后台闸门 + 切后台收尾都在；全文件仍只有一处 .click()。
  assert.ok(!template.includes("while (ugPickerTeam(dialog).length < size)"), "the unbounded refill loop must be gone");
  assert.ok(template.includes("async function ugTapPokemon(cell)"), "tap-to-add must exist");
  assert.ok(template.includes("if (document.hidden) break;"), "the dispatch loop must stand down in background tabs");
  assert.ok(template.includes('log("地下通道：切到后台被浏览器降速，选队弹窗先关上，回到前台再派")'),
    "a mid-flow switch to background must close the picker without blocking for an hour");
  assert.ok(source.includes("if (document.hidden) return false;"), "the repair itself bails out when the tab goes hidden");
  assert.equal(template.match(/\.click\(\)/g).length, 1, "still a single .click() in the whole file");
});

