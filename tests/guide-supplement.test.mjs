import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 261225.1 · issue #3：推图卡关 → 临时补员（只刷当前地区能上阵的缺失成员及其进化前形态，补齐自动回推图）。
const source = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");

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

function sliceBetween(text, startMarker, endMarker) {
  const from = text.indexOf(startMarker);
  assert.notEqual(from, -1, "找不到起点：" + startMarker);
  const to = text.indexOf(endMarker, from);
  assert.notEqual(to, -1, "找不到终点：" + endMarker);
  return text.slice(from, to);
}

// ── 1. 接线：collectTick / startMode / stopMode / guideStuckFallback ──────
test("collectTick 在选目标前先跑补员 tick；补员目标优先并能抢占当前目标", () => {
  const tick = block("collectTick");
  const call = tick.indexOf("if (runtime.guideSupplement) {");
  const preferred = tick.indexOf("const preferred = prerequisitePlan || runtime.guideSupplementPlan || refreshCollectionQueue(save)[0] || null;");
  assert.ok(call > 0, "collectTick 要认补员状态");
  assert.ok(preferred > call, "补员 tick 必须排在选目标之前");
  assert.ok(tick.includes("const supplementHandled = await guideSupplementTick(save);"));
  assert.ok(tick.includes("const shouldPreempt = Boolean(runtime.guideSupplementPlan) || runtime.targetPlan.moneyFarm"));
  assert.ok(tick.includes("const next = prerequisitePlan || runtime.guideSupplementPlan || chooseMissingPlan(save);"));
  assert.ok(tick.includes("(runtime.guideSupplementPlan && runtime.guideSupplementPlan.speciesId === runtime.targetPlan.speciesId)"),
    "补员目标不受普通收集地区范围设置影响，同一目标视为仍可用");
});

test("startMode / stopMode 清理补员标记；guideStuckFallback 先设 pending 再进 collect", () => {
  const start = block("startMode");
  assert.ok(start.includes('runtime.guideSupplement = mode === "collect" && runtime.guideSupplementPending ? runtime.guideSupplementPending : null;'),
    "只有带着 pending 进来的 collect 才保留补员标记");
  assert.ok(start.includes("runtime.guideSupplementPending = null;"));
  assert.ok(start.includes("runtime.guideSupplementPlan = null;"));
  const stop = block("stopMode");
  assert.ok(stop.includes("runtime.guideSupplement = null;"));
  assert.ok(stop.includes("runtime.guideSupplementPending = null;"));
  assert.ok(stop.includes("runtime.guideSupplementPlan = null;"));

  const fallback = sliceBetween(source, "  async function guideStuckFallback(save, frontier) {", "  async function regenerateTeam() {");
  const setPending = fallback.indexOf("runtime.guideSupplementPending = {");
  const callCollect = fallback.indexOf('startMode("collect")');
  assert.ok(setPending > 0 && callCollect > setPending, "补员标记必须在 startMode 之前设好");
  assert.ok(fallback.includes("chapter: Number(frontier),"));
  assert.ok(fallback.includes("missing: resolved.missing.map((item) => ({ id: Number(item.id) || 0, name: item.name })),"));
  assert.ok(fallback.includes("临时补员"), "日志要说明切的是临时补员而不是普通图鉴收集");

  // 切攻略开关 / 换攻略路线也要清掉补员标记
  const routeHandler = sliceBetween(source, 'if (selectSetting === "guideRoute") {', 'if (selectSetting === "logLimit") {');
  assert.ok(routeHandler.includes("runtime.guideSupplement = null;"));
  const teamHandler = sliceBetween(source, 'if (setting === "guideTeam") {', "renderStatus();");
  assert.ok(teamHandler.includes("runtime.guideSupplement = null;"));
});

// ── 2. guideSupplementPlan：只挑当前地区、已解锁、没抓过、能刷到的 ─────────
function planSandbox({ chapters, missing, ancestorOf, caught = () => false, plans = {} }) {
  const calls = [];
  const sandbox = {
    result: null,
    runtime: { guideSupplement: { chapter: 3, region: "sinnoh", routeKey: "sinnoh|火主", missing } },
    DATA: { chapters },
    settings: { regionScope: "all" },
    currentRegion: () => "sinnoh",
    isCaught: (save, id) => caught(id),
    chapterSwitchBlocked: () => false,
    guideAncestorOptions: (id) => ancestorOf(id) || [],
    plansForSpecies: (save, id, now, options) => {
      calls.push({ id, chapters: options.chapters.map((item) => item.index) });
      return plans[id] || [];
    },
  };
  vm.createContext(sandbox);
  sandbox.result = vm.runInContext(`(${block("guideSupplementPlan")})`, sandbox);
  return { plan: (save) => sandbox.result(save), calls, runtime: sandbox.runtime };
}

test("guideSupplementPlan：缺 勇基拉(64) → 先试正主再试前置 凯西(63)，且只看当前地区已解锁章节", () => {
  const chapters = [
    { index: 3, region: "sinnoh", name: "遗迹徽章" },
    { index: 4, region: "sinnoh", name: "神奥 第4章" },
    { index: 51, region: "johto", name: "203号道路" },
  ];
  const save = { adv: { unlocked: 3 }, lastTick: 1000 };
  const found = planSandbox({
    chapters,
    missing: [{ id: 64, name: "勇基拉" }],
    ancestorOf: (id) => (id === 64 ? [{ id: 63, need: 16 }] : []),
    caught: (id) => id === 64, // 丰缘已有勇基拉：图鉴点亮了，但这里不能再拿它当目标
    plans: { 63: [{ speciesId: 63, chapter: 3, zone: "203号道路" }] },
  });
  const plan = found.plan(save);
  assert.equal(plan.speciesId, 63, "改抓前置 凯西");
  assert.equal(plan.zone, "203号道路");
  assert.deepEqual(found.calls, [{ id: 63, chapters: [3] }], "只带当前地区、已解锁的章节：第 4 章未解锁、第 51 章在别的地区");

  // 正主自己没抓过 → 先试正主，没有来源再退到前置
  const order = planSandbox({
    chapters,
    missing: [{ id: 64, name: "勇基拉" }],
    ancestorOf: (id) => (id === 64 ? [{ id: 63, need: 16 }] : []),
    plans: { 63: [{ speciesId: 63, chapter: 3, zone: "203号道路" }] },
  });
  assert.equal(order.plan(save).speciesId, 63);
  assert.deepEqual(order.calls.map((call) => call.id), [64, 63], "先正主后前置");

  // 当前地区没有来源 → null（交给 idle 分支提示原因）
  const none = planSandbox({ chapters, missing: [{ id: 64, name: "勇基拉" }], ancestorOf: () => [] });
  assert.equal(none.plan(save), null);

  // 没在补员 → null，不碰 plansForSpecies
  const idle = planSandbox({ chapters, missing: [{ id: 64, name: "勇基拉" }], ancestorOf: () => [] });
  idle.runtime.guideSupplement = null;
  assert.equal(idle.plan(save), null);
  assert.equal(idle.calls.length, 0);
});

// ── 3. guideSupplementTick：补齐回推图 / 有目标交给 collectTick / 补不齐给原因 ──
function tickHarness({ missing = [{ id: 64, name: "勇基拉" }], plan = null, rowMissing = false, tabYield = null } = {}) {
  const logs = [];
  const notices = [];
  const started = [];
  const runtime = {
    guideSupplement: { chapter: 3, region: "sinnoh", routeKey: "sinnoh|火主", missing: [{ id: 64, name: "勇基拉" }] },
    guideSupplementPlan: null,
    target: null,
    teamStatus: "",
    guideRetryAt: 123,
    tabYield,
  };
  const sandbox = {
    runtime,
    guideRowFor: () => (rowMissing ? null : { t: [] }),
    chapter: () => ({ name: "遗迹徽章", index: 3, region: "sinnoh" }),
    resolveGuideTeam: () => ({ missing }),
    guideMissingText: (list) => list.map((item) => `${item.name}(${item.id})`).join("、"),
    guideSupplementPlan: () => plan,
    species: (id) => ({ n: id === 63 ? "凯西" : id === 64 ? "勇基拉" : String(id) }),
    guideObtainHint: () => "先抓凯西（神奥 203 号道路）→ 练到 Lv.16 变 勇基拉(64)",
    wildRouteOf: () => null,
    isCaught: () => false,
    t: (key) => ({
      guideSupplementStatus: "推图补员：还缺 {list}",
      guideSupplementWaiting: "推图补员等条件：还缺 {list}",
    }[key] || key),
    log: (message) => logs.push(String(message)),
    notifyUser: (title, body) => notices.push([title, body]),
    startMode: (mode) => {
      started.push(mode);
      if (mode === "push") {
        runtime.guideSupplement = null;
        runtime.guideSupplementPending = null;
        runtime.guideSupplementPlan = null;
      }
    },
  };
  vm.createContext(sandbox);
  const fn = vm.runInContext(`(${block("guideSupplementTick")})`, sandbox);
  return { fn, runtime, logs, notices, started };
}

test("六只齐了（resolveGuideTeam 不再缺人）→ 自动清补员并切回推图", async () => {
  const h = tickHarness({ missing: [], plan: null });
  const handled = await h.fn({ adv: { unlocked: 3 } });
  assert.equal(handled, true);
  assert.deepEqual(h.started, ["push"]);
  assert.equal(h.runtime.guideSupplement, null);
  assert.equal(h.runtime.guideRetryAt, 0, "清掉十分钟冷却，回推图卡住时能马上再走降级链");
  assert.ok(h.logs.some((line) => line.includes("推图补员完成") && line.includes("遗迹徽章")));
  assert.equal(h.notices.length, 1);

  // 让路页不切模式、不报完成
  const yielded = tickHarness({ missing: [], plan: null, tabYield: "other-tab" });
  assert.equal(await yielded.fn({ adv: { unlocked: 3 } }), true);
  assert.deepEqual(yielded.started, []);
  assert.equal(yielded.runtime.guideSupplement !== null, true);
});

test("有可刷前置 → 交给 collectTick 正常流程，目标同一个只记一次日志", async () => {
  const plan = { speciesId: 63, chapter: 3, zone: "203号道路" };
  const h = tickHarness({ missing: [{ id: 64, name: "勇基拉" }], plan });
  const handled = await h.fn({ adv: { unlocked: 3 } });
  assert.equal(handled, false, "返回 false 让 collectTick 继续设置目标 / 换章 / 配队");
  assert.equal(h.runtime.guideSupplementPlan, plan);
  assert.ok(h.runtime.teamStatus.includes("推图补员：还缺 勇基拉(64)"));
  assert.equal(h.logs.filter((line) => line.includes("推图补员：")).length, 1);
  assert.ok(h.logs[0].includes("凯西") && h.logs[0].includes("203号道路"));
  await h.fn({ adv: { unlocked: 3 } });
  assert.equal(h.logs.filter((line) => line.includes("推图补员：")).length, 1, "同一目标不刷日志");
});

test("当前地区暂时补不齐 → 说清缺谁 / 为什么 / 怎么拿，停在原地不落回普通收集", async () => {
  const h = tickHarness({ missing: [{ id: 64, name: "勇基拉" }], plan: null });
  const handled = await h.fn({ adv: { unlocked: 3 } });
  assert.equal(handled, true, "tick 在这里结束，不进入普通图鉴队列");
  assert.equal(h.runtime.guideSupplementPlan, null);
  assert.deepEqual(h.started, [], "不能切回推图也不能换别的手动模式");
  assert.equal(h.runtime.target, "guide:waiting:3:勇基拉(64)");
  assert.ok(h.runtime.teamStatus.includes("推图补员等条件：还缺 勇基拉(64)"));
  assert.ok(h.logs.some((line) => line.includes("推图补员暂时补不齐") && line.includes("先抓凯西")));
  assert.equal(h.notices.length, 1);
  await h.fn({ adv: { unlocked: 3 } });
  assert.equal(h.logs.filter((line) => line.includes("暂时补不齐")).length, 1, "等待状态不反复刷日志");
});

test("攻略行失效时取消补员；没有补员状态时直接放行", async () => {
  const stale = tickHarness({ rowMissing: true });
  assert.equal(await stale.fn({}), false);
  assert.equal(stale.runtime.guideSupplement, null);
  assert.ok(stale.logs.some((line) => line.includes("取消补员")));

  const idle = tickHarness({});
  idle.runtime.guideSupplement = null;
  assert.equal(await idle.fn({}), false);
  assert.equal(idle.logs.length, 0);
});
