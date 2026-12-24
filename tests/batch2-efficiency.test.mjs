import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 261224.4：养成效率（刷图收益排行 / 路闪预测 / 孵蛋三列 / 地下全天计划）。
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

test("路闪预测：1/2048 × 异色图鉴 × 星桃果，场次 / 纯野战 / 整章分钟数", () => {
  const { api } = sandboxWith(["wildShinyRate", "routeShinyReport", "shinyDexComplete"], {
    DATA: data,
    SHINY_BASE_RATE: 1 / 2048,
    SHINY_BUFF_MULT: 2,
    FARM_BATTLE_SEC: 20,
    chapter: (index) => data.chapters[index] || null,
    dexRegionMap: () => new Map(),
    activeBuffAt: (save, family) => (save?.buffs?.[family]?.until > 0 ? save.buffs[family] : null),
    encounterWait: (chance, wild) => ({ battles: 1 / chance, rounds: 1 / (1 - (1 - chance) ** wild) }),
  });
  const now = new Date(2026, 11, 24, 12, 0, 0).getTime();
  const save = { adv: { chapter: 0 }, dex: {} };
  const report = api.routeShinyReport(save, 0, now);
  const item = data.chapters[0];
  const route = [...item.routes].filter((row) => row.wild > 0).sort((a, b) => b.wild - a.wild)[0];
  assert.equal(report.chapter, 0);
  assert.equal(report.wildPoints, route.wild);
  assert.equal(report.extraNodes, item.steps.length - item.routes.length);
  assert.equal(report.base, 1 / 2048);
  assert.equal(report.dexDone, false);
  assert.equal(report.buff, false);
  assert.equal(report.rate, 1 / 2048);
  assert.equal(report.berry, 2 / 2048);
  assert.ok(Math.abs(report.battles - 2048) < 1e-9, "期望场次 = 1/p");
  const expectedRounds = 1 / (1 - (1 - 1 / 2048) ** route.wild);
  assert.ok(Math.abs(report.rounds - expectedRounds) < 1e-9);
  assert.ok(Math.abs(report.minutes - (expectedRounds * route.wild * 20) / 60) < 1e-9);
  assert.ok(Math.abs(report.mapMinutes - (expectedRounds * (route.wild + report.extraNodes) * 20) / 60) < 1e-9);
  assert.ok(Math.abs(report.berryBattles - 1024) < 1e-9, "星桃果把场次减半");
  assert.ok(report.berryMapMinutes < report.mapMinutes);

  // 星桃果 buff 生效中 → 当前每场概率直接 ×2。
  const buffed = api.routeShinyReport({ ...save, buffs: { shiny: { until: now + 60000 } } }, 0, now);
  assert.equal(buffed.buff, true);
  assert.equal(buffed.rate, 2 / 2048);
  assert.ok(Math.abs(buffed.minutes - report.berryMinutes) < 1e-9);

  // 异色图鉴完成：每只地区种 dex[id].shiny > 0 → base ×2（用只有两只种的假地图测）。
  const fake = sandboxWith(["shinyDexComplete"], { DATA: data, dexRegionMap: () => new Map([[25, "kanto"], [26, "kanto"]]) }).api;
  assert.equal(fake.shinyDexComplete({ dex: { 25: { shiny: 1 }, 26: { shiny: 1 } } }, "kanto"), true);
  assert.equal(fake.shinyDexComplete({ dex: { 25: { shiny: 1 }, 26: { caught: 1 } } }, "kanto"), false);
  assert.equal(fake.shinyDexComplete({ dex: {} }, "johto"), false, "地区没有种 → 不算完成");
});

test("收益排行：按指数降序，标出当前图与下一张图的换图门槛", () => {
  const chapters = data.chapters.filter((item) => item.index <= 3);
  const { api } = sandboxWith(["farmRankReport"], {
    availableChapters: () => chapters,
    chapter: (index) => data.chapters[index] || null,
    FARM_BATTLE_SEC: 20,
    FARM_STEP_SEC: 4,
  });
  const save = { adv: { chapter: 1, unlocked: 3 } };
  const report = api.farmRankReport(save, Date.now());
  assert.equal(report.rows.length, chapters.length);
  for (let i = 1; i < report.rows.length; i += 1) assert.ok(report.rows[i - 1].score >= report.rows[i].score, "指数降序");
  assert.equal(report.top.chapter, report.rows[0].chapter);
  assert.equal(report.current.chapter, 1);
  assert.equal(report.currentRank, report.rows.indexOf(report.current) + 1);
  const first = report.rows[0];
  assert.ok(first.score > 0);
  assert.ok(Math.abs(first.score - (first.level * first.wild) / ((first.wild * 20 + first.steps * 4) / 60)) < 1e-9);
  const nextOf = (index) => data.chapters[index + 1];
  assert.equal(first.gate, nextOf(first.chapter) && nextOf(first.chapter).region === data.chapters[first.chapter].region ? nextOf(first.chapter).name : "");
  assert.equal(first.gateLocked, first.chapter + 1 > 3);
  const html = sandboxWith(["farmRankHtml"], {
    farmRankReport: () => report,
    t: (key) => TEXT.zh[key] || key,
    escapeHtml: (value) => String(value),
    language: () => "zh",
  }).api.farmRankHtml(save);
  assert.ok(html.includes("pca-egg-table"));
  assert.ok(html.includes(report.top.name));
  assert.ok(html.includes("●"), "当前图带 ● 标");
  // 未解锁下一张：换图门槛带锁。
  const locked = sandboxWith(["farmRankReport"], {
    availableChapters: () => data.chapters.filter((item) => item.index <= 1),
    chapter: (index) => data.chapters[index] || null,
    FARM_BATTLE_SEC: 20,
    FARM_STEP_SEC: 4,
  }).api.farmRankReport({ adv: { chapter: 0, unlocked: 1 } });
  const gated = locked.rows.filter((row) => row.gate);
  assert.ok(gated.length > 0);
  assert.ok(gated.some((row) => row.gateLocked), "解锁到 1 时，下一张 ch2 还没解锁");
  assert.ok(gated.some((row) => !row.gateLocked), "ch0 的下一张 ch1 已解锁");
});

test("孵蛋三列：已生成蛋倒计时 / 下一枚自然蛋 / 吃靛莓果加成的蛋 + 接下来 16 颗", () => {
  const now = 1_000_000;
  const eggs = [];
  for (let k = 50; k < 66; k += 1) {
    eggs.push({ k, slot: 1, parent: "百变怪", shinyParent: false, berry: k < 52, rate: k < 52 ? 1 / 256 : 1 / 512, shiny: null });
  }
  const { api } = sandboxWith(["pensionColumnsHtml"], {
    EGG_RULES: { eggGoalMs: 240 * 60 * 1000, maxShinyCharges: 4 },
    pensionForecast: (save, count) => {
      assert.equal(count, 16, "固定看接下来 16 颗");
      return { eggs, charges: 2 };
    },
    pensionEggIsShiny: () => undefined,
    pensionMinutes: (ms) => `${Math.round(ms / 60000)}m`,
    species: (id) => ({ n: `种${id}` }),
    t: (key) => TEXT.zh[key] || key,
    escapeHtml: (value) => String(value),
    language: () => "zh",
  });
  const save = { pension: { egg: 240 * 60000 - 5 * 60000, eggs: [{ id: 25, hatchAt: now + 3 * 60000 }, { id: 26, hatchAt: now - 1 }] } };
  const html = api.pensionColumnsHtml(save, now);
  assert.ok(html.includes("pca-egg-cols"));
  assert.ok(html.includes(TEXT.zh.pensionColReady));
  assert.ok(html.includes(TEXT.zh.pensionColNext));
  assert.ok(html.includes(TEXT.zh.pensionColBerry));
  assert.ok(html.includes("种25 · 3m"), "第一颗蛋的倒计时");
  assert.ok(html.includes("种26 · 可孵化"), "到点的蛋写可孵化");
  assert.ok(html.includes("#50 百变怪"), "下一枚自然蛋取 k=50");
  assert.ok(html.includes(TEXT.zh.pensionColBerryCount.replace("{n}", "2")), "2 颗吃加成");
  assert.ok(html.includes(TEXT.zh.pensionNextGrid.replace("{n}", "16")));
  assert.equal((html.match(/pca-egg-cell/g) || []).length, 16, "16 颗小格");
  assert.equal((html.match(/pca-egg-cell on/g) || []).length, 2, "前 2 颗是加成格");
  // 没有加成时提示还差几颗。
  const noBerry = sandboxWith(["pensionColumnsHtml"], {
    EGG_RULES: { eggGoalMs: 240 * 60 * 1000, maxShinyCharges: 4 },
    pensionForecast: () => ({ eggs: eggs.map((egg) => ({ ...egg, berry: false, rate: 1 / 512 })), charges: 0 }),
    pensionEggIsShiny: () => false,
    pensionMinutes: (ms) => `${Math.round(ms / 60000)}m`,
    species: (id) => ({ n: `种${id}` }),
    t: (key) => TEXT.zh[key] || key,
    escapeHtml: (value) => String(value),
    language: () => "zh",
  }).api.pensionColumnsHtml(save, now);
  assert.ok(noBerry.includes(TEXT.zh.pensionColBerryNone.replace("{n}", "4")));
  assert.equal((noBerry.match(/pca-egg-cell on/g) || []).length, 0);
  assert.ok(block("pensionPanelHtml").includes("pensionColumnsHtml(save, now)"), "三列要接在孵蛋面板末尾");
});

test("地下全天计划：剩余次数 / 正在跑 / 每趟槽位与主题 / 预计晶洞", () => {
  const now = new Date(2026, 11, 24, 12, 0, 0).getTime();
  const state = {
    best: 120, geodes: [2, 1, 0, 0, 0], slots: [{ theme: "flooded", from: 100, res: { at: [0, 1000], floors: 100 }, start: now - 1000, end: now + 10 * 60000 }],
  };
  const common = {
    ugState: () => state,
    ugAutoWork: (save, options) => { assert.equal(options?.dryRun, true, "计划必须只读（dryRun）"); return { left: 5, ready: 0, freeBays: 0, buy: false, dispatch: true, running: 1, soonestEnd: now + 10 * 60000, geodes: 3 }; },
    ugSlotProgress: () => ({ floor: 20, total: 100, left: 10 * 60000, done: false }),
    ugSlotCap: () => 2,
    ugTheme: (key) => ({ key, zh: key === "flooded" ? "水淹" : key, en: key }),
    ugThemeLabel: (theme) => (theme ? theme.zh : "—"),
    ugStartFloors: () => [1, 25, 50, 75, 100],
    ugForecastCompute: (from, to) => ({ from, to, floors: to - from + 1, seconds: 600, money: 1234, shards: 3, geodes: [1.5, 0.5, 0.25, 0.1], groups: {}, guards: 1, camps: 2, bonus: 1 }),
    ugPerDay: () => 8,
    UG: { themes: [{ key: "flooded", zh: "水淹" }, { key: "volcanic", zh: "火山" }],
      geodes: [{ zh: "普通", en: "Common" }, { zh: "少见", en: "Uncommon" }, { zh: "稀有", en: "Rare" }, { zh: "传说", en: "Legendary" }] },
    settings: { ugTo: 300 },
    language: () => "zh",
  };
  const { api } = sandboxWith(["ugDayPlan"], common);
  const plan = api.ugDayPlan({}, now);
  assert.equal(plan.perDay, 8);
  assert.equal(plan.work.left, 5);
  assert.equal(plan.running.length, 1);
  assert.equal(plan.running[0].bay, 1);
  assert.equal(plan.running[0].theme, "水淹");
  assert.equal(plan.running[0].floor, 20);
  assert.equal(plan.from, 100, "从当前最佳层对应的起始档开跑");
  assert.equal(plan.to, 300, "目标层取设置");
  assert.equal(plan.trips.length, 5, "剩余 5 次 → 5 趟");
  assert.equal(plan.trips.map((row) => row.bay).join(","), "2,1,2,1,2", "槽位 1 已被占，第一趟排槽位 2，之后轮转");
  assert.equal(plan.trips.map((row) => row.index).join(","), "1,2,3,4,5");
  assert.equal(plan.trips[0].minutes, 10);
  assert.equal(plan.totalGeodes[0], 1.5 * 5);
  assert.equal(plan.totalGeodes[3], 0.1 * 5);

  const htmlApi = sandboxWith(["ugDayPlanHtml", "ugDayPlan"], {
    ...common,
    ugGeodeText: () => "普通2 ｜ 少见1",
    t: (key) => TEXT.zh[key] || key,
    escapeHtml: (value) => String(value),
    pensionMinutes: (ms) => `${Math.round(ms / 60000)} 分钟`,
  }).api;
  const html = htmlApi.ugDayPlanHtml({}, now);
  assert.ok(html.includes(TEXT.zh.ugPlanTitle));
  assert.ok(html.includes("5 / 8"), "今日剩余 5 / 8");
  assert.ok(html.includes("槽位 1 · 水淹 · 第 20/100"), "正在跑的槽位");
  assert.ok(html.includes("第 1 趟 → 槽位 2 · 火山 · 100 → 300 · 约 10 分钟"));
  assert.ok(html.includes("第 2 趟 → 槽位 1 · 水淹 · 100 → 300 · 约 10 分钟"));
  assert.ok(html.includes("普通 7.50"), "5 趟的晶洞期望");
  assert.ok(block("ugPanelHtml").includes("ugDayPlanHtml(save)"));
});

test("界面与只读契约：两张新卡挂进收集页，双语文案齐全，渲染函数不碰存档", () => {
  for (const key of ["farmTitle", "farmHeadPlace", "farmHeadScore", "farmHeadGate", "farmScoreLine", "farmGateNext", "farmGateLast", "farmStay", "farmSwitch", "farmNote",
    "shinyTitle", "shinyPerBattle", "shinyRates", "shinyDexDone", "shinyDexTodo", "shinyBuff", "shinyPure", "shinyMap", "shinyStarf", "shinyRound", "shinyNote",
    "pensionColsTitle", "pensionColReady", "pensionColReadyNow", "pensionColNext", "pensionColBerry", "pensionColBerryCount", "pensionColBerryRate", "pensionColBerryNone", "pensionNextGrid",
    "ugPlanTitle", "ugPlanLeft", "ugPlanRunning", "ugPlanGeodes", "ugPlanNoDispatch", "ugPlanTrip", "ugPlanGeodeExpect", "ugPlanNote"]) {
    assert.ok(TEXT.zh[key], `missing zh ${key}`);
    assert.ok(TEXT.en[key], `missing en ${key}`);
    assert.notEqual(TEXT.zh[key], TEXT.en[key], `${key} 需要英译`);
  }
  for (const needle of ['id="pca-farm-rank"', 'id="pca-shiny-forecast"', ".pca-egg-cols{display:grid", "pca-egg-cell.on", "renderFarmRank(); renderShinyForecast();"]) {
    assert.ok(source.includes(needle), `missing ${needle}`);
  }
  assert.ok(block("shinyForecastHtml").includes("formatWait(report.battles)"));
  assert.ok(block("ugDayPlan").includes("dryRun: true"));
  for (const name of ["farmRankReport", "farmRankHtml", "renderFarmRank", "wildShinyRate", "routeShinyReport", "shinyForecastHtml", "renderShinyForecast", "pensionColumnsHtml", "ugDayPlan", "ugDayPlanHtml"]) {
    const body = block(name);
    assert.equal(/localStorage\.setItem|save\.\w+\s*=|pacedClick\(|\.click\(/.test(body), false, `${name} 不该碰存档或点控件`);
  }
});
