import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 261224.2：页签四分组（冒险 / 养成 / 玩法 / 系统）+ 只读情报（本章能抓什么、获取途径）。
// 只读情报全部走现有 DATA + plansForSpecies：权重归一化、等几场、搜索、拼装各测一条。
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

function harness(extra = {}) {
  const sandbox = { currentSeason: () => null, SEASON_KEYS: ["spring", "summer", "autumn", "winter"], result: null, ...extra };
  vm.createContext(sandbox);
  return sandbox;
}

const PURE = ["weightTotal", "encounterChance", "encounterWait", "formatWait", "formatChancePercent", "matchSpeciesQuery"];

function pureApi() {
  const sandbox = harness({ DATA: data });
  vm.runInContext(`${PURE.map(block).join("\n")}\nresult = { ${PURE.join(", ")} };`, sandbox);
  return sandbox.result;
}

test("权重归一化：概率 = 该种权重 ÷ 全部权重之和，场次 / 轮次按独立重复折算", () => {
  const api = pureApi();
  assert.equal(api.weightTotal({ a: 10, b: 20, c: 0, d: -5 }), 30);
  assert.equal(api.weightTotal(null), 0);
  assert.ok(Math.abs(api.encounterChance(30, 91) - 30 / 91) < 1e-12);
  assert.equal(api.encounterChance(5, 0), 0, "分母为 0 不许除出 Infinity");
  assert.equal(api.encounterChance(0, 10), 0);
  assert.equal(api.encounterChance(200, 100), 1, "概率封顶 1");

  const three = api.encounterWait(0.3, 3);
  assert.ok(Math.abs(three.battles - 1 / 0.3) < 1e-9, "场 = 1/p");
  assert.ok(Math.abs(three.rounds - 1 / (1 - 0.7 ** 3)) < 1e-9, "一轮 3 个野生点");
  const guaranteed = api.encounterWait(1, 5);
  assert.equal(guaranteed.battles, 1);
  assert.equal(guaranteed.rounds, 1);
  assert.deepEqual({ ...api.encounterWait(0, 3) }, { battles: 0, rounds: 0 });
  assert.equal(api.formatWait(0), "—");
  assert.equal(api.formatWait(3.333), "3.3");
  assert.equal(api.formatWait(42.6), "43");
  assert.equal(api.formatChancePercent(0.3), "30");
  assert.equal(api.formatChancePercent(0.052), "5.2");
  assert.equal(api.formatChancePercent(0.004), "0.4");
  assert.equal(api.formatChancePercent(0), "0");
});

test("名称 / 编号搜索：精确编号与全名排在前面，子串命中最多 8 条", () => {
  const api = pureApi();
  assert.equal(api.matchSpeciesQuery("")[0] === undefined, true);
  assert.equal(api.matchSpeciesQuery("25")[0].id, 25);
  assert.equal(api.matchSpeciesQuery("#25")[0].id, 25);
  const byName = api.matchSpeciesQuery("皮卡丘");
  assert.equal(byName[0].id, 25);
  assert.equal(byName[0].rank, 1, "全名命中排最前");
  assert.ok(byName.some((hit) => hit.id === 25 && hit.name.includes("皮卡丘")));
  const fuzzy = api.matchSpeciesQuery("皮卡");
  assert.ok(fuzzy.length > 0 && fuzzy.every((hit) => hit.name.includes("皮卡")));
  assert.ok(fuzzy.length <= 8);
  assert.equal(api.matchSpeciesQuery("没有这只宝可梦").length, 0);
});

test("真实 DATA：routeWaitForSpecies 给出概率、几场一遇与几轮", () => {
  const names = ["habitatForRoute", "habitatWeights", "routeWeights", "weightTotal", "encounterChance", "encounterWait", "daytimePhaseAt", "routeWaitForSpecies"];
  const sandbox = harness({
    DATA: data,
    SEASON_KEYS: ["spring", "summer", "autumn", "winter"],
    currentSeason: () => null,
    currentWeatherForRoute: () => null,
  });
  vm.runInContext(`${names.map(block).join("\n")}\nresult = { ${names.join(", ")} };`, sandbox);
  const api = sandbox.result;

  const item = data.chapters[0];
  const route = item.routes.find((row) => row.wild > 0);
  assert.ok(route, "chapter 0 must have a wild route");
  const weights = api.routeWeights(route, "day", null);
  const total = api.weightTotal(weights);
  const topId = Number(Object.entries(weights).sort((a, b) => b[1] - a[1])[0][0]);
  const save = { adv: { chapter: 0, unlocked: 0, badges: [] }, dex: {} };
  const wait = api.routeWaitForSpecies(save, item, route, topId, new Date(2026, 11, 24, 12, 0, 0).getTime());
  assert.equal(wait.phase, "day");
  assert.equal(wait.weather, null);
  assert.equal(wait.weatherLimited, false, "没天气时不算天气限定");
  assert.ok(Math.abs(wait.chance - weights[topId] / total) < 1e-12);
  assert.equal(wait.wildPoints, Math.max(1, Number(route.wild) || 1));
  assert.ok(Math.abs(wait.battles - 1 / wait.chance) < 1e-9);
  const expectedRounds = 1 / (1 - (1 - wait.chance) ** wait.wildPoints);
  assert.ok(Math.abs(wait.rounds - expectedRounds) < 1e-9);
  assert.equal(api.daytimePhaseAt(new Date(2026, 11, 24, 22, 0, 0).getTime()), "night");
});

test("真实 DATA：chapterCatchReport 把当前章节各路线按概率降序排好，概率相加为 1", () => {
  const names = ["habitatForRoute", "habitatWeights", "routeWeights", "weightTotal", "encounterChance", "daytimePhaseAt", "chapterCatchReport"];
  const sandbox = harness({
    DATA: data,
    currentWeatherForRoute: () => null,
    chapter: (index) => data.chapters[index] || null,
    species: (id) => data.species[id] || null,
    isCaught: (save, id) => Number(save?.dex?.[id]?.caught || 0) > 0,
  });
  vm.runInContext(`${names.map(block).join("\n")}\nresult = { ${names.join(", ")} };`, sandbox);
  const api = sandbox.result;
  const save = { adv: { chapter: 0, unlocked: 0, badges: [] }, dex: { 16: { caught: 1 } } };
  const report = api.chapterCatchReport(save, 0, new Date(2026, 11, 24, 12, 0, 0).getTime());
  assert.equal(report.chapter, 0);
  assert.ok(report.rows.length > 0, "chapter 0 must list at least one wild route");
  for (const row of report.rows) {
    assert.ok(row.wildPoints >= 1);
    for (let i = 1; i < row.list.length; i += 1) {
      assert.ok(row.list[i - 1].weight >= row.list[i].weight, "权重要降序");
    }
    const sum = row.list.reduce((acc, mon) => acc + mon.chance, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, "全部可遇种概率之和 = 1");
  }
  const first = report.rows[0].list[0];
  assert.equal(first.caught, first.id === 16, "图鉴里 caught:1 的才算已捕获");
});

test("真实 DATA：speciesSourceReport 组装野外 / 固定 / 特殊 / 游走，并只查已解锁章节", () => {
  const names = ["speciesSourceReport"];
  const calls = {};
  const item = data.chapters[0];
  const route = item.routes.find((row) => String(row.name) === "1号道路") || item.routes[0];
  const sandbox = harness({
    DATA: data,
    SEASON_KEYS: ["spring", "summer", "autumn", "winter"],
    ROAMING_LEGENDARIES: data.roamingGroups.flatMap(({ ids }) => ids),
    species: (id) => data.species[id] || null,
    chapter: (index) => data.chapters[index] || null,
    isCaught: (save, id) => Number(save?.dex?.[id]?.caught || 0) > 0,
    specialConditionStatus: () => ({ met: false, reason: "需要 3 枚徽章" }),
    routeCanContainSpecies: () => true,
    plansForSpecies: (save, id, timestamp, options) => {
      calls.options = options;
      return [
        { speciesId: id, chapter: item.index, chapterName: item.name, zone: route.name, sourceZone: route.sourceName, weight: 30, score: 30, phase: "day", weather: null, weatherLimited: false },
        { speciesId: id, chapter: item.index, chapterName: item.name, zone: "固定角落", sourceZone: "Fixed", weight: 1, score: 1, static: true, level: 25, phase: "day", weather: null, weatherLimited: false },
      ];
    },
    routeWaitForSpecies: () => ({ phase: "day", weather: "rain", weight: 30, total: 100, chance: 0.3, wildPoints: 4, battles: 1 / 0.3, rounds: 1 / (1 - 0.7 ** 4), weatherLimited: true }),
  });
  vm.runInContext(`${names.map(block).join("\n")}\nresult = { ${names.join(", ")} };`, sandbox);
  const api = sandbox.result;
  const specialZone = data.specialZones[0];
  const save = { adv: { chapter: 0, unlocked: 1, badges: [] }, dex: {} };
  const report = api.speciesSourceReport(save, specialZone.id);
  assert.ok(report, "must build a report");
  assert.equal(report.caught, false);
  assert.ok(Array.isArray(calls.options?.chapters), "plansForSpecies 必须带 chapters 池");
  assert.ok(calls.options.chapters.every((chapter) => chapter.index <= 1), "只查已解锁章节");
  assert.equal(report.wild.length, 1);
  assert.equal(report.wild[0].chance, 0.3);
  assert.equal(report.wild[0].battles, 1 / 0.3);
  assert.equal(report.wild[0].wildPoints, 4);
  assert.equal(report.wild[0].weatherLimited, true, "天气桶来的种要标出来");
  assert.equal(report.fixed.length, 1);
  assert.equal(report.fixed[0].level, 25);
  assert.ok(report.specials.some((zone) => zone.zone === specialZone.zone && zone.met === false && zone.reason.includes("徽章")));
  assert.equal(report.hiddenElsewhere, false);

  // 游走神兽：至少命中一只（雷公 243），并且不再落到「现在遇不到」的提示。
  const roamer = data.roamingGroups[0].ids[0];
  const roamerReport = api.speciesSourceReport(save, roamer);
  assert.equal(roamerReport.roaming, true);
});

test("界面：四组覆盖全部 10 个页签，情报卡与文案双语言都在", () => {
  const groupStart = source.indexOf("const TAB_GROUPS = [");
  assert.ok(groupStart > 0, "missing TAB_GROUPS");
  const groupEnd = source.indexOf("];", groupStart);
  const groupBlock = source.slice(groupStart, groupEnd);
  const keys = [...groupBlock.matchAll(/tabs: \[([^\]]*)\]/g)].flatMap((match) => [...match[1].matchAll(/"([a-z]+)"/g)].map((hit) => hit[1]));
  assert.deepEqual(
    keys.slice().sort(),
    ["berries", "casino", "collect", "diagnostics", "mega", "pension", "push", "raid", "training", "underground"],
    "分组必须不多不少覆盖 10 个页签",
  );
  for (const key of ["groupAdventure", "groupGrow", "groupPlay", "groupSystem", "chapterCatchTitle", "chapterCatchHeading", "sourceTitle", "sourcePlaceholder", "sourceHint", "sourceRate", "sourceWeatherOnly", "sourceRoaming", "sourceNone", "sourceClear"]) {
    assert.ok(TEXT.zh[key], `missing zh key ${key}`);
    assert.ok(TEXT.en[key], `missing en key ${key}`);
    assert.notEqual(TEXT.zh[key], TEXT.en[key], `key ${key} must be translated`);
  }
  assert.ok(source.includes('data-group="${group.key}"'));
  assert.ok(source.includes('data-subgroup="${group.key}"'));
  assert.ok(source.includes('id="pca-chapter-catch"'));
  assert.ok(source.includes('id="pca-source-search"'));
  assert.ok(source.includes('id="pca-source-out"'));
  assert.ok(source.includes('data-source-pick="${hit.id}"'));
  assert.ok(source.includes('if (tab === "collect") renderSourcePanel();'), "子页签切到收集要重绘情报卡");
  const selectTab = block("selectPanelTab");
  assert.ok(selectTab.includes('data-subgroup'), "selectPanelTab 要同步分组与子行");
  assert.ok(selectTab.includes("lastTabs"), "selectPanelTab 要记住组内上次的页");
  const renderers = block("runTabPanelRender");
  for (const needle of ['if (tab === "training") renderCandidatePool();', 'if (tab === "pension") renderPensionPanel();', 'if (tab === "underground") { renderUndergroundPanel(); renderRankPanel(); }', 'if (tab === "mega") renderMegaPanel();', 'if (tab === "casino") renderCasinoPanel();']) {
    assert.ok(renderers.includes(needle), `runTabPanelRender 漏了 ${needle}`);
  }
  // 只读：情报卡不写存档、不点控件。
  for (const name of ["renderSourcePanel", "speciesSourceReport", "speciesSourceHtml", "chapterCatchReport"]) {
    const body = block(name);
    assert.equal(/localStorage\.setItem|save\.\w+\s*=|pacedClick\(|\.click\(/.test(body), false, `${name} 必须保持只读`);
  }
  // 只保留分组 + 子页签两条：旧的单行 10 连排 tab 条已经拆了。
  assert.equal(source.includes('class="pca-tabs" role="tablist"'), false, "旧的单行页签条应改成 pca-groups");
});
