import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 261224.3：任务队列 / 追捕队列 / 指定道具刷取 / 游走传说（第一批）。
// 纯函数与状态机在这里跑；界面只做静态契约（按钮 id、data-act、双语文案、只读函数不碰存档）。
const source = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");
const marker = "const DATA = ";
const start = source.indexOf(marker) + marker.length;
const end = source.indexOf(";", start);
const data = JSON.parse(source.slice(start, end));
const textStart = source.indexOf("const TEXT = ") + "const TEXT = ".length;
const textEnd = source.lastIndexOf(";", source.indexOf("const DEFAULT_SETTINGS", textStart));
const TEXT = vm.runInThisContext(`(${source.slice(textStart, textEnd)})`);

function block(name) {
  let at = source.indexOf("function " + name + "(");
  assert.ok(at > 0, "找不到 function " + name);
  if (source.slice(at - 6, at) === "async ") at -= 6;
  let paren = 0;
  let pi = source.indexOf("(", at);
  for (; pi < source.length; pi += 1) {
    if (source[pi] === "(") paren += 1;
    else if (source[pi] === ")") { paren -= 1; if (!paren) break; }
  }
  let depth = 0;
  let i = source.indexOf("{", pi);
  for (; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") { depth -= 1; if (!depth) break; }
  }
  return source.slice(at, i + 1);
}

function sandboxWith(names, extra = {}) {
  const sandbox = { result: null, ...extra };
  vm.createContext(sandbox);
  vm.runInContext(`${names.map(block).join("\n")}\nresult = { ${names.join(", ")} };`, sandbox);
  return { api: sandbox.result, sandbox };
}

function queueHarness() {
  const calls = [];
  const settings = {
    taskQueue: [],
    taskQueueRun: { active: false, paused: false, index: 0, currentId: "", spentMs: 0, startedAt: 0 },
  };
  const sandbox = {
    settings,
    TASK_QUEUE_TYPES: ["push", "collect", "roaming", "combined", "mega", "hunt"],
    runtime: { mode: "idle", paused: false },
    log: (message, level) => calls.push({ message, level }),
    t: (key) => TEXT.zh[key] || key,
    saveSettings: () => {},
    renderTaskQueue: () => {},
    startMode: (mode) => calls.push({ startMode: mode }),
    readSave: () => ({ adv: { chapter: 0, unlocked: 0 }, dex: {} }),
    huntPendingIds: () => [25],
    language: () => "zh",
    result: null,
  };
  vm.createContext(sandbox);
  const names = ["taskQueueLabel", "taskQueueRun", "taskQueueUsedMs", "taskQueueAdd", "taskQueueRemove", "taskQueueHandleStop",
    "taskQueueBudgetTick", "taskQueueTick", "taskQueueStart", "taskQueuePause", "taskQueueSkip", "taskQueueClear"];
  vm.runInContext(`${names.map(block).join("\n")}\nresult = { ${names.join(", ")} };`, sandbox);
  return { api: sandbox.result, settings, calls, sandbox };
}

test("任务队列：加项 / 预算夹取 / 顺序启动 / 预算到点换下一项", () => {
  const { api, settings, calls, sandbox } = queueHarness();
  const first = api.taskQueueAdd("push", 30);
  const second = api.taskQueueAdd("collect", 0);
  const third = api.taskQueueAdd("hunt", 99999);
  assert.equal(settings.taskQueue.length, 3);
  assert.equal(first.minutes, 30);
  assert.equal(second.minutes, 0, "0 = 不限时");
  assert.equal(third.minutes, 1440, "预算封顶 1440 分钟");
  assert.equal(api.taskQueueAdd("nope", 5), null, "不认识的类型拒绝入队");
  assert.match(first.id, /^t[0-9a-z]+$/);

  settings.taskQueueRun.active = true;
  api.taskQueueTick(1000);
  assert.equal(calls.at(-1).startMode, "push");
  assert.equal(settings.taskQueueRun.active, true);
  assert.equal(settings.taskQueueRun.index, 0);
  assert.equal(settings.taskQueueRun.currentId, first.id);
  assert.equal(settings.taskQueueRun.startedAt, 1000);

  // 没到预算：不换项。
  sandbox.runtime.mode = "push";
  assert.equal(api.taskQueueBudgetTick(1000 + 29 * 60000), false);
  // 到预算：stopMode 带原因 → 记账挪到下一项。
  const before = calls.length;
  sandbox.stopMode = (reason) => { calls.push({ stopMode: reason }); api.taskQueueHandleStop(reason); sandbox.runtime.mode = "idle"; };
  assert.equal(api.taskQueueBudgetTick(1000 + 30 * 60000), true);
  assert.ok(calls.slice(before).some((item) => item.stopMode && item.stopMode.includes("预算 30 分钟")));
  assert.equal(settings.taskQueueRun.index, 1);
  assert.equal(settings.taskQueueRun.spentMs, 0, "换项后预算归零");
  assert.equal(settings.taskQueueRun.currentId, "");
});

test("任务队列：人点停止 = 暂停在当前项并记已用时间；再启动从这一项接着算", () => {
  const { api, settings, calls, sandbox } = queueHarness();
  api.taskQueueAdd("push", 10);
  api.taskQueueAdd("collect", 10);
  settings.taskQueueRun.active = true;
  api.taskQueueTick(0);
  sandbox.runtime.mode = "push";
  settings.taskQueueRun.startedAt = Date.now() - 4 * 60000;
  assert.equal(api.taskQueuePause(), true);
  assert.equal(settings.taskQueueRun.paused, true);
  assert.ok(settings.taskQueueRun.spentMs >= 4 * 60000 && settings.taskQueueRun.spentMs < 4.2 * 60000, "暂停时把约 4 分钟记进 spentMs");
  assert.equal(settings.taskQueueRun.startedAt, 0);
  assert.equal(settings.taskQueueRun.index, 0, "暂停不换项");
  assert.equal(sandbox.runtime.paused, true);

  // 暂停期间不消耗预算、也不启动下一项。
  assert.equal(api.taskQueueBudgetTick(1000 + 10 * 60000), false);
  assert.equal(api.taskQueueTick(1000 + 10 * 60000), false);

  // 恢复：预算从 4 分钟接着算，到 6 分钟后才满 10 分钟。
  api.taskQueueStart();
  assert.equal(settings.taskQueueRun.paused, false);
  assert.equal(sandbox.runtime.paused, false);
  sandbox.runtime.mode = "push";
  settings.taskQueueRun.startedAt = 2000;
  assert.equal(api.taskQueueBudgetTick(2000 + 5 * 60000), false, "4 + 5 = 9 分钟，还没到 10");
  assert.ok(api.taskQueueRun().spentMs >= 4 * 60000 && api.taskQueueRun().spentMs < 4.2 * 60000);
  const reasonCalls = calls.filter((item) => item.stopMode).length;
  // 第 6 分钟到点（这里不走 stopMode 的测试替身，直接看已用时间）。
  assert.ok(api.taskQueueUsedMs(settings.taskQueueRun, 2000 + 6 * 60000) >= 10 * 60000);
  assert.equal(reasonCalls, 0);
});

test("任务队列：跑完自动收队 / 追捕项队列为空时自动跳过 / 清空重置", () => {
  const { api, settings, calls, sandbox } = queueHarness();
  api.taskQueueAdd("hunt", 0);
  api.taskQueueAdd("push", 0);
  settings.taskQueueRun.active = true;
  sandbox.huntPendingIds = () => [];
  api.taskQueueTick(0);
  assert.equal(settings.taskQueueRun.index, 1, "追捕队列空 → 跳过该项");
  assert.equal(calls.some((item) => item.startMode === "hunt"), false);
  assert.equal(calls.at(-1).startMode, "push", "跳过之后直接启动下一项");
  assert.equal(settings.taskQueueRun.active, true);
  assert.ok(calls.some((item) => item.message && item.message.includes("追捕队列是空的")));

  // 指针已经在末尾：再 tick 一次就收队。
  settings.taskQueueRun.index = 2;
  settings.taskQueueRun.currentId = "";
  api.taskQueueTick(0);
  assert.equal(settings.taskQueueRun.active, false);
  assert.ok(calls.at(-1).message.includes("全部跑完"));

  const before = settings.taskQueue.length;
  api.taskQueueAdd("push", 0);
  api.taskQueueAdd("mega", 5);
  assert.equal(settings.taskQueue.length, before + 2);
  api.taskQueueRemove(0);
  assert.equal(settings.taskQueue.length, before + 1);
  assert.equal(settings.taskQueue.at(-1).type, "mega");
  api.taskQueueClear();
  assert.equal(settings.taskQueue.length, 0);
  assert.equal(settings.taskQueueRun.active, false);
});

test("任务队列：start 时自动收工（有原因）前进一格，跳过当前也是前进", () => {
  const { api, settings } = queueHarness();
  api.taskQueueAdd("push", 0);
  api.taskQueueAdd("collect", 0);
  settings.taskQueueRun.active = true;
  api.taskQueueTick(0);
  assert.equal(settings.taskQueueRun.index, 0);
  api.taskQueueHandleStop("本地区已通关");
  assert.equal(settings.taskQueueRun.index, 1);
  assert.equal(settings.taskQueueRun.paused, false);
  // 用户停止（无原因）只暂停。
  api.taskQueueHandleStop("");
  assert.equal(settings.taskQueueRun.paused, true);
  assert.equal(settings.taskQueueRun.index, 1);
});

test("追捕队列：未抓到的排在最前（压过手动目标），抓到的自动出队", () => {
  const names = ["planPriority", "huntPendingIds"];
  const settings = { regionScope: "all", customRegions: [], manualTargets: [10], huntQueue: [25, 26] };
  const { api } = sandboxWith(names, {
    settings,
    species: (id) => data.species[id] || null,
    collectionPlanEfficiency: () => 1,
    collectionRegionRank: () => 0,
    isCaught: (save, id) => Number(save?.dex?.[id]?.caught || 0) > 0,
  });
  const save = { adv: { chapter: 0, unlocked: 0, badges: [] }, dex: { 25: { caught: 1 } } };
  assert.deepEqual(api.huntPendingIds(save), [26]);
  const plan = (id, weatherLimited = false) => ({ speciesId: id, chapter: 0, weatherLimited });
  // 26 在追捕队列里（索引 1），压过手动目标 10 和普通目标 99。
  assert.ok(api.planPriority(save, plan(26))[0] < api.planPriority(save, plan(10))[0]);
  assert.ok(api.planPriority(save, plan(10))[0] < api.planPriority(save, plan(99))[0]);
  // 队列内部按顺序：25（索引 0）在 26 前面。
  assert.ok(api.planPriority(save, plan(25))[1] < api.planPriority(save, plan(26))[1]);
  // 不在队列里的目标不受影响。
  assert.equal(api.planPriority(save, plan(99))[0], 2);
  assert.ok(block("collectionQueueSignature").includes("(settings.huntQueue || []).join"));
  assert.ok(block("planPriority").includes("const huntIndex = (settings.huntQueue || []).indexOf(plan.speciesId)"));
});

test("指定道具刷取：选中项并入 orbFarmNeeds，已有或被赠礼的不再刷", () => {
  const names = ["itemFarmKey", "orbFarmNeeds", "conditionLeaves"];
  const settings = { itemFarmKey: "light-stone" };
  const stubs = {
    settings,
    DATA: data,
    ROAD_ITEM_NAMES: { "light-stone": ["光明石", "Light Stone"], "dark-stone": ["黑暗石", "Dark Stone"] },
    ROAD_ITEM_SOURCES: data.roadItemSources,
    regionInCollectionScope: () => true,
    isSpecialComplete: () => true,
    specialItemHeld: (save, key) => Number(save?.items?.[key] || 0) > 0,
    language: () => "zh",
    conditionLeaves: (condition) => (condition ? (condition.kind === "all" ? (condition.list || []).flatMap(stubs.conditionLeaves) : [condition]) : []),
  };
  const { api } = sandboxWith(names, stubs);
  const baseSave = { adv: { gifts: {} }, items: {}, link: null };
  assert.equal(api.itemFarmKey(baseSave), "light-stone");
  assert.ok(api.orbFarmNeeds(baseSave).some((entry) => entry.key === "light-stone"), "选中道具进需求表");
  // 拿到了 → 需求清掉。
  assert.equal(api.itemFarmKey({ adv: { gifts: {} }, items: { "light-stone": 1 } }), "");
  assert.ok(!api.orbFarmNeeds({ adv: { gifts: {} }, items: { "light-stone": 1 } }).some((entry) => entry.key === "light-stone"));
  // 赠礼拿过 → 也不再刷。
  assert.equal(api.itemFarmKey({ adv: { gifts: { "light-stone": true } }, items: {} }), "");
  // 精英战道具不归 orbFarm 管。
  settings.itemFarmKey = "prison-bottle";
  assert.equal(api.itemFarmKey(baseSave), "");
  assert.ok(block("orbFarmNeeds").includes("itemFarmKey(save)"));
});

test("指定道具刷取：报告按可到达 / 步数排序，标出未解锁 / 缺徽章，精英只给条件", () => {
  const names = ["itemFarmReport", "itemKeyLabel", "roadItemName"];
  const ROAD_ITEM_NAMES = { "light-stone": ["光明石", "Light Stone"], "dark-stone": ["黑暗石", "Dark Stone"] };
  const { api } = sandboxWith(names, {
    DATA: data,
    ROAD_ITEM_NAMES,
    ROAD_ITEM_SOURCES: data.roadItemSources,
    ELITE_ITEM_SOURCES: data.eliteItemSources,
    ELITE_ITEM_NAMES: { "prison-bottle": ["惩戒之瓶", "Prison Bottle"] },
    ITEM_FARM_BATTLE_SEC: 15,
    language: () => "zh",
    chapter: (index) => data.chapters[index] || null,
    roadItemName: (key) => ROAD_ITEM_NAMES[key]?.[0] || key,
    ownsSpecialPrerequisite: () => true,
    specialItemHeld: () => false,
    specialConditionStatus: () => ({ met: false, reason: "需要 3 枚徽章" }),
  });
  const save = { adv: { unlocked: 70, badges: [] }, items: {}, link: null };
  const light = api.itemFarmReport(save, "light-stone");
  assert.equal(light.label, "光明石");
  assert.equal(light.road.length, 1);
  assert.equal(light.road[0].chapter, 69);
  assert.equal(light.road[0].unlocked, true);
  assert.equal(light.road[0].badgeOk, false, "需要 Maître Unys 徽章而存档没有");
  assert.equal(light.road[0].seconds, (light.road[0].step + 1) * 15);
  assert.ok(Math.abs(light.road[0].perHour - 3600 / light.road[0].seconds) < 1e-9);
  assert.equal(light.elite.length, 0);

  const bottle = api.itemFarmReport(save, "prison-bottle");
  assert.equal(bottle.label, "惩戒之瓶");
  assert.equal(bottle.road.length, 0);
  assert.equal(bottle.elite.length, 1);
  assert.equal(bottle.elite[0].met, false);
  assert.ok(bottle.elite[0].reason.includes("徽章"));

  // 同一个道具两处掉落：都已解锁时，步数少的排前面。
  const dark = api.itemFarmReport({ adv: { unlocked: 101, badges: ["Maître Unys"] }, items: {}, link: null }, "dark-stone");
  assert.equal(dark.road.length, 1);
  assert.equal(dark.road[0].badgeOk, true);
  assert.ok(block("itemFarmHtml").includes('id="pca-item-farm"'));
  assert.ok(block("itemFarmHtml").includes("itemFarmNote"));
});

test("游走传说：8 只按优先级排，标出当前地图 / 剩余分钟 / 天气 / 联盟门槛", () => {
  const names = ["roamersReport"];
  const { api, sandbox } = sandboxWith(names, {
    DATA: data,
    species: (id) => data.species[id] || null,
    chapter: (index) => data.chapters[index] || null,
    roamingPriorityIds: () => data.roamingGroups.flatMap(({ ids }) => ids),
    roamingCaughtStatus: (save, id) => ({ caught: Array.isArray(save?.dex?.[id]?.caught) ? save.dex[id].caught : Number(save?.dex?.[id]?.caught || 0) > 0 }),
    regionInCollectionScope: () => true,
    sourceWeatherLabel: (key) => ({ storm: "雷雨", sun: "大晴", rain: "下雨", breeze: "微风", gale: "强风" }[key] || key),
  });
  const now = new Date(2026, 11, 24, 12, 0, 0).getTime();
  const save = {
    adv: { chapter: 14, unlocked: 14, badges: ["Maître Johto"] },
    dex: { 243: { caught: 1 } },
    roam: { at: { 244: { ch: 16, until: now + 25 * 60000, zone: "桧皮镇" } } },
  };
  const rows = api.roamersReport(save, now);
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((row) => row.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  const raikou = rows.find((row) => row.id === 243);
  assert.equal(raikou.caught, true);
  assert.equal(raikou.weather, "storm");
  const entei = rows.find((row) => row.id === 244);
  assert.equal(entei.status, "active");
  assert.equal(entei.chapter, 16);
  assert.equal(entei.chapterName, data.chapters[16].name);
  assert.equal(entei.zone, "桧皮镇");
  assert.equal(entei.leftMin, 25);
  assert.equal(entei.weatherLabel, "大晴");
  // 丰缘的拉帝亚斯：Johto 联盟已过但没 Maître Hoenn → locked。
  const latias = rows.find((row) => row.id === 380);
  assert.equal(latias.status, "locked");
  assert.ok(latias.unlock.includes("Hoenn"));
  // 未出现时状态是 waiting，仍带需要的天气。
  assert.equal(rows.find((row) => row.id === 245).status, "waiting");
  assert.equal(rows.find((row) => row.id === 245).weather, "rain");
  assert.equal(sandbox.result !== null, true);
});

test("游走传说护栏：带大师球拒绝启动；没带大师球启动 roaming 并记下当前章节", () => {
  const names = ["startRoamAuto"];
  const calls = { log: [], notify: [], startMode: [] };
  let save = { items: { "master-ball": 2 }, adv: { chapter: 3 } };
  const sandbox = {
    readSave: () => save,
    t: (key) => TEXT.zh[key] || key,
    log: (message, level) => calls.log.push({ message, level }),
    notifyUser: (title, body) => calls.notify.push({ title, body }),
    renderStatus: () => {},
    startMode: (mode) => calls.startMode.push(mode),
    runtime: {},
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block("startRoamAuto")}\nresult = startRoamAuto;`, sandbox);
  const startRoamAuto = sandbox.result;

  assert.equal(startRoamAuto(), false);
  assert.equal(calls.startMode.length, 0, "带大师球时绝不启动");
  assert.ok(calls.log[0].message.includes("大师球"));
  assert.equal(calls.log[0].level, "error");
  assert.equal(calls.notify.length, 1);

  save = { items: {}, adv: { chapter: 7 } };
  assert.equal(startRoamAuto(), true);
  assert.deepEqual(calls.startMode, ["roaming"]);
  assert.equal(sandbox.runtime.roamGuard.chapter, 7);
  // 源码里手动切章会停掉 roaming：点击监听里认 roamGuard。
  const listener = source.slice(source.indexOf("检测到用户手动切换章节"), source.indexOf("检测到用户手动切换章节") + 400);
  assert.ok(listener.includes("runtime.mode === \"roaming\" && runtime.roamGuard"));
  assert.ok(listener.includes('stopMode(t("roamStopChapter"))'));
  assert.ok(source.includes('else if (runtime.mode === "hunt")'));
  assert.ok(source.includes("taskQueueBudgetTick()"));
  assert.ok(source.includes("taskQueueHandleStop(reason)"));
});

test("界面契约：任务队列 / 追捕 / 道具 / 游走 的节点、动作、双语 key 都在", () => {
  const zhGap = [];
  for (const key of ["taskQueueTitle", "taskQueueAdd", "taskQueueEmpty", "taskQueueNote", "taskQueueStart", "taskQueuePause", "taskQueueSkip",
    "taskQueueClear", "taskQueueRunAt", "taskQueuePausedAt", "taskQueueDone", "taskQueueItem", "taskQueueItemFree", "taskQueueRemove",
    "huntTitle", "huntAdd", "huntRemove", "huntStart", "huntClear", "huntEmpty", "huntNote", "huntCaught", "huntWaiting", "huntReady", "huntEmptyStart",
    "itemFarmTitle", "itemFarmNone", "itemFarmNote", "itemFarmRate", "itemFarmLocked", "itemFarmBadge", "itemFarmOwns", "itemFarmHeld",
    "itemFarmElite", "itemFarmMet", "itemFarmUnmet", "itemFarmChosen", "itemFarmAutoPicked",
    "roamersTitle", "roamersNote", "roamAuto", "roamMasterBall", "roamStopChapter", "roamWeatherNeed", "roamAt",
    "roamStatusLocked", "roamStatusOut", "roamStatusWaiting"]) {
    assert.ok(TEXT.zh[key], `missing zh ${key}`);
    assert.ok(TEXT.en[key], `missing en ${key}`);
    assert.notEqual(TEXT.zh[key], TEXT.en[key], `${key} 需要英译`);
    if (/[\u4e00-\u9fa5]/.test(TEXT.en[key])) zhGap.push(key);
  }
  assert.deepEqual(zhGap, [], "英文文案里不该夹中文");
  for (const needle of ['id="pca-tq-type"', 'id="pca-tq-minutes"', 'id="pca-task-queue"', 'data-act="task-queue-add"', 'data-act="task-queue-start"',
    'data-act="task-queue-pause"', 'data-act="task-queue-skip"', 'data-act="task-queue-clear"', 'data-act="task-queue-remove"',
    'id="pca-hunt-queue"', 'data-act="hunt-start"', 'data-act="hunt-clear"', 'hunted ? "hunt-remove" : "hunt-add"', 'data-hunt-id="${report.id}"',
    'id="pca-item-farm-out"', 'id="pca-item-farm"', 'id="pca-roamers"', 'data-act="roam-auto"']) {
    assert.ok(source.includes(needle), `missing ${needle}`);
  }
  // 只读渲染函数：不写存档、不点控件。
  for (const name of ["taskQueueHtml", "renderTaskQueue", "huntQueueHtml", "renderHuntQueue", "itemFarmReport", "itemFarmHtml", "renderItemFarm", "roamersReport", "roamersHtml", "renderRoamers"]) {
    const body = block(name);
    assert.equal(/localStorage\.setItem|save\.\w+\s*=|pacedClick\(|\.click\(/.test(body), false, `${name} 不该碰存档或点控件`);
  }
  // 任务队列的读写只在设置里（localStorage 由 saveSettings 统一写）。
  const add = block("taskQueueAdd");
  assert.ok(add.includes("saveSettings()"));
});
