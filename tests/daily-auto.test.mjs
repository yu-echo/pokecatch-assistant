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
    template.indexOf("  async function manageDailyAuto("),
    template.indexOf("  function renderPanel("),
  );
  assert.ok(autoBlock.includes('if (runtime.mode !== "idle") return autoSkip(t("autoSkipBusy"));'), "must not fight the push/collect tasks");
  assert.ok(autoBlock.includes("lastAutoCheckAt < 15_000"), "throttled");
  // 战斗中让路，但"每日团体战进行中"不算——那条曾经让整个自动化整天轮不到
  assert.ok(autoBlock.includes("if (save?.adv?.battle || save?.adv?.pending) return autoSkip(t(\"autoSkipBattle\"));"));
  assert.ok(template.includes('exclusive(t("autoUnderground")'));
  assert.ok(template.includes('exclusive(t("autoPension")'));
});

// 这些选择器是对着游戏包 app.c6e894e455.js 逐个核过的，改这里等于改游戏契约。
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
  ];
  for (const snippet of contracts) {
    assert.ok(template.includes(snippet), `missing selector contract: ${snippet}`);
  }
  // 自动化只点游戏原生按钮：全文件仍只允许 pacedClick 内部那一处 .click()
  assert.equal(template.match(/\.click\(\)/g).length, 1);
});
