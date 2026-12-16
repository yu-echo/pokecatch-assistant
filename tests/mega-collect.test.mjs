import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");
const dist = fs.readFileSync(path.join(root, "dist/pokecatch-assistant.user.js"), "utf8");

function slice(startMarker, endMarker) {
  const start = template.indexOf(startMarker);
  assert.ok(start > 0, `${startMarker} not found`);
  const end = template.indexOf(endMarker, start + 1);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return template.slice(start, end);
}

// 预测 / 检测的只读块 + 「收集超级石」自动模式块，一起装进沙盒跑纯逻辑。
const MEGA = slice("  // ── 超级进化（只读）", "  // ── 攻略阵容");
const COLLECT = slice("  const MEGA_COLLECT_LABELS = {", "  function berryUseCandidates(");
// 野外超级石要按「路线此刻刷不刷它的家族」算占比 —— 原样带上真实栖息地权重函数，
// 别在测试里另写一份近似实现（尤其季节排除那段很容易走样）。
const HABITAT = slice("  function habitatForRoute(route) {", "  function daytimePhaseAt(");
const SEASON_KEYS = slice("  const SEASON_KEYS = [", "  function currentSeason()");
const WEIGHTS = slice("  function habitatWeights(", "  // 这一章刚刚「点进不去」");

const dataMarker = "const DATA = ";
const dataStart = dist.indexOf(dataMarker) + dataMarker.length;
const DATA = JSON.parse(dist.slice(dataStart, dist.indexOf(";", dataStart)));

const GEMS = DATA.mega.gems;
const gemOf = (key) => GEMS.find((gem) => gem.key === key);

function loadCollect(save, defaults = {}) {
  const ctl = {
    phase: "day",
    weather: "clear",
    byRoute: {},
    season: "spring",
    logs: [],
    stops: [],
    switches: [],
    presets: [],
    notes: [],
    runtime: {
      mode: "mega", target: null, targetPlan: null, paused: false, attempts: 0,
      megaTargetKey: "", megaTargetName: "", megaNote: "", megaWaitNote: "", megaSpotSig: "",
    },
    ...defaults,
  };
  const source = `
    const DATA = DATA_ARG;
    const language = () => "zh";
    const t = (key) => key;
    const escapeHtml = (value) => String(value);
    const species = (id) => DATA.species[String(id)] || null;
    const undergroundRank = (mon) => Math.min(DATA.rankMax || 5, Math.max(0, Math.floor(Number(mon?.rank) || 0)));
    const regionChampionDone = (s, region) => (s?.adv?.badges || []).includes("kalos-champion");
    const pokemonHomeRegion = (mon) => mon?.reg || "kanto";
    const settings = {};
    const chapter = (i) => DATA.chapters[i] || null;
    const currentDaytimePhase = () => CTL.phase;
    const daytimePhaseAt = () => CTL.phase;
    const currentWeatherForRoute = (sv, item, route) => (route && CTL.byRoute[route.sourceName]) || CTL.weather;
    const currentSeason = () => CTL.season;
    const runtime = CTL.runtime;
    const log = (msg, level) => CTL.logs.push({ msg, level: level || "info" });
    const notifyUser = (title, body) => CTL.notes.push({ title, body });
    const stopMode = (reason) => { CTL.stops.push(reason); runtime.mode = "idle"; };
    const exclusive = async (label, fn) => fn();
    const switchChapter = async (ch, options) => { CTL.switches.push({ ch, options: options || null }); };
    const configurePreset = async (slot, uids) => { CTL.presets.push({ slot, uids }); };
    ${SEASON_KEYS}
    ${HABITAT}
    ${WEIGHTS}
    ${MEGA}
    ${COLLECT}
    return {
      megaCollectAction, megaCollectPlan, megaCollectTick, megaCollectBlockedNote,
      megaChapterExhausted, megaCollectChapters, megaCollectStep, megaAtOf, megaMonBaseId,
      megaStepWeatherSet, megaDropPredictions, megaDropModel, megaBossSlotOpen, megaFilterMatch,
      megaDropFacts, megaDropCardHtml, megaWhenLabel, megaPlaceLabel, MEGA_COLLECT_LABELS, MEGA_SOURCE_KIND,
    };
  `;
  const api = new Function("DATA_ARG", "CTL", source)(DATA, ctl);
  return { ctl, api };
}

const baseSave = (extra = {}) => ({
  trainer: { since: 1700000000000, id: "u42" },
  adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 0, nodes: [] },
  stats: { battles: 0 },
  mons: [],
  team: [],
  mega: { g: {}, s: {}, n: {}, q: {}, qb: {}, qd: {}, r: {}, dry: {}, wait: {}, spot: null },
  under: { opened: [0, 0, 0, 0, 0], geodes: [0, 0, 0, 0, 0] },
  ...extra,
});

const markDone = (save, keep) => {
  for (const gem of GEMS) {
    if (String(gem.key) === keep || save.mega.g[gem.key]) continue;
    if (gem.sources.some((source) => source.kind === "geode")) continue;
    save.mega.g[gem.key] = [1, 0];
    save.mega.s[gem.key] = [1, 0];
  }
  return save;
};

const findHour = (api, key, wantOpen, event = 0.075) => {
  for (let slot = 480000; slot < 480000 + 4000; slot += 1) {
    if (api.megaBossSlotOpen(key, slot, event) === wantOpen) return slot * 3600000 + 60_000;
  }
  throw new Error(`no slot found for ${key}`);
};

const chapterWithPlace = (place, routeOnly = false) => DATA.chapters.find((item) => item.steps.some((step) => step.sourceName === place
  && (!routeOnly || (step.kind === "route" && Number(step.wild || 0) > 0))));

test("source kinds map wild predictions to 'drop' sources and the table covers every kind", () => {
  for (const kind of ["wild", "chapter", "spot", "geode"]) {
    assert.ok(["drop", "chapter", "spot", "geode"].includes(loadCollect(baseSave()).api.MEGA_SOURCE_KIND[kind]), kind);
  }
  // 每个可预测项的 kind 都能在对应石头里找到同类的来源，action 才不会误报 other
  const save = baseSave();
  const { api } = loadCollect(save, { phase: "night", weather: "rain" });
  const actions = api.megaDropPredictions(save).map((item) => ({ item, action: api.megaCollectAction(save, item, Date.now()) }));
  assert.ok(actions.length > 0);
  assert.equal(actions.some(({ action }) => action.reason === "other"), false, "no entry is left unmapped");
});

test("collection gates: Kalos League first, geodes always manual", () => {
  const off = baseSave({ adv: { unlocked: 101, badges: [], chapter: 0, nodes: [] } });
  const { api } = loadCollect(off);
  const item = api.megaDropPredictions(off).find((row) => row.kind === "wild");
  assert.deepEqual(api.megaCollectAction(off, item, Date.now()), { ok: false, reason: "kalos" });

  const on = baseSave();
  const api2 = loadCollect(on).api;
  const geode = api2.megaDropPredictions(on).find((row) => row.kind === "geode");
  assert.equal(geode.gem.sources.some((source) => source.kind === "geode"), true);
  assert.deepEqual(api2.megaCollectAction(on, geode, Date.now()), { ok: false, reason: "geode" });
});

test("wild drops: needs the right daytime/weather, otherwise reports 'weather'", () => {
  const save = baseSave();
  const key = "charizardite-x"; // 夜晚 · Route 3 / Route 9
  const { ctl, api } = loadCollect(save, { phase: "day", weather: "clear" });
  const item = api.megaDropPredictions(save).find((row) => row.key === key && row.kind === "wild");
  assert.ok(item, "wild entry exists");
  const blocked = api.megaCollectAction(save, item, Date.now());
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "weather");

  ctl.phase = "night";
  const ok = api.megaCollectAction(save, item, Date.now());
  assert.equal(ok.ok, true);
  assert.equal(ok.kind, "wild");
  assert.equal(ok.chapter, chapterWithPlace("Route 3", true).index);
  assert.equal(ok.sourcePlace, "Route 3");
  assert.ok(ok.place, "the route step name is reported");
});

test("wild drops without a location need no weather but must actually spawn in the route", () => {
  const save = baseSave({ adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 2, nodes: [] } });
  const { api } = loadCollect(save, { phase: "day", weather: "clear" });
  // 找一个没有 at 也没有 when 的 drop 来源
  const gem = GEMS.find((g) => g.sources.some((s) => s.kind === "drop" && (!s.at || !s.at.length) && !s.when));
  assert.ok(gem, "a free-range wild drop exists");
  const item = api.megaDropPredictions(save).find((row) => row.key === gem.key && row.kind === "wild");
  const action = api.megaCollectAction(save, item, Date.now());
  assert.equal(action.ok, true);
  assert.equal(action.kind, "wild");
  assert.ok(action.share > 0, "the chosen route actually spawns the family");
  assert.ok(action.wild >= 1);
  assert.ok(action.stepCost >= 1);
  assert.ok(action.sourcePlace);

  // 章节还没打到它家族的栖息地 → 明确报 species（不是空等天气）
  const early = baseSave({ adv: { unlocked: 5, badges: ["kalos-champion"], chapter: 2, nodes: [] } });
  const blocked = api.megaCollectAction(early, item, Date.now());
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "species");
});

test("wild effort discounts rare-family routes: 火焰鸡石夜里在 102-103 只占 4%，排不到最前", () => {
  const save = baseSave();
  const { api } = loadCollect(save, { phase: "night", weather: "clear" });
  const item = api.megaDropPredictions(save).find((row) => row.key === "blazikenite" && row.kind === "wild");
  const action = api.megaCollectAction(save, item, Date.now());
  assert.equal(action.ok, true);
  assert.ok(action.share > 0 && action.share < 0.1, `share=${action.share}`);
  const plan = api.megaCollectPlan(save, Date.now());
  const own = plan.actionable.find((entry) => entry.item.key === "blazikenite");
  assert.ok(own && own.effort > 1000);
  assert.notEqual(plan.actionable[0].item.key, "blazikenite");
  assert.ok(plan.actionable[0].effort < own.effort);
});

test("unreached chapters read as 'locked'", () => {
  const save = baseSave({ adv: { unlocked: -1, badges: ["kalos-champion"], chapter: 0, nodes: [] } });
  const { api } = loadCollect(save);
  for (const kind of ["wild", "chapter", "spot"]) {
    const item = api.megaDropPredictions(save).find((row) => row.kind === kind);
    const action = api.megaCollectAction(save, item, Date.now());
    assert.equal(action.ok, false, kind);
    assert.equal(action.reason, "locked", kind);
  }
});

test("chapter bosses: window + weather must both line up", () => {
  // 电龙石：丰缘 · 发电徽章(#33) · 雷雨 · Route 110
  const key = "manectite";
  const source = gemOf(key).sources.find((entry) => entry.kind === "chapter");
  assert.equal(source.chapterIndex, 33);
  const save = baseSave({ adv: { unlocked: 40, badges: ["kalos-champion"], chapter: 1, nodes: [] } });
  const { ctl, api } = loadCollect(save);
  const item = api.megaDropPredictions(save).find((row) => row.key === key && row.kind === "chapter");
  assert.ok(item);
  assert.equal(source.when, "storm");
  const openNow = findHour(api, key, true);
  const closedNow = findHour(api, key, false);

  ctl.weather = "clear";
  const wrongWeather = api.megaCollectAction(save, item, openNow);
  assert.equal(wrongWeather.ok, false);
  assert.equal(wrongWeather.reason, "weather");

  ctl.weather = "storm";
  const closed = api.megaCollectAction(save, item, closedNow);
  assert.equal(closed.ok, false);
  assert.equal(closed.reason, "slot");

  const ok = api.megaCollectAction(save, item, openNow);
  assert.equal(ok.ok, true);
  assert.equal(ok.kind, "chapter");
  assert.equal(ok.chapter, 33);
  assert.equal(ok.chapterName, "发电徽章");

  // 章节还没打到 → locked（哪怕窗口开着、天气也对）
  const early = baseSave({ adv: { unlocked: 5, badges: ["kalos-champion"], chapter: 1, nodes: [] } });
  const earlyAction = api.megaCollectAction(early, item, openNow);
  assert.equal(earlyAction.ok, false);
  assert.equal(earlyAction.reason, "locked");
});

test("fixed spots: pending first, cooldown, weather, and team coverage", () => {
  // 耿鬼：kanto:Tour Pokémon · 队伍里要有 耿鬼（#94）· 无天气要求
  const gengar = { uid: "g1", id: 94, level: 60 };
  const save = baseSave({ adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 0, nodes: [] }, mons: [gengar] });
  const { api } = loadCollect(save);
  const item = api.megaDropPredictions(save).find((row) => row.key === "gengarite");
  assert.equal(item.kind, "spot");

  // 盒子里有耿鬼但不在队伍 → 可动手，但报出缺谁
  const missing = api.megaCollectAction(save, item, Date.now());
  assert.equal(missing.ok, true);
  assert.deepEqual(missing.missingTeam, [94]);
  assert.equal(missing.chapter, 4);
  assert.equal(missing.place, "宝可梦塔");

  // 放进队伍 → 不再缺人
  const withTeam = baseSave({ ...save, team: ["g1"] });
  const ready = api.megaCollectAction(withTeam, item, Date.now());
  assert.equal(ready.ok, true);
  assert.deepEqual(ready.missingTeam, []);

  // 盒子里根本没有耿鬼 → team 阻断
  const noMon = baseSave({ adv: save.adv, mons: [] });
  const blocked = api.megaCollectAction(noMon, item, Date.now());
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "team");

  // 冷却中 → cool（even with the mon in the box）
  const cooling = baseSave({ ...save, stats: { battles: 2 }, mega: { ...save.mega, q: { gengarite: 10 }, qb: { gengarite: 0 } } });
  const coolItem = loadCollect(cooling).api.megaDropPredictions(cooling).find((row) => row.key === "gengarite");
  assert.equal(coolItem.cool, 13);
  const cooled = api.megaCollectAction(cooling, coolItem, Date.now());
  assert.equal(cooled.ok, false);
  assert.equal(cooled.reason, "cool");
  assert.equal(cooled.chapter, 4);

  // 已触发、等领取 → pending 直接可去（哪怕队伍里没人）
  const pendingSave = baseSave({ adv: save.adv, mons: [], mega: { ...save.mega, wait: { gengarite: 0 } } });
  const pendingItem = loadCollect(pendingSave).api.megaDropPredictions(pendingSave).find((row) => row.key === "gengarite");
  assert.equal(pendingItem.status, "pending");
  const pending = api.megaCollectAction(pendingSave, pendingItem, Date.now());
  assert.equal(pending.ok, true);
  assert.equal(pending.pending, true);
});

test("a weather-gated fixed spot reports 'weather' until the weather matches", () => {
  const spotGem = GEMS.find((g) => g.sources.some((s) => s.kind === "spot" && s.when));
  assert.ok(spotGem, "a weather-gated spot exists");
  const source = spotGem.sources.find((s) => s.kind === "spot" && s.when);
  const teamId = source.team[0];
  const mon = { uid: "m1", id: teamId, level: 80 };
  const save = baseSave({ adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 0, nodes: [] }, mons: [mon], team: ["m1"] });
  const { ctl, api } = loadCollect(save, { weather: "clear" });
  const item = api.megaDropPredictions(save).find((row) => row.key === spotGem.key && row.kind === "spot");
  assert.equal(item.cool, 0);
  assert.equal(api.megaCollectAction(save, item, Date.now()).reason, "weather");
  ctl.weather = source.when;
  const ok = api.megaCollectAction(save, item, Date.now());
  assert.equal(ok.ok, true);
  assert.equal(ok.kind, "spot");
});

test("plan sorts pending first then by effort, and blocked notes name the reasons", () => {
  const save = baseSave();
  const { api } = loadCollect(save, { phase: "night", weather: "rain" });
  const plan = api.megaCollectPlan(save, Date.now());
  assert.ok(plan.entries.length > 0);
  assert.equal(plan.actionable.length + plan.blocked.length, plan.entries.length);
  assert.ok(plan.actionable.every((entry) => entry.action.ok));
  assert.ok(plan.blocked.every((entry) => !entry.action.ok));
  for (let i = 1; i < plan.actionable.length; i += 1) {
    const a = plan.actionable[i - 1];
    const b = plan.actionable[i];
    const pa = a.item.status === "pending" ? 0 : 1;
    const pb = b.item.status === "pending" ? 0 : 1;
    const close = Math.abs(a.effort - b.effort) <= 1e-9;
    assert.ok(pa < pb || (pa === pb && (a.effort < b.effort - 1e-9
      || (close && (a.item.left ?? 1e9) <= (b.item.left ?? 1e9)))), "sorted by pending then effort");
  }
  const note = api.megaCollectBlockedNote(plan.blocked);
  assert.ok(note.length > 0);
  assert.match(note, /×\d+/);
  for (const key of Object.keys(api.MEGA_COLLECT_LABELS)) {
    if (note.includes(api.MEGA_COLLECT_LABELS[key])) assert.ok(api.MEGA_COLLECT_LABELS[key]);
  }
});

test("a finished node list is detected as exhausted, a node still sitting on a battle is not", () => {
  const { api } = loadCollect(baseSave());
  const nodes = [{ type: "wild" }, { type: "item" }, { type: "trainer" }, { type: "gym" }, { type: "heal" }];
  // 还剩 gym（战斗节点）→ 没走完
  assert.equal(api.megaChapterExhausted({ adv: { node: 3, nodes } }), false);
  // 后面只剩 heal / item / gift / unlock（游戏自己过）→ 算走完
  assert.equal(api.megaChapterExhausted({ adv: { node: 4, nodes } }), true);
  assert.equal(api.megaChapterExhausted({ adv: { node: 5, nodes } }), true);
  assert.equal(api.megaChapterExhausted({ adv: { node: 2, nodes: [{ type: "wild" }, { type: "heal" }, { type: "item" }, { type: "gift" }, { type: "unlock" }] } }), true);
  // 还在 wild → 没走完；非整数节点 / 缺数据 → 不判走完
  assert.equal(api.megaChapterExhausted({ adv: { node: 0, nodes } }), false);
  assert.equal(api.megaChapterExhausted({ adv: { node: 0, nodes: [{ type: "wild" }, { type: "wild" }] } }), false);
  assert.equal(api.megaChapterExhausted({ adv: {} }), false);
  assert.equal(api.megaChapterExhausted({ adv: { node: 0, nodes: [] } }), true);
});

test("tick: without the Kalos League it says so once and does nothing", async () => {
  const save = baseSave({ adv: { unlocked: 101, badges: [], chapter: 0, nodes: [] } });
  const { ctl, api } = loadCollect(save);
  await api.megaCollectTick(save);
  await api.megaCollectTick(save);
  assert.equal(ctl.logs.filter((row) => /还没通关卡洛斯/.test(row.msg)).length, 1);
  assert.equal(ctl.stops.length, 0);
  assert.equal(ctl.switches.length, 0);
  assert.equal(ctl.presets.length, 0);
});

test("tick: nothing left but geodes → reports completion and stops the mode", async () => {
  const save = markDone(baseSave(), null);
  const { ctl, api } = loadCollect(save);
  await api.megaCollectTick(save);
  assert.equal(ctl.stops[0], "超级石已集齐");
  assert.ok(ctl.logs.some((row) => /超级石收集完成/.test(row.msg)));
  assert.equal(ctl.notes.length, 1);
  assert.equal(ctl.switches.length, 0);
});

test("tick: picks the next target, travels to its chapter, and logs the switch once", async () => {
  // 只剩耿鬼定点可刷，章节在 4；当前停在第 0 章
  const save = markDone(baseSave({ adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 0, nodes: [] }, mons: [{ uid: "g1", id: 94, level: 60 }], team: ["g1"] }), "gengarite");
  const { ctl, api } = loadCollect(save);
  await api.megaCollectTick(save);
  assert.equal(ctl.runtime.megaTargetKey, "gengarite");
  assert.equal(ctl.runtime.target, "mega:gengarite");
  assert.equal(ctl.runtime.targetPlan.mega, true);
  assert.equal(ctl.runtime.targetPlan.name, "耿鬼进化石");
  assert.equal(ctl.runtime.targetPlan.kind, "spot");
  assert.equal(ctl.switches.length, 1);
  assert.equal(ctl.switches[0].ch, 4);
  assert.equal(ctl.switches[0].options, null);
  assert.equal(ctl.logs.filter((row) => /下一个目标/.test(row.msg)).length, 1);

  // 第二次 tick：目标没变 → 不再报“下一个目标”
  await api.megaCollectTick(save);
  assert.equal(ctl.logs.filter((row) => /下一个目标/.test(row.msg)).length, 1);

  // 到章后定点还没重掷：按签名重开本章一次，签名没变不重复重开
  ctl.switches.length = 0;
  save.adv.chapter = 4;
  await api.megaCollectTick(save);
  assert.equal(ctl.switches.length, 1);
  assert.equal(ctl.switches[0].ch, 4);
  assert.deepEqual(ctl.switches[0].options, { restart: true, settle: false });
  await api.megaCollectTick(save);
  assert.equal(ctl.switches.length, 1);
});

test("tick: missing spot team members swaps in the highest-level ones once", async () => {
  const save = markDone(baseSave({
    adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 4, nodes: [] },
    mons: [{ uid: "g1", id: 94, level: 40 }, { uid: "g2", id: 94, level: 77 }, { uid: "x1", id: 3, level: 90 }],
    team: ["x1"],
  }), "gengarite");
  const { ctl, api } = loadCollect(save);
  await api.megaCollectTick(save);
  assert.equal(ctl.presets.length, 1);
  assert.equal(ctl.presets[0].slot, 4);
  assert.equal(ctl.presets[0].uids[0], "g2", "highest-level required mon goes in first");
  assert.ok(ctl.presets[0].uids.includes("x1"), "existing team members are kept");
  assert.ok(ctl.presets[0].uids.length <= 6);
  assert.ok(ctl.logs.some((row) => /队伍里有/.test(row.msg)));
  assert.equal(ctl.switches.length, 0);
});

test("tick: with the target in hand, it logs the pickup and moves to the next one", async () => {
  const save = markDone(baseSave({
    adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 4, nodes: [] },
    mons: [{ uid: "g1", id: 94, level: 60 }],
    team: ["g1"],
  }), "gengarite");
  const { ctl, api } = loadCollect(save);
  await api.megaCollectTick(save);
  assert.equal(ctl.runtime.megaTargetKey, "gengarite");
  // 拿到耿鬼进化石（普通 + 异色都齐）→ 该目标从可刷清单消失
  save.mega.g.gengarite = [1, 0];
  save.mega.s.gengarite = [1, 0];
  // 放一颗别的可刷石头进来，验证“自动切换下一个”
  delete save.mega.g.venusaurite;
  delete save.mega.s.venusaurite;
  await api.megaCollectTick(save);
  assert.ok(ctl.logs.some((row) => /耿鬼进化石 已到手，自动切换下一个目标/.test(row.msg)));
  assert.ok(ctl.logs.some((row) => /下一个目标 妙蛙花进化石/.test(row.msg)));
  assert.equal(ctl.runtime.megaTargetKey, "venusaurite");
  assert.equal(ctl.runtime.target, "mega:venusaurite");
});

test("tick: while the only target is cooling down it heads to that chapter and replays an exhausted one", async () => {
  const save = markDone(baseSave({
    adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 0, nodes: [] },
    stats: { battles: 2 },
    mons: [{ uid: "g1", id: 94, level: 60 }],
    team: ["g1"],
  }), "gengarite");
  save.mega.q.gengarite = 10;
  save.mega.qb.gengarite = 0;
  const { ctl, api } = loadCollect(save);
  await api.megaCollectTick(save);
  assert.equal(ctl.stops.length, 0, "cooling down is not completion");
  assert.equal(ctl.switches.length, 1);
  assert.equal(ctl.switches[0].ch, 4);
  assert.equal(ctl.switches[0].options, null);
  assert.equal(ctl.runtime.targetPlan.mega, true);
  assert.equal(ctl.runtime.targetPlan.key, "gengarite");

  // 已在那一章且节点已走完 → 重开该章攒战斗数
  ctl.switches.length = 0;
  save.adv.chapter = 4;
  save.adv.nodes = [{ type: "wild" }, { type: "item" }, { type: "trainer" }, { type: "gym" }, { type: "heal" }];
  save.adv.node = 4;
  save.adv.zone = { id: 77 };
  await api.megaCollectTick(save);
  assert.equal(ctl.switches.length, 0, "adv.zone inside the cooling chapter is not a reason to replay it");
  delete save.adv.zone;
  await api.megaCollectTick(save);
  assert.equal(ctl.switches.length, 1);
  assert.deepEqual(ctl.switches[0].options, { restart: true, settle: false });

  // 节点还没走完（还有 trainer 要打）→ 留在原地继续打
  ctl.switches.length = 0;
  save.adv.node = 2;
  await api.megaCollectTick(save);
  assert.equal(ctl.switches.length, 0);
});

test("tick: a wild target in its chapter waits while playable and replays the chapter when exhausted", async () => {
  const save = markDone(baseSave({
    adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 0, nodes: [{ type: "wild" }, { type: "trainer" }, { type: "heal" }], node: 1 },
  }), "venusaurite");
  const { ctl, api } = loadCollect(save);
  await api.megaCollectTick(save);
  assert.equal(ctl.runtime.targetPlan.key, "venusaurite");
  assert.equal(ctl.runtime.targetPlan.kind, "wild");
  assert.equal(ctl.runtime.targetPlan.chapter, 0);
  assert.equal(ctl.switches.length, 0, "already in the chapter with nodes left: just keep playing");

  // 本章里游戏自己开打（adv.zone 非空）不能当成“不在本章”去重进 —— 重进会把节点冲回开头
  save.adv.zone = { id: 99 };
  await api.megaCollectTick(save);
  assert.equal(ctl.switches.length, 0, "adv.zone inside the chapter is in-progress play, not an away state");
  delete save.adv.zone;

  save.adv.node = 3;
  await api.megaCollectTick(save);
  assert.equal(ctl.switches.length, 1);
  assert.equal(ctl.switches[0].ch, 0);
  assert.deepEqual(ctl.switches[0].options, { restart: true, settle: false });
});

test("tick: when nothing is actionable it logs why once instead of spinning", async () => {
  // 只剩一个定点：盒子里没有耿鬼 → team 阻断；又在别的章 → 仍报 team，不去乱切章
  const save = markDone(baseSave({
    adv: { unlocked: 101, badges: ["kalos-champion"], chapter: 0, nodes: [] },
    mons: [],
    team: [],
  }), "gengarite");
  save.adv.unlocked = 2; // 粉红徽章(4) 还没打到 → locked
  const { ctl, api } = loadCollect(save);
  await api.megaCollectTick(save);
  await api.megaCollectTick(save);
  assert.equal(ctl.switches.length, 0, "no chapter to go to when the only target is locked");
  assert.equal(ctl.stops.length, 0);
  const notes = ctl.logs.filter((row) => /暂时动不了/.test(row.msg));
  assert.equal(notes.length, 1, "blocked note logged once while nothing changes");
  assert.match(notes[0].msg, /章节还没打到/);
});
