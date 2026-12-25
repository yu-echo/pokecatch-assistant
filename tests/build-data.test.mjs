import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");
const packageJson = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const viteConfig = fs.readFileSync(new URL("../vite.config.mjs", import.meta.url), "utf8");
const marker = "const DATA = ";
const start = source.indexOf(marker) + marker.length;
const end = source.indexOf(";", start);
const data = JSON.parse(source.slice(start, end));
const textStart = source.indexOf("const TEXT = ") + "const TEXT = ".length;
const textEnd = source.lastIndexOf(";", source.indexOf("const DEFAULT_SETTINGS", textStart));
const uiText = vm.runInThisContext(`(${source.slice(textStart, textEnd)})`);

// habitatWeights / routeWeights 现在会读当前季节（`#arena[data-season]`）。
// 单测里没有 DOM，统一按「季节未知」处理 —— 未知就不做季节排除，旧断言全部保持原样。
// 需要验证季节行为的用例自己在 context 里覆盖成 "autumn" / "spring"。
globalThis.currentSeason = () => null;

function sourceFunctionText(name) {
  const signature = `function ${name}(`;
  const functionStart = source.indexOf(signature);
  assert.notEqual(functionStart, -1, `missing function ${name}`);
  const parametersStart = source.indexOf("(", functionStart);
  let parameterDepth = 0;
  let bodyStart = -1;
  for (let index = parametersStart; index < source.length; index += 1) {
    if (source[index] === "(") parameterDepth += 1;
    if (source[index] === ")" && --parameterDepth === 0) {
      bodyStart = source.indexOf("{", index);
      break;
    }
  }
  assert.notEqual(bodyStart, -1, `missing function body for ${name}`);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(functionStart, index + 1);
  }
  throw new Error(`unterminated function ${name}`);
}

function sourceFunction(name) {
  return vm.runInThisContext(`(${sourceFunctionText(name)})`);
}

function sourceFunctions(names, context = {}) {
  // habitatWeights / routeWeights 现在会读当前季节（`#arena[data-season]`）。
  // 单测里没有 DOM，统一按「季节未知」处理 —— 未知就不做季节排除，下面那些 bucket 断言保持原样。
  const sandbox = { currentSeason: () => null, SEASON_KEYS: ["spring", "summer", "autumn", "winter"], ...context, result: null };
  vm.createContext(sandbox);
  vm.runInContext(`${names.map(sourceFunctionText).join("\n")}\nresult = { ${names.join(", ")} };`, sandbox);
  return sandbox.result;
}

test("generated data matches the inspected game build", () => {
  // 3e8639af06 是 2026-12-20 线上包（游戏 v0.6.29）：与 242da9ca97 逐字段比只有 2 处差异：
  //   · mega.spotFresh.from 30 → 35（定点刷新的保底次数）；
  //   · mega.chapter.pity.shinyFrom 5 → 10（章节首领异色保底次数）。
  //   lang 包 2bd229d5ee：0 条文案差异；species / chapters / specialZones / habitats / battle / casino 全部照旧。
  // 84d26a2ecc 是 2026-12-25 线上包（boot BUILD d26d21e3d6，lang dd74fd52d5）：与 3e8639af06 除 appBuild/langBuild
  //   外逐字段一致（归一化后构建产物逐字节相同）；新包多了运行时的 SPECIALS（90125/90225/90025），
  //   构建脚本提取进 species → 907 → 910（基础 721 + 特殊形态 189）。
  // 242da9ca97 是 2026-12-16 晚线上新包（784c82c0ab → 242da9ca97）：与上一版逐字段比只有 3 处差异：
  //   · 章节 67（七宝市 Maillard）第 5 步 levelBand [20,21] → [18,20]；
  //   · 推币机天空币 every 100 → 50，bins 权重 30/66/80/66/30 → 24/80/64/80/24；
  //   · lang 包 b47274157a → 0c72ec696e，0 条文案差异；species / chapters / mega / specialZones 全部照旧。
  // 784c82c0ab 是 2026-12-15 线上换的新包（95e43dca13 → 784c82c0ab）：
  //   species 906 → 907：多了 49317「阿尔宙斯 (妖精)」（fairy，d=493-Q）；
  //   好友狩猎区（Safari des Amis）的出没键从 day/night/rain 改成 storm，少数权重改成 5 / 0.2。
  //   其余 chapters 102 / specialZones 56 / moves / mega / casino / battle 参数全部照旧。
  // 95e43dca13（12-12）是只换哈希的包：与 4a1547283b 逐字段比对 0 处数据差异。
  // 4a1547283b（12-10）本身也是只换哈希：与 04653a29e3 比同样 0 处数据差异，
  // 「活动界面变了」是 v0.6.0 的新布局，不是数据变动。
  // 04653a29e3 是 2026-12-09 19:30 游戏自己弹「有新版本」那次换的包：同样**只换了哈希**。
  // d013573e60（12-08 23:01）是上一版：章节没变，只有朋友狩猎区从 197 个物种缩到 94。
  // bd2af65dff（12-08 中午）带进来的卡洛斯（dex 650–721、章节 84–101）全部保留。
  assert.equal(data.appBuild, "84d26a2ecc");
  assert.equal(data.langBuild, "dd74fd52d5");
  assert.deepEqual(data.mega.spotFresh, { from: 35, step: 0.005 });
  assert.equal(data.mega.chapter.pity.shinyFrom, 10);
  assert.equal(Object.keys(data.species).length, 910);
  assert.equal(data.chapters.length, 102);
  assert.equal(data.species[4].n, "小火龙");
  assert.deepEqual(data.species[4].t, ["fire"]);
  assert.equal(data.evolutions[273][0].to, 274);
  assert.equal(data.chapters[0].gym, true);
  assert.equal(data.chapters[0].levelCap, 20);
  assert.equal(data.battle.maxLevel, 100);
  assert.equal(data.battle.levelGap, 1.06);
  assert.equal(data.battle.gymDamage, 1.3);
  assert.deepEqual(data.battle.gymTrainers.counts, [1, 2, 2, 3]);
  assert.deepEqual(data.battle.gymTrainers.below, [4, 2, 2]);
  assert.equal(
    data.specialZones.find((item) => item.id === 48701).condition.list[1].text,
    "获得白金宝珠：在精英I中打败骑拉帝纳",
  );
  assert.equal(
    data.specialZones.find((item) => item.id === 49201).condition.list[1].text,
    "白天带着谢米在队伍中，在花苑花田收下葛拉西蒂亚花",
  );
  // 卡洛斯：18 章、新神兽区、玛纳霏蛋门的狱之瓶
  assert.equal(data.chapters[84].region, "kalos");
  assert.equal(data.chapters[101].region, "kalos");
  assert.ok(data.chapters.filter((item) => item.region === "kalos").length === 18);
  for (const id of [716, 717, 718, 719, 720, 721]) {
    assert.ok(data.specialZones.some((item) => item.id === id), `missing Kalos special zone #${id}`);
  }
  assert.deepEqual(
    data.eliteItemSources.find((item) => item.key === "prison-bottle"),
    { key: "prison-bottle", zone: 720, tier: 1 },
  );
});

test("版本号是 YYMMDD.N，且以 package.json 为唯一来源", () => {
  // 「261208.1」= 2026-12-08 当天第 1 版。纯数字分段，Tampermonkey 比较不会翻车
  // （带字母的 v10 / v9 会被按字符串比，v10 < v9 会被判成降级）。
  assert.match(packageJson.version, /^\d{6}\.\d+$/, "package.json 版本必须是 YYMMDD.N");
  const headerVersion = source.match(/^\/\/ @version\s+(\S+)$/m)?.[1];
  const constantVersion = source.match(/const VERSION = "([^"]+)"/)?.[1];
  assert.equal(headerVersion, packageJson.version, "文件头 @version 必须跟 package.json 一致");
  assert.equal(constantVersion, packageJson.version, "代码里的 VERSION 必须跟 package.json 一致");
  // vite 配置不再抄一份版本号，改为运行时从 package.json 读
  assert.equal(/version: "[\d.]/.test(viteConfig), false, "vite.config.mjs 不许写死版本号");
  assert.ok(viteConfig.includes("version: pkgVersion"));
  // 自动更新走「只放构建产物的公开仓」，源码私库不外露；不许指回已停更的上游
  const updateUrl = source.match(/^\/\/ @updateURL\s+(\S+)$/m)?.[1];
  const downloadUrl = source.match(/^\/\/ @downloadURL\s+(\S+)$/m)?.[1];
  assert.ok(updateUrl && downloadUrl, "没有 @updateURL / @downloadURL，Tampermonkey 就不会自动更新");
  assert.equal(updateUrl, downloadUrl, "两个地址保持一致");
  assert.equal(
    updateUrl,
    "https://raw.githubusercontent.com/yu-echo/pokecatch-assistant/main/dist/pokecatch-assistant.user.js",
  );
  assert.equal(updateUrl.includes("stdAri"), false, "不许再指回已停更的上游");
  assert.equal(/\/raw\/[0-9a-f]{40}\//.test(updateUrl), false, "别钉死 commit sha，否则永远拉同一版");
  assert.ok(viteConfig.includes('namespace: "local.pokecatch.assistant.dev"'));
  assert.ok(viteConfig.includes("/;\\r?\\n  const SAVE_KEY/"));
  const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.ok(readme.includes(`version-${packageJson.version}-blue`), "README 徽章版本要跟 package.json 对齐");
  // 上游停在 v0.17.4，数据基线早就不对；README 不许再出现「一键安装上游版」这种会把人带坑里的说法
  assert.equal(readme.includes("raw.githubusercontent.com/stdAri"), false, "README 不该再指向已停更的上游");
  assert.ok(readme.includes("yu-echo/pokecatch-assistant"));
});

test("compatibility verifies known bundles and allows structurally compatible unknown bundles", () => {
  const document = {
    scripts: [{ src: "https://pokecatch-online.pages.dev/bundle/app.7acad22262.js" }],
    querySelector: () => ({}),
  };
  const { validateCompatibility } = sourceFunctions(["gameBuild", "validateCompatibility"], {
    DATA: data,
    COMPATIBLE_APP_BUILDS: new Set([data.appBuild, "242da9ca97", "04653a29e3", "fa3dcbd8be", "d9070633e4", "6cf4932077", "f382fb907a", "f0f2fa4e23", "c6e894e455", "355cbfe644", "7acad22262", "021c85dbba", "6e45170313", "95e43dca13"]),
    document,
  });
  assert.deepEqual(
    { ok: validateCompatibility().ok, verified: validateCompatibility().verified },
    { ok: true, verified: true },
  );
  document.scripts = [{ src: "https://pokecatch-online.pages.dev/bundle/app.021c85dbba.js" }];
  assert.equal(validateCompatibility().verified, true);
  document.scripts = [{ src: "https://pokecatch-online.pages.dev/bundle/app.6e45170313.js" }];
  assert.equal(validateCompatibility().verified, true);
  document.scripts = [{ src: "https://pokecatch-online.pages.dev/bundle/app.unknown.js" }];
  const unknown = validateCompatibility();
  assert.equal(unknown.ok, true);
  assert.equal(unknown.verified, false);
  assert.equal(unknown.expected, "84d26a2ecc, 242da9ca97, 04653a29e3, fa3dcbd8be, d9070633e4, 6cf4932077, f382fb907a, f0f2fa4e23, c6e894e455, 355cbfe644, 7acad22262, 021c85dbba, 6e45170313, 95e43dca13");
  document.querySelector = (selector) => selector === "#timeline" ? null : {};
  const incompatible = validateCompatibility();
  assert.equal(incompatible.ok, false);
  assert.deepEqual(Array.from(incompatible.missing), ["#timeline"]);
});

test("Feather Badge scales Winona to the chapter's actual level range", () => {
  const helpers = sourceFunctions(["chapter", "scaledBossTeam"], { DATA: data });
  assert.deepEqual(
    Array.from(helpers.scaledBossTeam(37), (enemy) => enemy.level),
    [41, 41, 43, 44, 44, 47],
  );
  const feather = data.chapters[37];
  assert.ok(feather.steps.some((step) => step.kind === "route" && step.name === "119号道路"));
  assert.ok(feather.steps.some((step) => step.kind === "heal"));
  assert.ok(feather.steps.some((step) => step.kind === "gym"));
});

test("battle data keeps inherited moves and projects explicit route species", () => {
  assert.ok(data.species[171].l.some(([, key]) => key === "thunderbolt"));
  const { projectEnemySpeciesId } = sourceFunctions(["projectEnemySpeciesId"], {
    DATA: data,
    species: (id) => data.species[id],
    baseStatTotal: (id) => data.species[id].s.reduce((sum, stat) => sum + stat, 0),
  });
  assert.equal(projectEnemySpeciesId(41, 56), 169);
  assert.ok(data.chapters[39].steps.some((step) => step.species?.includes(41)));
});

test("current chapter simulation prefers the generated saved node order", () => {
  const { savedChapterBattleSequence } = sourceFunctions(["savedChapterBattleSequence"], {
    DATA: data,
    chapter: () => ({ ace: 57 }),
    species: (id) => data.species[id],
    projectEnemySpeciesId: (id) => id,
  });
  const sequence = savedChapterBattleSequence({ adv: { chapter: 39, nodes: [
    { type: "wild", id: 320, level: 52, name: "124号道路" },
    { type: "trainer", team: [[169, 56], [169, 56]], double: true, name: "宇宙中心" },
    { type: "heal", name: "绿岭市" },
  ] } }, 39);
  assert.deepEqual(Array.from(sequence, (entry) => entry.kind), ["wild", "trainer", "heal"]);
  assert.equal(sequence[1].slots, 2);
  assert.deepEqual(Array.from(sequence[1].enemies, (enemy) => enemy.id), [169, 169]);
});

test("deterministic status model applies official durations, immunities, and residual damage", () => {
  const helpers = sourceFunctions(["canInflictStatus", "applyBattleStatus", "beforeBattleAction", "afterBattleAction"], {
    DATA: data,
    species: (id) => data.species[id],
    battleStats: () => ({ atk: 100, def: 100 }),
  });
  assert.equal(helpers.canInflictStatus({ id: 4, status: null }, "burn"), false);
  assert.equal(helpers.canInflictStatus({ id: 81, status: null }, "poison"), false);

  const burned = { id: 1, level: 50, maxHp: 80, hp: 80, status: null, statusLeft: 0 };
  helpers.applyBattleStatus(burned, "burn");
  for (let turn = 0; turn < 5; turn += 1) assert.equal(helpers.afterBattleAction(burned), 10);
  assert.equal(burned.hp, 30);
  assert.equal(burned.status, null);

  const sleeping = { id: 1, level: 50, status: null, statusLeft: 0 };
  helpers.applyBattleStatus(sleeping, "sleep");
  assert.deepEqual([0, 1, 2].map(() => helpers.beforeBattleAction(sleeping).skip), [true, true, true]);
  assert.equal(helpers.beforeBattleAction(sleeping).skip, false);
});

test("chapter simulation carries damage between battles and honors healing nodes", () => {
  const simulationFunctions = [
    "freshBattleUnit", "battleMatchup", "pickBattleAllies", "statusEffectOf", "canInflictStatus",
    "applyBattleStatus", "procBattleStatus", "statusMoveAgainst", "battleSpeed", "beforeBattleAction",
    "afterBattleAction", "chooseBattleTarget", "performBattleAction", "simulateDeterministicBattle", "simulateChapterTeam",
  ];
  const simulationContext = {
    DATA: data,
    species: () => ({ t: ["normal"], l: [] }),
    typeEffect: () => 1,
    learnedMoves: () => [],
    battleStats: (mon) => ({ hp: 10, atk: 10, def: 10, spe: mon.uid?.startsWith("enemy-") ? 10 : 20 }),
    bestDamageMove: (attacker) => ({ move: { key: "tackle", type: "normal", power: 40, accuracy: 100 }, damage: attacker.uid?.startsWith("enemy-") ? 4 : 6 }),
  };
  const helpers = sourceFunctions([
    ...simulationFunctions,
  ], {
    ...simulationContext,
    chapterBattleSequence: () => [
      { kind: "wild", name: "A", enemies: [{ id: 1, level: 1 }] },
      { kind: "wild", name: "B", enemies: [{ id: 1, level: 1 }] },
    ],
  });
  const save = {};
  const team = [{ uid: "ally", id: 4, level: 10 }];
  assert.equal(helpers.simulateChapterTeam(save, team, 0).remainingHp, 0.2);

  const healed = sourceFunctions([
    ...simulationFunctions,
  ], {
    ...simulationContext,
    chapterBattleSequence: () => [
      { kind: "wild", name: "A", enemies: [{ id: 1, level: 1 }] },
      { kind: "heal", name: "Center" },
      { kind: "wild", name: "B", enemies: [{ id: 1, level: 1 }] },
    ],
  });
  assert.equal(healed.simulateChapterTeam(save, team, 0).remainingHp, 0.6);
});

test("whole-team chapter optimization can replace a greedy weak member", () => {
  let simulations = 0;
  const helpers = sourceFunctions(["chapterSimulationScore", "optimizeChapterTeam"], {
    chapter: () => ({ steps: [{ kind: "route" }] }),
    scoreCandidate: (mon) => ({ score: mon.score }),
    teamIdentity: (mon) => mon.id,
    teamMembersConflict: (a, b) => a.id === b.id,
    // 池子上限是模块级常量，沙箱只抠函数，得显式喂进去。
    TEAM_POOL_LIMIT: 30,
    simulateChapterTeam: (_save, team) => {
      simulations += 1;
      const clear = team.some((mon) => mon.id === 7);
      return { clear, reachedLeader: clear, completed: clear ? 10 : 8, total: 10, remainingHp: clear ? 0.5 : 0.1 };
    },
  });
  const initial = [1, 2, 3, 4, 5, 6].map((id) => ({ uid: `m${id}`, id, score: 100 - id }));
  const candidates = [...initial, { uid: "m7", id: 7, score: 1 }];
  const optimized = helpers.optimizeChapterTeam(
    { teamSets: { list: [[], [], [], [], initial.map((mon) => mon.uid)] } },
    candidates,
    initial,
    37,
    { enemies: [], levelWeight: 0, preferredLevel: null, targetLevel: 47 },
    new Set(),
  );
  assert.equal(optimized.simulation.clear, true);
  assert.ok(optimized.team.some((mon) => mon.id === 7));
  assert.ok(simulations <= 73, `expected a bounded search, received ${simulations} simulations`);
});

test("chapter optimization worker computes off-thread payloads before team application", () => {
  let posted = null;
  const { chapterOptimizationWorker } = sourceFunctions(["chapterOptimizationWorker"], {
    self: { postMessage: (value) => { posted = value; } },
  });
  chapterOptimizationWorker({ data: {
    allies: [
      { uid: "weak", identity: "weak", maxHp: 10, matchups: { foe: { outgoing: 1, incoming: 10, allyFirst: false } } },
      { uid: "strong", identity: "strong", maxHp: 10, matchups: { foe: { outgoing: 10, incoming: 1, allyFirst: true } } },
    ],
    sequence: [{ kind: "leader", name: "Boss", enemies: [{ key: "foe", id: 1, level: 10, maxHp: 10 }] }],
    initialUids: ["weak"],
    excludedSignatures: [],
  } });
  assert.deepEqual(Array.from(posted.uids), ["strong"]);
  assert.equal(posted.simulation.clear, true);
  assert.ok(source.includes("await optimizeChapterTeamAsync("));
  assert.ok(source.includes('new Worker(blobUrl)'));
  assert.ok(source.includes("后台配队期间章节或候选发生变化"));
});

// 2026-12-08：战斗调试模式整套删除（IndexedDB 记录 + 导出 + 面板入口都在）。
// 它原本是给上游作者调战斗 bug 用的，私人使用里从没打开过，留在诊断页只是占地方。
test("battle debugging stays removed from the shipped script", () => {
  for (const leftover of [
    'const DEBUG_DB_NAME = "pokecatch-assistant-debug"',
    'data-act="debug-export"',
    'data-act="debug-clear"',
    "recordDebugDecision(",
    "captureDebugState(",
    "settings.debugBattle",
  ]) {
    assert.equal(source.includes(leftover), false, `${leftover} 不该再出现`);
  }
  assert.equal(source.includes("indexedDB.open"), false, "助手不碰 IndexedDB");
});

test("league chapters use the shared Pokemon League map entry", () => {
  const league = data.chapters.filter((item) => item.league);
  assert.ok(league.some((item) => item.index === 9));
  assert.ok(league.some((item) => item.index === 64));
  assert.ok(league.some((item) => item.index === 82));
  assert.equal(data.chapters[8].league, false);
  const switchChapter = source.slice(
    source.indexOf("async function switchChapter"),
    source.indexOf("async function enterSpecialZone"),
  );
  assert.ok(switchChapter.includes('const mapChapter = group.length ? "L" : chapterIndex;'));
  assert.ok(switchChapter.includes('`.mp-row[data-ch="${mapChapter}"]`'));
  assert.ok(switchChapter.includes('`.mp-go[data-go="${mapChapter}"]`'));
  assert.ok(switchChapter.includes("group.some((item) => item.index === save.adv.chapter)"));
});

test("Rotom forms are extracted as conditional static encounters", () => {
  const encounters = data.chapters.flatMap((item) => (
    (item.staticEncounters || []).map((encounter) => ({ chapter: item.index, ...encounter }))
  ));
  const rotom = encounters.filter((item) => item.id >= 47901 && item.id <= 47905);
  assert.deepEqual(rotom.map((item) => item.id).sort((a, b) => a - b), [47901, 47902, 47903, 47904, 47905]);
  assert.ok(rotom.every((item) => item.chance === 0.25 && item.caught.includes(479)));
  assert.deepEqual(rotom.find((item) => item.id === 47901).skies, ["ash", "sun"]);
  assert.deepEqual(rotom.find((item) => item.id === 47902).skies, ["rain", "storm"]);
  assert.equal(rotom.find((item) => item.id === 47903).night, true);
  assert.deepEqual(rotom.find((item) => item.id === 47904).skies, ["storm"]);
  assert.equal(rotom.find((item) => item.id === 47905).day, true);
  assert.ok(source.includes("for (const encounter of item.staticEncounters || [])"));
  assert.ok(source.includes('await exclusive("静态事件本轮未生成"'));
});

test("quest-only habitat entries do not become ordinary wild encounters", () => {
  // 需求（quest: 前缀的表）不能混进野生表。注意：442 花岩怪 / 610 牙牙 / 636 燃烧虫
  // 在卡洛斯「Safari des Amis」里是**真野生**（新包实测 night=5 / base=0.2 / storm=0.2 等），
  // 所以这里只断言「没有 quest: 表」，不再一刀切说这几只哪儿都不能出没。
  const questOnly = [47901, 47902, 47903, 47904, 47905];
  for (const habitat of Object.values(data.habitats)) {
    assert.ok(Object.keys(habitat).every((table) => !table.startsWith("quest:")));
  }
  const helpers = sourceFunctions(["habitatWeights"], { DATA: data });
  const cases = [
    ["Route 209|dppt:sinnoh-route-209-area", "night", null, 442],
    ["Grotte Parsemille|bw:mistralton-cave-area", "day", null, 610],
    ["Désert Délassant|bw:desert-resort-entrance+bw:desert-resort-area", "day", "sun", 636],
  ];
  for (const [key, phase, weather, id] of cases) {
    assert.equal(helpers.habitatWeights(data.habitats[key], phase, weather)[id], undefined);
  }
  for (const habitat of Object.values(data.habitats)) {
    for (const table of Object.values(habitat)) {
      for (const id of questOnly) assert.equal(table[id], undefined, `Rotom #${id} 不该出现在野生表里`);
    }
  }
});

test("season-locked species vanish outside their season", () => {
  const key = "Forêt d'Empoigne|bw:pinwheel-forest-outside+bw:pinwheel-forest-inside";
  const habitat = data.habitats[key];
  const spring = sourceFunctions(["habitatWeights"], { DATA: data, currentSeason: () => "spring" }).habitatWeights(habitat, "day", null);
  const autumn = sourceFunctions(["habitatWeights"], { DATA: data, currentSeason: () => "autumn" }).habitatWeights(habitat, "day", null);
  const unknown = sourceFunctions(["habitatWeights"], { DATA: data }).habitatWeights(habitat, "day", null);

  // 季节桶是加权表，不是白名单：季内的 15.5 要覆盖 base 的 10.3。
  assert.equal(spring[540], 15.5);
  assert.equal(spring[541], 15.5);
  assert.equal(spring[543], 7.8);
  assert.equal(spring[544], 7.8);

  // 秋天：这四只只在 spring 出没，游戏侧硬排除，助手也必须清零 —— 这就是「没出没时段还在抓」的真因。
  for (const id of [540, 541, 543, 544]) {
    assert.equal(autumn[id], undefined, `#${id} 只在春天出没，秋天必须消失`);
  }
  // 不受季节影响的种照旧。
  assert.equal(autumn[519], 10.3);
  // 新包把 550 索罗亚的白天权重写成 0（只在夜里出没），55001 索罗亚克反过来只在白天。
  assert.equal(autumn[550], undefined, "索罗亚白天权重 0，午后必须消失");
  const autumnNight = sourceFunctions(["habitatWeights"], { DATA: data, currentSeason: () => "autumn" })
    .habitatWeights(habitat, "night", null);
  assert.equal(autumnNight[550], 12.4);
  assert.equal(autumnNight[55001], undefined, "索罗亚克只在白天出没");
  // 昼夜桶里的 0 值仍然要清零，别被季节层又救回来。
  assert.equal(autumn[546], undefined);
  assert.equal(spring[546], undefined);
  assert.equal(spring[495], 3.4);

  // 认不出季节就不做排除（宁可多抓，也别凭空的把目标砍掉），旧行为原样保留。
  assert.equal(unknown[540], 10.3);
  assert.equal(unknown[544], 5.2);

  // 季节一换队列就得重算，否则会一直沿着旧目标跑。
  assert.ok(sourceFunctionText("collectionQueueSignature").includes("currentSeason()"));
});

test("currentSeason: #arena[data-season] 优先，没有这个属性时按游戏同一套 3 天一季的日历公式算", () => {
  const read = (node, at) => sourceFunctions(["currentSeason"], {
    document: { querySelector: () => node },
  }).currentSeason(at);
  const at = (month, day) => new Date(2026, month - 1, day, 12).getTime();
  assert.equal(read({ dataset: { season: "autumn" } }, at(12, 20)), "autumn");
  assert.equal(read({ dataset: { season: "winter" } }, at(12, 20)), "winter");
  // 2026-12-20 真机：在巨人洞窟（室内）时游戏 delete 掉 data-season，旧代码返回 null →
  // 季节排除失效 → 只在春天出没的虫宝包又成可抓目标 → 甲虫徽章 ⇄ 巨人洞窟 每 2.5 分钟来回换队。
  assert.equal(read({ dataset: {} }, at(12, 20)), "winter");
  assert.equal(read({ dataset: { season: "monsoon" } }, at(12, 20)), "winter", "不认识的季节值不采信，按日期算");
  assert.equal(read(null, at(12, 20)), "winter", "#arena 还没渲染出来也按日期算");
  // 每 3 天一季：12-20 冬 → 12-21 春 → 12-24 夏 → 12-27 秋 → 12-30 冬（与游戏 DAYTIME.season 同一天换季）。
  assert.equal(read(null, at(12, 21)), "spring");
  assert.equal(read(null, at(12, 23)), "spring");
  assert.equal(read(null, at(12, 24)), "summer");
  assert.equal(read(null, at(12, 27)), "autumn");
  assert.equal(read(null, at(12, 30)), "winter");
});

test("Rotom static plans honor ownership, daytime, and route weather", () => {
  const settings = { regionScope: "all", customRegions: [] };
  const helpers = sourceFunctions([
    "chapter", "currentRegion", "isCaught", "habitatForRoute", "daytimePhaseAt", "weatherHash",
    "routeClimate", "chapterClimate", "generatedWeatherForRoute", "currentWeatherForRoute",
    "habitatWeights", "routeWeights", "unlockedRegions", "collectionScopeRegions", "availableChapters",
    "chapterSwitchBlocked", "plansForSpecies",
  ], { DATA: data, settings });
  const save = {
    adv: { chapter: 65, unlocked: 65, gifts: {} },
    dex: { 479: { caught: 1 } },
    roam: { at: {} },
  };
  const start = new Date(2026, 10, 17, 0, 0, 0).getTime();
  const available = new Set();
  for (let hour = 0; hour < 24 * 14; hour += 1) {
    const at = start + hour * data.weather.slotMs;
    for (const id of [47901, 47902, 47903, 47904, 47905]) {
      if (helpers.plansForSpecies(save, id, at).some((plan) => plan.static)) available.add(id);
    }
  }
  assert.deepEqual([...available].sort((a, b) => a - b), [47901, 47902, 47903, 47904, 47905]);
  assert.equal(helpers.plansForSpecies({ ...save, dex: {} }, 47905, start + 12 * data.weather.slotMs).length, 0);
  const mowDay = helpers.plansForSpecies(save, 47905, start + 12 * data.weather.slotMs)[0];
  assert.equal(mowDay.static, true);
  assert.equal(mowDay.chapter, 52);
  assert.equal(helpers.plansForSpecies(save, 47905, start + 22 * data.weather.slotMs).length, 0);
});

test("new regions accept missing presets and only recommend locally available Pokemon", () => {
  const readSave = sourceFunctionText("readSave");
  const makeReader = (value) => {
    // readSave 现在带缓存：沙盒里得把缓存状态和 perf 计数器一起给它。
    const sandbox = {
      SAVE_KEY: "gachamon-save-v1",
      localStorage: { getItem: () => JSON.stringify(value) },
      perf: { readSaveCalls: 0, saveParses: 0, saveBytes: 0 },
      result: null,
    };
    vm.createContext(sandbox);
    vm.runInContext(
      `let saveCacheRaw = null; let saveCacheValue = null;\n${readSave}\nresult = readSave;`,
      sandbox,
    );
    return sandbox.result;
  };
  const separatedSave = {
    adv: { chapter: 30, unlocked: 30 },
    mons: [],
    dex: {},
    team: [],
    link: { from: "johto", to: "hoenn", side: "to", stash: { teamSets: { list: [] } } },
  };
  assert.doesNotThrow(() => makeReader(separatedSave)());
  assert.throws(
    () => makeReader({ ...separatedSave, teamSets: {} })(),
    /游戏存档结构不兼容/,
  );

  const { pokemonHomeRegion, isMonAvailableInCurrentRegion, availableTeamCandidates, requiredTeamSize } = sourceFunctions([
    "pokemonHomeRegion",
    "isMonAvailableInCurrentRegion",
    "availableTeamCandidates",
    "baseStatTotal",
    "undergroundRank",
    "combinedStatMultiplier",
    "combinedStatValue",
    "normalizeCandidatePool",
    "teamIdentity",
    "preferredTeamCandidates",
    "teamCandidatesForRecommendation",
    "requiredTeamSize",
  ], { DATA: data, REGION_ORDER: ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"], species: (id) => data.species[id], settings: { candidatePool: { enabled: false, minPower: 500, uids: [] } } });
  const mons = [
    { uid: "old-1", id: 1, level: 90, reg: "kanto" },
    { uid: "old-2", id: 152, level: 80, reg: "kanto2" },
    ...Array.from({ length: 4 }, (_, index) => ({ uid: `new-${index + 1}`, id: 252 + index, level: 5 + index, reg: "hoenn" })),
  ];
  const save = { ...separatedSave, mons };
  assert.deepEqual(
    Array.from(availableTeamCandidates(save), (mon) => mon.uid),
    ["new-1", "new-2", "new-3", "new-4"],
  );
  assert.equal(isMonAvailableInCurrentRegion(save, mons[0]), false);
  assert.equal(isMonAvailableInCurrentRegion(save, mons[2]), true);
  assert.equal(pokemonHomeRegion(mons[1]), "johto");
  assert.equal(requiredTeamSize(save), 4);
  assert.equal(requiredTeamSize({ ...save, link: { ...save.link, side: "from" } }), 2);
  assert.ok(source.includes("const rawCandidates = candidateOverride ?? teamCandidatesForRecommendation(save);"));
  assert.ok(source.includes("removeClearlyDominatedCandidates(save, knownCandidates"));
  assert.ok(source.includes("const fullTeamSize = requiredTeamSize(save);"));
});

test("automatic teams follow the game's own beingOf/TEAM_APART rules (one mega, one shared being group)", () => {
  const megaA = data.mega.gems[0].mega;
  const megaB = data.mega.gems[1].mega;
  const { teamIdentity, teamMembersConflict } = sourceFunctions(["teamIdentity", "teamMembersConflict"], {
    species: (id) => data.species[id],
    SPECIAL_TEAM_APART: new Map([[643, [64602]], [644, [64601]]]),
  });
  // 和游戏 `beingOf`（压缩包里的 `mo`）对齐：
  //   · 所有超级进化形态共用一个 "mega" 组 —— 一队只能一只 mega，拖第二只进去第一只被顶回电脑；
  //   · 同种闪光/普通算两组（游戏允许它们同队）；独占形态与基础种族同组（代欧奇希斯）。
  assert.equal(teamIdentity({ id: megaA }), "mega");
  assert.equal(teamIdentity({ id: megaA }), teamIdentity({ id: megaB }), "all mega forms share one slot");
  assert.notEqual(teamIdentity({ id: 25, shiny: false }), teamIdentity({ id: 25, shiny: true }), "shiny and normal copies are separate groups in the game");
  assert.equal(teamIdentity({ id: 386 }), teamIdentity({ id: 38601 }));
  assert.notEqual(teamIdentity({ id: 351 }), teamIdentity({ id: 35101 }));
  assert.equal(teamIdentity({ id: 64601 }), teamIdentity({ id: 64602 }), "both Kyurem fusions are the same single form group");
  assert.equal(teamMembersConflict({ id: megaA }, { id: megaB }), true);
  assert.equal(teamMembersConflict({ id: 643 }, { id: 64602 }), true, "TEAM_APART pair");
  assert.equal(teamMembersConflict({ id: 643 }, { id: 646 }), false, "plain Kyurem is allowed next to Reshiram");
  assert.equal(teamMembersConflict({ id: 25, shiny: false }, { id: 25, shiny: true }), false);

  const { recommendTeam } = sourceFunctions(["recommendTeam"], {
    DEFAULT_LEVEL_WEIGHT: 0.22,
    enemyProfiles: () => [],
    teamCandidatesForRecommendation: (save) => save.mons,
    preferredTeamCandidates: () => [],
    teamIdentity,
    teamMembersConflict,
    scoreCandidate: (mon) => ({ score: mon.score, reason: String(mon.score) }),
    removeClearlyDominatedCandidates: (_save, candidates) => candidates,
    species: (id) => data.species[id],
  });
  const plan = recommendTeam({
    team: [],
    mons: [
      { uid: "weak-25", id: 25, score: 10 },
      { uid: "best-25", id: 25, score: 100 },
      { uid: "form-386", id: 38601, score: 90 },
      { uid: "base-386", id: 386, score: 80 },
      { uid: "mega-a", id: megaA, score: 99 },
      { uid: "mega-b", id: megaB, score: 98 },
      ...[1, 2, 3, 4, 5].map((id) => ({ uid: `unique-${id}`, id, score: 70 - id })),
    ],
  }, []);
  assert.equal(plan.mons.length, 6);
  assert.ok(plan.mons.some((mon) => mon.uid === "best-25"));
  assert.equal(plan.mons.filter((mon) => mon.id === 25).length, 1);
  assert.equal(plan.mons.filter((mon) => [386, 38601].includes(mon.id)).length, 1);
  assert.equal(plan.mons.filter((mon) => [megaA, megaB].includes(mon.id)).length, 1, "never two mega forms in one team");
  assert.equal(new Set(plan.mons.map(teamIdentity)).size, plan.mons.length);
  // 但闪光 + 普通同种可以一起上（游戏允许），别被当成重复踢掉。
  const mixed = recommendTeam({
    team: [],
    mons: [
      { uid: "plain-25", id: 25, shiny: false, score: 90 },
      { uid: "shiny-25", id: 25, shiny: true, score: 85 },
      ...[1, 2, 3, 4].map((id) => ({ uid: `mix-${id}`, id, score: 60 - id })),
    ],
  }, []);
  assert.equal(mixed.mons.length, 6);
  assert.ok(mixed.mons.some((mon) => mon.uid === "plain-25") && mixed.mons.some((mon) => mon.uid === "shiny-25"));
  // TEAM_APART：莱希拉姆与焰白酋雷姆不能同队，但普通酋雷姆不冲突。
  const legends = recommendTeam({
    team: [],
    mons: [
      { uid: "reshiram", id: 643, score: 100 },
      { uid: "white-kyurem", id: 64602, score: 99 },
      { uid: "kyurem", id: 646, score: 98 },
      ...[1, 2, 3, 4, 5].map((id) => ({ uid: `legend-fill-${id}`, id, score: 80 - id })),
    ],
  }, []);
  assert.equal(legends.mons.filter((mon) => [643, 64602].includes(mon.id)).length, 1, "TEAM_APART pair never shares a team");
  assert.ok(legends.mons.some((mon) => mon.id === 646), "plain Kyurem still teams up with Reshiram");
  assert.equal(legends.mons.length, 6);

  const retryWithoutSeventhSpecies = recommendTeam({
    team: [],
    mons: [...plan.mons, { uid: "another-25", id: 25, score: 5 }],
  }, [], { excludedSignatures: new Set([plan.signature]) });
  assert.equal(retryWithoutSeventhSpecies.mons.length, 6);
  assert.equal(retryWithoutSeventhSpecies.signature, plan.signature);
});

test("preset lineups are legalised against the game's conflict rules before dragging", () => {
  const megaA = data.mega.gems[0].mega;
  const megaB = data.mega.gems[1].mega;
  const { teamIdentity, teamMembersConflict, legalizePresetTeam } = sourceFunctions(
    ["teamIdentity", "teamMembersConflict", "legalizePresetTeam"], {
      species: (id) => data.species[id],
      SPECIAL_TEAM_APART: new Map([[643, [64602]], [644, [64601]]]),
      availableTeamCandidates: (save) => save.mons.filter((mon) => mon.level > 0),
      combinedStatValue: (mon) => mon.power,
    },
  );
  const save = {
    mons: [
      { uid: "m1", id: megaA, level: 100, power: 99 },
      { uid: "m2", id: megaB, level: 100, power: 98 },
      { uid: "a", id: 25, level: 100, power: 80 },
      { uid: "b", id: 6, level: 100, power: 70 },
      { uid: "c", id: 9, level: 100, power: 60 },
    ],
  };
  // 推荐阵容含两只 mega → 后一只被游戏踢回电脑。先剔除并说明原因，再用电脑里最强替补顶上，
  // 不再照单全拖换来一句「第五队未能完整应用」。
  const fixed = legalizePresetTeam(save, ["m1", "m2", "a"]);
  assert.deepEqual(Array.from(fixed.wanted), ["m1", "a", "b"]);
  assert.ok(fixed.dropped[0].includes(data.species[megaB].n), "the dropped mega is named");
  assert.ok(fixed.dropped[0].includes("一队只能一只超级进化"), "and the game rule is quoted");
  assert.deepEqual(Array.from(fixed.substitutes), [data.species[6].n]);
  assert.equal(teamMembersConflict(save.mons[0], save.mons[1]), true);
  // 替补池为空时只剔除，不硬凑重复成员。
  const noBackup = legalizePresetTeam({ mons: save.mons.slice(0, 2) }, ["m1", "m2"]);
  assert.deepEqual(Array.from(noBackup.wanted), ["m1"]);
  assert.deepEqual(Array.from(noBackup.substitutes), []);
  // TEAM_APART 成对冲突：莱希拉姆与焰白酋雷姆不能同队。
  const apart = legalizePresetTeam({
    mons: [{ uid: "r", id: 643, level: 100, power: 90 }, { uid: "w", id: 64602, level: 100, power: 80 }],
  }, ["r", "w"]);
  assert.deepEqual(Array.from(apart.wanted), ["r"]);
  assert.match(apart.dropped[0], /同组\/互斥不能同队/);
  // 电脑里没有的 uid 明确记成缺失，而不是悄悄丢掉。
  const missing = legalizePresetTeam(save, ["ghost"]);
  assert.match(missing.dropped[0], /电脑里没有这只/);
  assert.equal(missing.substitutes.length, 1, "a missing uid is replaced by the strongest available backup");
  assert.equal(typeof teamIdentity(save.mons[0]), "string");
});

test("training candidates are preferred and remaining slots use other available species", () => {
  const settings = { candidatePool: { enabled: true, minPower: 0, uids: ["preferred-1", "preferred-2", "preferred-duplicate"] } };
  const { recommendTeam } = sourceFunctions([
    "pokemonHomeRegion",
    "isMonAvailableInCurrentRegion",
    "availableTeamCandidates",
    "baseStatTotal",
    "undergroundRank",
    "combinedStatMultiplier",
    "combinedStatValue",
    "normalizeCandidatePool",
    "preferredTeamCandidates",
    "teamCandidatesForRecommendation",
    "teamIdentity",
    "recommendTeam",
  ], {
    DATA: data,
    settings,
    species: (id) => data.species[id],
    DEFAULT_LEVEL_WEIGHT: 0.22,
    enemyProfiles: () => [],
    scoreCandidate: (mon) => ({ score: mon.score, reason: String(mon.score) }),
    removeClearlyDominatedCandidates: (_save, candidates) => candidates,
    teamMembersConflict: (a, b) => a.id === b.id,
  });
  const plan = recommendTeam({
    team: [],
    mons: [
      { uid: "preferred-1", id: 1, level: 10, score: 1 },
      { uid: "preferred-2", id: 2, level: 10, score: 2 },
      { uid: "preferred-duplicate", id: 1, level: 10, score: 3 },
      ...[3, 4, 5, 6, 7].map((id) => ({ uid: `fallback-${id}`, id, level: 10, score: 100 - id })),
    ],
  }, []);
  assert.equal(plan.mons.length, 6);
  assert.ok(plan.mons.some((mon) => mon.uid === "preferred-duplicate"));
  assert.ok(plan.mons.some((mon) => mon.uid === "preferred-2"));
  assert.equal(new Set(plan.mons.map((mon) => mon.id)).size, 6);
});

test("Johto finale contains Red's actual six Pokemon", () => {
  const silver = data.chapters.find((chapter) => chapter.name === "白银山");
  assert.ok(silver, "missing translated Mt. Silver chapter");
  assert.deepEqual(silver.boss.team.map(([id]) => id), [25, 196, 143, 3, 6, 9]);
  assert.equal(silver.boss.name, "赤红");
  assert.equal(silver.boss.badge, "Légende");
});

test("route and encounter data can locate Charmander on Route 3", () => {
  const route3 = data.chapters.flatMap((chapter) => chapter.routes.map((route) => ({ chapter, route })))
    .find(({ route }) => route.name === "3号道路");
  assert.ok(route3, "missing Route 3");
  assert.ok(route3.route.areas.includes("kanto-route-3-area"));
});

test("Unova Victory Road includes the new midpoint Pokemon Center split", () => {
  const victoryRoad = data.chapters[76];
  const routes = victoryRoad.routes.filter((route) => route.sourceName === "Route Victoire");
  assert.equal(routes.length, 2);
  assert.deepEqual(routes.map((route) => [route.wild, route.trainers]), [[4, 3], [3, 3]]);
  assert.deepEqual(routes.map((route) => route.stepIndex), [2, 4]);
  assert.ok(routes[1].areas.includes("bw:unova-victory-road-outside"));
});

test("routes with explicit habitat keys use their special encounter tables", () => {
  const summit = data.chapters.flatMap((chapter) => chapter.routes).find((route) => route.sourceName === "Sommet");
  assert.equal(summit.habitat, "k2:Sommet");
  const { habitatForRoute, habitatWeights } = sourceFunctions(["habitatForRoute", "habitatWeights"], { DATA: data });
  const habitat = habitatForRoute(summit);
  assert.equal(habitatWeights(habitat, "night", null)[200], 12);
});

test("special legendary zones include locations and unlock conditions", () => {
  const lugia = data.specialZones.find((item) => item.id === 249);
  const hoOh = data.specialZones.find((item) => item.id === 250);
  assert.equal(lugia.zone, "漩涡列岛");
  assert.deepEqual(lugia.condition.ids, [144, 145, 146]);
  assert.equal(hoOh.zone, "铃铛塔");
  assert.equal(hoOh.badge, "Brume");
  assert.deepEqual(hoOh.condition.ids, [243, 244, 245]);
  const { specialConditionStatus, specialTargetStatus } = sourceFunctions(
    ["species", "isCaught", "ownsSpecialPrerequisite", "specialConditionStatus", "regionInCollectionScope",
      "insideNormalSpecial", "specialEntryIssue", "specialTargetStatus"],
    { DATA: data, settings: { regionScope: "all", customRegions: [] }, language: () => "zh", t: (key) => key,
      specialTimingStatus: () => "", runtime: { specialEntryBlocks: new Map() } },
  );
  const locked = specialConditionStatus({ mons: [{ id: 144 }, { id: 145 }], dex: { 146: { caught: 1 } } }, lugia.condition, lugia);
  assert.equal(locked.met, false);
  assert.ok(locked.reason.includes("火焰鸟"));
  const save = {
    adv: { unlocked: data.chapters.length - 1, badges: ["Brume"] },
    mons: [144, 145, 146, 243, 244, 245].map((id) => ({ id })),
  };
  assert.equal(specialTargetStatus(save, 249).open, true);
  assert.equal(specialTargetStatus(save, 250).open, true);
});

test("alternate forms use the game's visible Pokedex numbers", () => {
  assert.equal(Object.keys(data.species).length, 910);
  assert.equal(data.species[201].d, "201-A");
  assert.equal(data.species[20107].d, "201-H");
  assert.equal(data.species[20107].n, "未知图腾 H");
  assert.equal(data.species[49301].d, "493-A");
  assert.deepEqual(data.species[49301].t, ["fire"]);
  assert.equal(data.species[49316].d, "493-P");
  // 新包 784c82c0ab 多带的妖精阿尔宙斯形态
  assert.equal(data.species[49317].d, "493-Q");
  assert.equal(data.species[49317].n, "阿尔宙斯 (妖精)");
  assert.deepEqual(data.species[49317].t, ["fairy"]);
  assert.equal(data.species[48701].d, "487-A");
  assert.equal(data.species[49201].d, "492-A");
  assert.equal(data.species[20100], undefined);
  const ruins = data.chapters.flatMap((item) => item.routes).find((route) => route.sourceName === "Ruines d'Alpha");
  assert.ok(ruins.species.includes(201));
  assert.equal(ruins.species.includes(20100), false);
});

test("collection planning follows the game's daytime boundaries and replans expired targets", () => {
  const daytimePhaseAt = sourceFunction("daytimePhaseAt");
  const localTime = (hour) => new Date(2026, 10, 16, hour, 0, 0).getTime();
  assert.equal(daytimePhaseAt(localTime(7)), "night");
  assert.equal(daytimePhaseAt(localTime(8)), "morning");
  assert.equal(daytimePhaseAt(localTime(10)), "day");
  assert.equal(daytimePhaseAt(localTime(19)), "day");
  assert.equal(daytimePhaseAt(localTime(20)), "night");
  assert.equal(daytimePhaseAt(localTime(23), true), "day");

  const habitatWeights = sourceFunction("habitatWeights");
  const route29 = data.habitats["Route 29|gsc:johto-route-29-area"];
  assert.equal(habitatWeights(route29, "day", null)[155], undefined);
  assert.equal(habitatWeights(route29, "night", null)[155], 4);
  assert.ok(source.includes("当前昼夜或天气条件已变化，重新规划目标"));
});

test("weather is calculated per chapter and applied to encounter tables", () => {
  assert.equal(data.weather.slotMs, 3_600_000);
  assert.equal(data.weather.chance, 0.54);
  assert.equal(data.chapters[5].region, "kanto");
  assert.equal(data.chapters[14].region, "johto");
  assert.ok(source.includes("const chapterKey = `ch${item.index}`"));
  assert.ok(source.includes("currentWeatherForRoute(save, item, route, timestamp, phase)"));
  assert.ok(source.includes("habitat?.[weather]"));
  assert.ok(source.includes("nextConditionalPlan(save)"));

  const habitatWeights = sourceFunction("habitatWeights");
  const route29 = data.habitats["Route 29|gsc:johto-route-29-area"];
  assert.equal(habitatWeights(route29, "day", "rain")[60], 6);
  assert.equal(habitatWeights(route29, "day", null)[60], undefined);
  assert.equal(habitatWeights(route29, "night", null)[16], undefined);

  const weatherFunctions = sourceFunctions([
    "weatherHash",
    "routeClimate",
    "chapterClimate",
    "generatedWeatherForRoute",
    "currentWeatherForRoute",
  ], { DATA: data });
  const save = { adv: { unlocked: 50 }, roam: { at: {} } };
  const wing = data.chapters[14];
  const steel = data.chapters[19];
  const wingRoute29 = wing.routes.find((route) => route.name === "29号道路");
  const steelRoute39 = steel.routes.find((route) => route.name === "39号道路");
  const weatherAt = (item, route, value, phase = "day") => weatherFunctions.currentWeatherForRoute(
    save,
    item,
    route,
    Date.parse(value),
    phase,
  );
  assert.equal(weatherAt(wing, wingRoute29, "2026-11-16T19:30:00+08:00"), null);
  assert.equal(weatherAt(steel, steelRoute39, "2026-11-16T19:30:00+08:00"), "rain");
  assert.equal(weatherAt(wing, wingRoute29, "2026-11-16T21:00:00+08:00", "night"), "rain");
  assert.equal(weatherAt(wing, wingRoute29, "2026-11-16T23:00:00+08:00", "night"), "storm");
});

test("weather-limited forms stay eligible and outrank ordinary automatic targets", () => {
  const settings = { regionScope: "all", customRegions: [], manualTargets: [] };
  const { chapter, currentRegion, habitatForRoute, availableChapters, potentialWildTarget,
    weatherFlexibility, planPriority, comparePriority } = sourceFunctions([
    "chapter", "currentRegion", "habitatForRoute", "unlockedRegions", "collectionScopeRegions",
    "availableChapters", "chapterSwitchBlocked", "chaptersInCollectionScope", "routeCanContainSpecies", "potentialWildTarget",
    "pokemonHomeRegion", "collectionRegionRank", "collectionTeamLevelForRegion", "collectionLevelFactor",
    "collectionPlanEfficiency", "weatherFlexibility", "planPriority", "comparePriority",
  ], { DATA: data, REGION_ORDER: ["kanto", "johto", "hoenn", "sinnoh", "unova"], settings });
  const save = { adv: { chapter: 15, unlocked: 20 } };
  assert.equal(potentialWildTarget(save, 20127), true);
  const stormOnly = { speciesId: 20124, chapter: 15, zone: "阿露福遗迹", sourceZone: "Ruines d'Alpha", weatherLimited: true, weight: 2, score: 2 };
  const rainOrStorm = { speciesId: 20120, chapter: 15, zone: "阿露福遗迹", sourceZone: "Ruines d'Alpha", weatherLimited: true, weight: 3, score: 3 };
  assert.equal(weatherFlexibility(save, stormOnly), 1);
  assert.equal(weatherFlexibility(save, rainOrStorm), 2);
  assert.ok(comparePriority(planPriority(save, stormOnly), planPriority(save, rainOrStorm)) < 0);
  settings.manualTargets = [20120];
  assert.ok(comparePriority(planPriority(save, rainOrStorm), planPriority(save, stormOnly)) < 0);
  assert.equal(chapter(15).name, "昆虫徽章");
  assert.equal(currentRegion(save), "johto");
  assert.ok(availableChapters(save).length > 0);
});

test("collection queue keeps region order and penalizes maps above the local team's level", () => {
  const settings = { regionScope: "all", customRegions: [], manualTargets: [] };
  const helpers = sourceFunctions([
    "species",
    "chapter",
    "currentRegion",
    "pokemonHomeRegion",
    "unlockedRegions",
    "collectionScopeRegions",
    "collectionRegionRank",
    "collectionTeamLevelForRegion",
    "collectionLevelFactor",
    "collectionPlanEfficiency",
    "compareCollectionPlans",
    "weatherFlexibility",
    "planPriority",
    "comparePriority",
  ], { DATA: data, REGION_ORDER: ["kanto", "johto", "hoenn", "sinnoh", "unova"], settings });
  const hoennStart = data.chapters.find((item) => item.region === "hoenn");
  const save = {
    adv: { chapter: hoennStart.index, unlocked: hoennStart.index },
    mons: [
      ...Array.from({ length: 6 }, (_, index) => ({ uid: `kanto-${index}`, reg: "kanto", level: 50 })),
      ...Array.from({ length: 4 }, (_, index) => ({ uid: `hoenn-${index}`, reg: "hoenn", level: 5 + index })),
    ],
  };
  const kantoPlan = { speciesId: 10, chapter: 0, score: 1, prefixCost: 2 };
  const hoennPlan = { speciesId: 279, chapter: hoennStart.index, score: 100, prefixCost: 1 };
  assert.ok(helpers.comparePriority(
    helpers.planPriority(save, kantoPlan),
    helpers.planPriority(save, hoennPlan),
  ) < 0, "an efficient later-region target must not jump ahead of an earlier region");

  const easyKantoPlan = { speciesId: 10, chapter: 0, score: 2, prefixCost: 2 };
  const hardKantoChapter = data.chapters
    .filter((item) => item.region === "kanto")
    .sort((a, b) => b.ace - a.ace)[0];
  const hardKantoPlan = { speciesId: 11, chapter: hardKantoChapter.index, score: 2, prefixCost: 2 };
  assert.equal(helpers.collectionLevelFactor(save, easyKantoPlan), 1);
  assert.ok(helpers.collectionLevelFactor(save, hardKantoPlan) < 1);
  assert.ok(helpers.compareCollectionPlans(save, easyKantoPlan, hardKantoPlan) < 0);
  assert.ok(helpers.collectionPlanEfficiency(save, easyKantoPlan)
    > helpers.collectionPlanEfficiency(save, hardKantoPlan));
});

test("collection queue UI shows at most five automatic targets and waiting farms the strongest unlocked chapter", () => {
  assert.ok(source.includes('id="pca-collection-queue"'));
  assert.ok(source.includes(".filter((plan) => !settings.manualTargets.includes(plan.speciesId))"));
  assert.ok(source.includes("const COLLECTION_QUEUE_LIMIT = 5;"));
  assert.ok(source.includes(".slice(0, COLLECTION_QUEUE_LIMIT)"));
  // 计时包了一层（timedTick），周期没变。
  assert.ok(source.includes("runtime.timer = setInterval(timedTick, 900)"));
  assert.ok(source.includes("Number(item?.until) > now ? 1 : 0"));
  assert.ok(source.includes("JSON.stringify(save.stats?.byReg || {})"));
  assert.ok(source.includes('collectTick(current, { trackRoamers: false, collectMissing: true })'));
  assert.ok(source.includes('collectTick(current, { trackRoamers: true, collectMissing: false })'));
  assert.ok(source.includes('collectTick(current, { trackRoamers: true, collectMissing: true })'));
  const settings = { regionScope: "all", customRegions: [], manualTargets: [] };
  const { chapter, currentRegion, availableChapters, moneyFarmPlan } = sourceFunctions(
    ["chapter", "currentRegion", "unlockedRegions", "collectionScopeRegions", "availableChapters",
      "chapterSwitchBlocked", "moneyFarmPlan"],
    { DATA: data, settings },
  );
  const save = { adv: { chapter: 15, unlocked: 20 } };
  const expected = data.chapters.filter((item) => item.index <= 20 && item.routes.some((route) => route.wild > 0))
    .sort((a, b) => (b.ace || 0) - (a.ace || 0) || b.index - a.index)[0];
  const farm = moneyFarmPlan(save);
  assert.equal(farm.chapter, expected.index);
  assert.equal(farm.moneyFarm, true);
  assert.equal(chapter(farm.chapter).name, expected.name);
  assert.equal(currentRegion(save), "johto");
  assert.ok(availableChapters(save).some((item) => item.index === farm.chapter));
});

test("collection route boundary follows saved nodes and stops after Route 34", () => {
  const savedTimelinePlanStatus = sourceFunction("savedTimelinePlanStatus");
  const plan = { zone: "34号道路", sourceZone: "Route 34" };
  const nodes = [
    { name: "Bois aux Chênes", type: "wild" },
    { name: "Route 34", type: "trainer" },
    { name: "Route 34", type: "wild" },
    { name: "Route 34", type: "wild" },
    { name: "Route 34", type: "wild" },
    { name: "Route 35", type: "wild" },
    { name: "Route 35", type: "trainer" },
  ];

  const onLastTargetNode = savedTimelinePlanStatus({ adv: { nodes, node: 4 } }, plan);
  assert.equal(onLastTargetNode.lastWild, 4);
  assert.equal(onLastTargetNode.current, 4);
  assert.equal(onLastTargetNode.wild.length, 3);

  const afterTargetRoute = savedTimelinePlanStatus({ adv: { nodes, node: 5 } }, plan);
  assert.ok(afterTargetRoute.current > afterTargetRoute.lastWild);
  assert.equal(afterTargetRoute.relevant.some(({ node }) => node.name === "Route 35"), false);
  assert.ok(source.includes('runtime.timelineObserver = new MutationObserver'));
  assert.ok(source.includes('timelinePlanStatus(save, runtime.targetPlan)'));
});

test("static collection retries generation and stops only after its matching event node", () => {
  const savedStaticPlanStatus = sourceFunction("savedStaticPlanStatus");
  const plan = { speciesId: 47905 };
  const absent = savedStaticPlanStatus({ adv: { nodes: [{ type: "wild", id: 47905 }], node: 0 } }, plan);
  assert.equal(absent.target, -1);
  const generated = savedStaticPlanStatus({
    adv: { nodes: [{ type: "wild" }, { type: "static", id: 47905 }, { type: "trainer" }], node: 1 },
  }, plan);
  assert.equal(generated.target, 1);
  assert.equal(generated.current, 1);
  const passed = savedStaticPlanStatus({
    adv: { nodes: [{ type: "wild" }, { type: "static", id: 47905 }, { type: "trainer" }], node: 2 },
  }, plan);
  assert.ok(passed.current > passed.target);
  assert.ok(source.includes('if (runtime.targetPlan.static)'));
  assert.ok(source.includes('await exclusive("静态事件捕获未成功"'));
});

test("userscript never writes the game save key", () => {
  assert.equal(source.includes("localStorage.setItem(SAVE_KEY"), false);
  assert.equal(source.includes("localStorage.removeItem(SAVE_KEY"), false);
});

test("control panel separates features into dedicated tabs", () => {
  for (const tab of ["push", "collect", "training", "berries", "pension", "underground", "mega", "casino", "raid", "diagnostics"]) {
    assert.ok(source.includes(`data-tabpanel="${tab}"`), `missing ${tab} tab panel`);
  }
  assert.ok(source.includes('role="tablist"'));
  assert.ok(source.includes('data-select-setting="regionScope"'));
  assert.ok(source.includes('data-setting="autoPushForCollection"'));
  assert.ok(source.includes('autoPushForCollection: true'));
});

test("daily raids run before automatic tasks and keep their dedicated team", () => {
  // 开关从推图页搬到了活动页的今日清单：清单每行自己渲染勾选框。
  assert.ok(source.includes('add("raid", t("dailyRaid"), "prioritizeDailyRaid"'),
    "the raid switch belongs on the daily checklist");
  assert.ok(source.includes('data-setting="${row.setting}"'), "checklist rows render their own switch");
  assert.ok(source.includes('prioritizeDailyRaid: true'));
  assert.ok(source.includes('await prioritizeDailyRaid(save)'));
  assert.ok(source.includes('root.querySelectorAll("[data-raid-go]")'));
  assert.ok(source.includes('save.eventTeams?.[`raid:${region}`]'));
  const raidFlow = sourceFunctionText("prioritizeDailyRaid");
  assert.equal(raidFlow.includes("configurePreset"), false, "daily raids must not overwrite Team 5");
  // 配队 / 选盟友 / 开打挪进 launchDailyRaid，外面用 try/catch 兜住：
  // 任何一步没走通都只是「5 分钟后再试」，不再把整条任务按成安全暂停（2026-12-08 19:05）。
  assert.ok(raidFlow.includes("await launchDailyRaid(root, region)"), "开打流程必须包在 try 里");
  const launch = sourceFunctionText("launchDailyRaid");
  assert.ok(launch.indexOf("await optimizeDailyRaidTeam(root, region)")
    < launch.indexOf("await selectFirstDailyRaidAllies(root, region)"));
  assert.ok(launch.indexOf("await selectFirstDailyRaidAllies(root, region)")
    < launch.indexOf("await pacedClick(go"));
  assert.ok(sourceFunctionText("optimizeDailyRaidTeam").includes("#evt-pick.open #evt-opt"));
  const allyPicker = sourceFunctionText("selectFirstDailyRaidAllies");
  assert.ok(allyPicker.includes("#modal-root.open .raid-dlg [data-pick]"));
  // 已经选好的槽位不能再点开：「更换」对话框里只剩没被另一槽选走的人，名单一短就是空的。
  // 但「选好」以界面为准（非 free）：存档里的旧 key 游戏不一定认（换了 boss / 机器人重建）。
  assert.ok(allyPicker.includes('if (!slotButton.classList.contains("free")) continue;'),
    "filled ally slots must be skipped instead of reopened");
  assert.ok(allyPicker.includes("await drainAllyDialogs();"), "a dialog the game opened itself has to be handled first");
  assert.ok(allyPicker.includes("await closeAllyPicker();"), "an empty picker has to be closed before giving up");
  assert.ok(allyPicker.includes("attempt < 2"), "the empty list is retried once — the roster may still be loading");
  assert.ok(allyPicker.includes("return false"), "and it reports failure instead of throwing");
  // 点「开始」之后游戏弹的盟友框 / 配队面板要处理掉，不能再当「配置已失效」直接抛。
  assert.ok(launch.includes("raidStartOutcome()"), "the start outcome must recognise every dialog the game may open");
  assert.ok(launch.includes("await pickFromAllyDialog();"), "an ally dialog opened by the game gets a pick instead of an exception");
  assert.equal(launch.includes("配置已失效"), false, "a dialog after clicking start must not be treated as a fatal error");
  assert.ok(sourceFunctionText("raidStartOutcome").includes("#modal-root.open .raid-dlg")
    && sourceFunctionText("raidStartOutcome").includes("evt-pick.open"), "ally dialog and team panel are both recognised");
  assert.ok(sourceFunctionText("pickFromAllyDialog").includes("closeAllyPicker"),
    "an ally dialog with nothing to pick must still be closed");
  assert.ok(raidFlow.includes('root.querySelector(".rc-card, .rc-det[data-rc], [data-p]")'));
  assert.equal(raidFlow.includes('root.querySelector(".rc-card, [data-p], .pg-empty")'), false);
  assert.ok(raidFlow.includes("dailyRaidEntryState(root)"));
  assert.ok(raidFlow.includes("deferDailyRaidCheck"));
  // 抽奖页/日数据没到的占位只是「还没好」（推迟），不能记成「今天没团体战」（整天不打）。
  assert.ok(raidFlow.includes('entry.type === "waiting"'));
  assert.ok(raidFlow.includes('entry.type === "locked" || entry.type === "empty"'));

  const { dailyRaidEntryState } = sourceFunctions(["dailyRaidEntryState"]);
  const rootWith = (entries) => ({ querySelector: (selector) => entries[selector] || null });
  const completedCard = { className: "rc-card done" };
  const cardKey = ".rc-card, .rc-det[data-rc]";
  assert.equal(dailyRaidEntryState(rootWith({ [cardKey]: completedCard })).type, "list");
  assert.equal(dailyRaidEntryState(rootWith({ [cardKey]: completedCard })).element, completedCard);
  // bd2af65dff 起卡片改成 `.rc-det[data-rc="地区"]`（每张卡里一个 data-raid-go 按钮）
  const regionCard = { className: "mp-det rc-det" };
  assert.equal(dailyRaidEntryState(rootWith({ [cardKey]: regionCard })).type, "list");
  assert.equal(dailyRaidEntryState(rootWith({ '[data-raid-page="chroma"]': {} })).type, "page");
  assert.equal(dailyRaidEntryState(rootWith({})), null);
  // `.pg-empty`：在 #chroma-root 里是加载/暂不可用的占位（waiting），挂在首页整页上才是没解锁。
  const chromaEmpty = { closest: (selector) => (selector === "#chroma-root" ? {} : null) };
  assert.equal(dailyRaidEntryState(rootWith({ ".pg-empty": chromaEmpty })).type, "waiting");
  const lockedEmpty = { closest: () => null };
  assert.equal(dailyRaidEntryState(rootWith({ ".pg-empty": lockedEmpty })).type, "locked");

  const { raidDateKey, raidSetupStatus } = sourceFunctions(["raidDateKey", "raidSetupStatus"]);
  assert.equal(raidDateKey(Date.parse("2026-11-17T23:30:00Z")), "2026-11-18");
  const save = {
    mons: [{ uid: "mine-1" }, { uid: "mine-2" }],
    eventTeams: { "raid:kanto": ["mine-1", "missing", "mine-2"] },
    raids: { pick: { kanto: ["ally-1", "ally-2"] } },
  };
  assert.deepEqual(
    JSON.parse(JSON.stringify(raidSetupStatus(save, "kanto"))),
    { team: ["mine-1", "mine-2"], allies: ["ally-1", "ally-2"], ready: true },
  );
  assert.equal(raidSetupStatus({ ...save, raids: { pick: { kanto: ["ally-1"] } } }, "kanto").ready, false);
});

test("collection scope and story-locked targets are resolved independently", () => {
  const settings = { regionScope: "current", customRegions: [] };
  const helpers = sourceFunctions([
    "chapter",
    "currentRegion",
    "habitatForRoute",
    "unlockedRegions",
    "collectionScopeRegions",
    "routeCanContainSpecies",
    "chaptersInCollectionScope",
    "storyLockedChapterForSpecies",
  ], { DATA: data, settings });
  const hoennStart = data.chapters.find((item) => item.region === "hoenn");
  const save = { adv: { chapter: hoennStart.index, unlocked: hoennStart.index } };
  assert.deepEqual(Array.from(helpers.collectionScopeRegions(save)), ["hoenn"]);

  settings.regionScope = "all";
  assert.ok(Array.from(helpers.collectionScopeRegions(save)).includes("johto"));
  assert.ok(helpers.chaptersInCollectionScope(save).some((item) => (
    item.region === "johto" && item.routes.some((route) => helpers.routeCanContainSpecies(route, 200))
  )), "all unlocked regions should include Johto #200 Misdreavus");
  settings.regionScope = "custom";
  settings.customRegions = ["johto"];
  assert.deepEqual(Array.from(helpers.collectionScopeRegions(save)), ["johto"]);
  settings.customRegions = ["hoenn", "kanto", "johto"];
  assert.deepEqual(Array.from(helpers.collectionScopeRegions(save)), ["kanto", "johto", "hoenn"]);
  settings.customRegions = [];
  assert.deepEqual(Array.from(helpers.collectionScopeRegions(save)), []);

  settings.regionScope = "current";
  const laterHoenn = data.chapters.find((item) => item.region === "hoenn" && item.index > hoennStart.index
    && item.routes.some((route) => {
      const habitat = helpers.habitatForRoute(route);
      return habitat && Object.values(habitat).some((table) => Object.keys(table || {}).length);
    }));
  const lockedId = Number(Object.keys(helpers.habitatForRoute(laterHoenn.routes.find((route) => helpers.habitatForRoute(route)))?.base || {})[0]);
  assert.equal(helpers.storyLockedChapterForSpecies(save, lockedId)?.region, "hoenn");
});

test("cross-region collection switches chapter before recommending the target-side team", () => {
  const planning = source.slice(source.indexOf('await exclusive("规划缺失图鉴"'));
  assert.ok(planning.indexOf("await switchChapter(next.chapter)") < planning.indexOf("recommendTeam(targetSave,"));
  assert.ok(source.includes('const region = chapter(plan.chapter)?.region || currentRegion(save);'));
  assert.ok(source.includes('${region ? `${t(region)} · ` : ""}'));
});

test("collection story advancement runs before passive condition waiting", () => {
  const collectionStart = source.indexOf("async function collectTick");
  const collectionEnd = source.indexOf("async function manageBerries", collectionStart);
  const collectTick = source.slice(collectionStart, collectionEnd);
  assert.ok(collectTick.indexOf("const unlock = collectionStoryUnlockPlan(save)") < collectTick.indexOf("const waiting = nextConditionalPlan(save)"));
  assert.ok(collectTick.includes("collectionUnlockTick(save, unlock)"));
  assert.ok(source.includes("下一次章节解锁后立即重新扫描"));
});

test("collection UI separates ordinary targets from roaming legendaries", () => {
  assert.ok(source.includes('ordinaryTargets: "普通野外目标"'));
  assert.ok(source.includes('ordinaryTargets: "Ordinary wild targets"'));
  assert.ok(source.includes('${t("ordinaryTargets")}'));
  assert.ok(source.includes('${t("roamers")}'));
  assert.ok(source.includes('id="pca-roaming-priority"'));
  assert.ok(source.includes('data-act="roam-up"'));
  assert.ok(source.includes('data-act="roam-down"'));
  assert.equal(source.includes('data-select-setting="roamingOrder"'), false);
});

test("ordinary collection, roaming tracking, and combined collection are independently selectable", () => {
  assert.ok(source.includes('data-act="collect">${t("dexCollection")}'));
  assert.ok(source.includes('data-act="roaming">${t("roamOnly")}'));
  assert.ok(source.includes('data-act="combined">${t("combined")}'));
  assert.ok(source.includes('collectTick(current, { trackRoamers: false, collectMissing: true })'));
  assert.ok(source.includes('collectTick(current, { trackRoamers: true, collectMissing: false })'));
  assert.ok(source.includes('collectTick(current, { trackRoamers: true, collectMissing: true })'));
});

test("assistant UI supports automatic, Chinese, and English language selection", () => {
  assert.ok(source.includes('language: "auto"'));
  assert.ok(source.includes('localStorage.getItem("pokecatch.lang")'));
  assert.ok(source.includes('data-select-setting="language"'));
  assert.ok(source.includes('value="zh"'));
  assert.ok(source.includes('value="en"'));
  assert.ok(source.includes('assistant: "PokéCatch 助手"'));
  assert.ok(source.includes('assistant: "PokéCatch Assistant"'));
  assert.ok(source.includes('settings.language = event.target.value'));
  assert.ok(source.includes("renderPanel();"));

  let gameLanguage = "zh-Hans";
  const settings = { language: "auto" };
  const languageFunctions = sourceFunctions(["language", "t"], {
    TEXT: uiText,
    settings,
    localStorage: { getItem: () => gameLanguage },
    document: { documentElement: { lang: "en" } },
  });
  assert.equal(languageFunctions.language(), "zh");
  assert.equal(languageFunctions.t("assistant"), "PokéCatch 助手");
  gameLanguage = "en";
  assert.equal(languageFunctions.language(), "en");
  assert.equal(languageFunctions.t("assistant"), "PokéCatch Assistant");
  settings.language = "zh";
  assert.equal(languageFunctions.t("startPush"), "开始推图");
  settings.language = "en";
  assert.equal(languageFunctions.t("startPush"), "Start story");
});

test("项目链接指向私人仓库，不再署名上游", () => {
  assert.ok(source.includes('const PROJECT_URL = "https://github.com/yu-echo/pokecatch-assistant"'));
  assert.ok(source.includes('const ISSUES_URL = `${PROJECT_URL}/issues/new`'));
  assert.ok(source.includes('class="pca-project-icon"'));
  assert.ok(source.includes('title="yu-echo/pokecatch-assistant"'));
  // 上游署名与那套「项目与反馈」卡片已经随诊断页瘦身一起删掉
  assert.equal(source.includes("stdAri · GitHub"), false);
  assert.equal(source.includes('t("projectLinks")'), false);
  assert.equal(source.includes('t("reportIssue")'), false);
  assert.ok(source.includes('target="_blank" rel="noopener noreferrer"'));
});

test("collection task buttons share one consistent layout and style", () => {
  assert.ok(source.includes('class="pca-task-grid"'));
  assert.equal((source.match(/class="pca-btn primary pca-task-btn"/g) || []).length, 3);
  assert.ok(source.includes('class="pca-row pca-controls"'));
});

test("captured roamers absent from roam.at never enter the live candidate list", () => {
  const activeRoamersFromState = sourceFunction("activeRoamersFromState");
  const candidates = activeRoamersFromState({
    244: { ch: 12, until: 2_000 },
  }, [243, 244, 245], 1_000);
  assert.deepEqual(candidates, [{ id: 244, chapter: 12, until: 2_000 }]);
  assert.equal(source.match(/function activeRoamers\(save\)[\s\S]*?\n  }/)?.[0].includes("isCaught"), false);
});

test("the first failed roaming capture resets immediately while the live entry remains", () => {
  const roamingTargetTransition = sourceFunction("roamingTargetTransition");
  assert.deepEqual(
    roamingTargetTransition({ id: 243 }, 1, 0, () => false),
    { type: "failed", attempts: 1 },
  );
  assert.ok(source.includes('await exclusive("神兽捕获失败后重置", () => resetChapter(runtime.targetPlan))'));
  assert.ok(source.includes('phase: "transit"'));
  assert.ok(source.includes('await exclusive("继续章节重置", continueChapterReset)'));
  assert.ok(source.includes("中转已完成，立即返回"));
  assert.ok(source.includes("runtime.chapterReset = null;"));
  assert.ok(source.includes("章节重置完成"));
});

test("a disappeared roaming target confirms its result once before replanning", () => {
  const roamingTargetTransition = sourceFunction("roamingTargetTransition");
  let confirmations = 0;
  const transition = roamingTargetTransition(null, 1, 0, () => {
    confirmations += 1;
    return true;
  });
  assert.deepEqual(transition, { type: "disappeared", caught: true });
  assert.equal(confirmations, 1);
  assert.ok(source.includes("结束当前神兽目标并重新规划"));
  assert.ok(source.includes("已离开实时列表，取消未完成的章节重置"));
  assert.ok(source.includes("runtime.targetPlan = null;"));
});

test("simultaneous live roamers follow the user's priority order", () => {
  const activeRoamersFromState = sourceFunction("activeRoamersFromState");
  const candidates = activeRoamersFromState({
    243: { ch: 8, until: 2_000 },
    244: { ch: 9, until: 2_000 },
    245: { ch: 10, until: 2_000 },
  }, [245, 243, 244], 1_000);
  assert.deepEqual(candidates.map((item) => item.id), [245, 243, 244]);
});

test("a caught status that conflicts with a live entry pauses safely", () => {
  const roamingTargetTransition = sourceFunction("roamingTargetTransition");
  assert.deepEqual(
    roamingTargetTransition({ id: 243 }, 0, 0, () => true),
    { type: "conflict" },
  );
  assert.ok(source.includes('diagnostic("神兽状态冲突"'));
  assert.ok(source.includes("仍在实时列表，但 roam.caught 或图鉴已显示捕获"));
});

test("collection team recommendations give current level a higher weight", () => {
  assert.ok(source.includes("const DEFAULT_LEVEL_WEIGHT = 0.22;"));
  assert.ok(source.includes("const COLLECTION_LEVEL_WEIGHT = 1.2;"));
  assert.ok(source.includes("Math.min(100, mon.level) * levelWeight"));
  assert.ok(source.includes("recommendRoamingTeam(readSave(), roamer.id)"));
  assert.ok(source.includes("levelWeight: COLLECTION_LEVEL_WEIGHT,"));
  assert.ok(source.includes("targetLevel: chapter(next.chapter)?.ace"));
  assert.ok(source.includes("const levelWeight = storyTarget ? DEFAULT_LEVEL_WEIGHT : COLLECTION_LEVEL_WEIGHT"));
});

test("deterministic battle model rejects an obviously dominated Seedot", () => {
  const helperNames = [
    "species", "baseStatTotal", "undergroundRank", "combinedStatMultiplier", "combinedStatValue", "combinedStatNote",
    "normalizeCandidatePool", "pokemonHomeRegion", "isMonAvailableInCurrentRegion", "availableTeamCandidates",
    "teamIdentity", "teamMembersConflict", "preferredTeamCandidates", "teamCandidatesForRecommendation", "typeEffect", "learnedMoves",
    "battleStats", "effectiveAccuracy", "deterministicDamage", "bestDamageMove", "evolutionAvailable",
    "projectedSpeciesId", "enemyProfiles", "duelEstimate", "battleProfile", "removeClearlyDominatedCandidates",
    "roamingLevelPriorityScore", "scoreCandidate", "recommendTeam",
  ];
  const helpers = sourceFunctions(helperNames, {
    DATA: data,
    DEFAULT_LEVEL_WEIGHT: 0.22,
    REGION_ORDER: ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"],
    settings: { candidatePool: { enabled: false, minPower: 0, uids: [] } },
    language: () => "zh",
    SPECIAL_TEAM_APART: new Map([[643, [64602]], [644, [64601]]]),
  });
  const seedot = { uid: "seedot", id: 273, level: 20, shiny: false, rank: 0 };
  const bulbasaur = { uid: "bulbasaur", id: 1, level: 20, shiny: false, rank: 0 };
  const fillers = [4, 7, 25, 66, 74].map((id) => ({ uid: `filler-${id}`, id, level: 20, shiny: false, rank: 0 }));
  const save = { items: {}, mons: [seedot, bulbasaur, ...fillers] };
  const enemies = helpers.enemyProfiles([{ id: 95, level: 15 }], 15);
  const kept = helpers.removeClearlyDominatedCandidates(save, save.mons, enemies, 36);

  assert.equal(helpers.combinedStatValue(seedot), 220);
  assert.equal(helpers.projectedSpeciesId(save, seedot, 36), 274, "without a Leaf Stone, Seedot only projects to Nuzleaf");
  assert.equal(helpers.projectedSpeciesId(save, bulbasaur, 36), 3);
  assert.equal(kept.some((mon) => mon.uid === "seedot"), false);
  assert.equal(kept.some((mon) => mon.uid === "bulbasaur"), true);
  assert.equal(helpers.effectiveAccuracy(50), 2 / 3, "a miss is followed by a guaranteed hit");
  assert.deepEqual(helpers.duelEstimate(bulbasaur, enemies[0]), helpers.duelEstimate(bulbasaur, enemies[0]));

  const plan = helpers.recommendTeam({ ...save, team: [], teamSets: { list: [[], [], [], [], []] } }, [{ id: 95, level: 15 }], { targetLevel: 36 });
  assert.equal(plan.mons.some((mon) => mon.uid === "seedot"), false);
  assert.equal(plan.mons.some((mon) => mon.uid === "bulbasaur"), true);
});

test("automatic Buddy training follows badge caps, scope, and combined stats", () => {
  const helpers = sourceFunctions([
    "species", "baseStatTotal", "undergroundRank", "combinedStatMultiplier", "combinedStatValue",
    "pokemonHomeRegion", "isMonAvailableInCurrentRegion", "availableTeamCandidates", "buddyLevelCap",
    "buddyTrainingCandidates", "bestBuddyCandidate",
    // 上游把地区写死成 kanto，修好后要复刻游戏的 nextGymOf，所以这几个也得进来。
    "chapter", "currentRegion", "regionEveryChapterCap", "nextCapChapter", "regionLevelCap",
  ], { DATA: data, REGION_ORDER: ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"], settings: { buddyScope: "all" } });
  const charizard = { uid: "charizard", id: 6, level: 19, shiny: false, rank: 0, reg: "kanto" };
  const blastoise = { uid: "blastoise", id: 9, level: 18, shiny: false, rank: 0, reg: "kanto" };
  const venusaur = { uid: "venusaur", id: 3, level: 10, shiny: false, rank: 0, reg: "kanto" };
  const mewtwo = { uid: "mewtwo", id: 150, level: 20, shiny: false, rank: 0, reg: "kanto" };
  const save = {
    adv: { unlocked: 0, badges: [] },
    buddy: { uid: "venusaur", ko: 2 },
    mons: [venusaur, blastoise, charizard, mewtwo],
    team: ["venusaur", "blastoise"],
  };

  assert.equal(helpers.buddyLevelCap(save, charizard), 20);
  assert.equal(helpers.bestBuddyCandidate(save).mon.uid, "charizard");
  assert.equal(helpers.buddyTrainingCandidates(save).some(({ mon }) => mon.uid === "mewtwo"), false);
  assert.deepEqual(Array.from(helpers.buddyTrainingCandidates(save, "team"), ({ mon }) => mon.uid), ["blastoise", "venusaur"]);
  assert.deepEqual(Array.from(helpers.buddyTrainingCandidates(save, "box"), ({ mon }) => mon.uid), ["charizard"]);

  charizard.level = 20;
  assert.equal(helpers.bestBuddyCandidate(save).mon.uid, "blastoise");
  save.adv.unlocked = 1;
  assert.equal(helpers.buddyLevelCap(save, charizard), 24);
  assert.equal(helpers.bestBuddyCandidate(save).mon.uid, "mewtwo");

  assert.ok(source.includes('data-setting="autoBuddy"'));
  assert.ok(source.includes('data-select-setting="buddyScope"'));
  assert.ok(source.includes('buddyScope: "all"'));
  assert.ok(source.includes('["all", "team", "box"].includes(loaded.buddyScope)'));
  assert.ok(source.indexOf('data-tabpanel="training"') < source.indexOf('data-setting="autoBuddy"'));
  const pushPanel = source.slice(source.indexOf('data-tabpanel="push"'), source.indexOf('data-tabpanel="collect"'));
  assert.ok(pushPanel.includes('data-setting="guideTeam"') && pushPanel.includes('data-act="reteam"') && pushPanel.includes('data-act="dup-on"'), "team cards live on the push tab now");
  assert.ok(source.includes('detail.querySelector(".dc-buddy")'));
  assert.ok(source.includes("save?.adv?.battle || save?.adv?.event"));
  assert.ok(source.includes("String(readSave().buddy?.uid) === String(mon.uid)"));
});

test("everyCap regions cap on plain story chapters too (kalos, live 2026-12-08)", () => {
  // 真机：卡洛斯 · 第2章 密阿雷市（第17/26步）面板写着 Lv.21–22，
  // 脚本报「没到本地区上限 Lv.32」—— 因为它只认 gym 章，跳过了密阿雷市和巴尔法姆香殿。
  const helpers = sourceFunctions(
    ["chapter", "currentRegion", "regionEveryChapterCap", "nextCapChapter", "regionLevelCap"],
    { DATA: data },
  );
  assert.ok(Array.isArray(data.regionEveryCaps), "the build must report which regions cap every chapter");
  assert.ok(data.regionEveryCaps.includes("kalos"), "kalos is everyCap in REGIONS");

  const kalos = data.chapters.filter((chapter) => chapter.region === "kalos");
  const firstGym = kalos.find((chapter) => chapter.gym);
  assert.ok(firstGym, "kalos must still have gym chapters");
  const plain = kalos.find((chapter) => chapter.index > firstGym.index && !chapter.gym);
  assert.ok(plain, "kalos has non-gym chapters between gyms");
  const nextGym = kalos.find((chapter) => chapter.index > plain.index && chapter.gym);
  assert.ok(nextGym && nextGym.levelCap > plain.levelCap, "the skipped gym chapter must be a higher cap, otherwise this guard is meaningless");

  const save = { adv: { chapter: plain.index, unlocked: plain.index, badges: [] } };
  assert.equal(helpers.regionLevelCap(save), plain.levelCap, "the chapter in progress is the cap, not the next gym");
  assert.notEqual(helpers.regionLevelCap(save), nextGym.levelCap, "skipping to the next gym is the bug");

  // 非 everyCap 地区保持原判：苏芳/合众这类仍按下一座道馆算。
  const johto = data.chapters.filter((chapter) => chapter.region === "johto");
  const johtoPlain = johto.find((chapter) => !chapter.gym && johto.some((c) => c.index > chapter.index && c.gym));
  if (johtoPlain) {
    const johtoSave = { adv: { chapter: johtoPlain.index, unlocked: johtoPlain.index, badges: [] } };
    assert.equal(helpers.regionLevelCap(johtoSave),
      johto.find((c) => c.index > johtoPlain.index && c.gym).levelCap,
      "regions without everyCap still wait for the next gym");
  }
});

test("training pool adds combined stat filtering without replacing main features", () => {
  assert.equal(data.shinyStatBonus, 0.1);
  assert.equal(data.rankStatMultiplier, 1.15);
  assert.equal(data.rankMax, 5);
  const { baseStatTotal, undergroundRank, combinedStatMultiplier, combinedStatValue, normalizeCandidatePool } = sourceFunctions(
    ["baseStatTotal", "undergroundRank", "combinedStatMultiplier", "combinedStatValue", "normalizeCandidatePool"],
    { DATA: data, species: (id) => data.species[id] },
  );
  assert.equal(baseStatTotal(36), 483);
  assert.equal(undergroundRank({ rank: 9 }), 5);
  assert.equal(combinedStatValue({ id: 36, shiny: true, rank: 0 }), 531.3);
  assert.equal(combinedStatValue({ id: 36, shiny: false, rank: 1 }), 555.45);
  assert.equal(combinedStatMultiplier({ shiny: true, rank: 2 }), 1.1 * 1.15 ** 2);
  assert.deepEqual(
    JSON.parse(JSON.stringify(normalizeCandidatePool({ enabled: true, minBst: 500, uids: [1, "1", "2"] }))),
    { enabled: true, minPower: 500, uids: ["1", "2"] },
  );

  assert.ok(source.includes('trainingTab: "培养"'));
  assert.ok(source.includes('data-tabpanel="training"'));
  assert.ok(source.includes("综合能力值 = 当前形态六项种族值总和"));
  assert.ok(source.includes('data-act="dup-on"'), "main duplicate-retention controls must remain");
  assert.ok(source.includes('data-act="copy"'), "main team-copy control must remain");
  assert.ok(source.includes('data-act="combined"'), "main combined collection mode must remain");
  assert.ok(source.includes('data-setting="autoPushForCollection"'), "main collection story-advance option must remain");
  assert.ok(sourceFunctionText("renderCandidatePool").includes("try"));
  assert.ok(sourceFunctionText("renderCandidatePool").includes('t("trainingNoSave")'));
});

test("roaming legendary teams strongly prioritize level 90 or above with fallback", () => {
  const roamingLevelPriorityScore = sourceFunction("roamingLevelPriorityScore");
  assert.equal(roamingLevelPriorityScore(100, 90), 1_040);
  assert.equal(roamingLevelPriorityScore(90, 90), 1_000);
  assert.equal(roamingLevelPriorityScore(89, 90), -20);
  assert.equal(roamingLevelPriorityScore(70, 90), -400);
  assert.equal(roamingLevelPriorityScore(70), 0);
  assert.ok(source.includes("const ROAMING_PREFERRED_LEVEL = 90;"));
  assert.ok(source.includes("preferredLevel: ROAMING_PREFERRED_LEVEL"));
  assert.ok(source.includes("recommendRoamingTeam(readSave(), roamer.id)"));
  assert.ok(source.includes("recommendRoamingTeam(save, runtime.targetPlan.speciesId)"));
});

test("berry controls provide Chinese and English names followed by their effects", () => {
  for (const label of [
    "蔓莓果（捕获率 ×1.25）",
    "金色蔓莓果（捕获率 ×1.5）",
    "蕉香果（区域稀有种类 ×2）",
    "谜芝果（本地区未捕获种类 ×3）",
    "凰梨果（战斗经验 +25%）",
    "兰萨果（金币 +25%）",
    "星桃果（野生异色 ×2）",
    "雾莲果（徘徊宝可梦停留 30 分钟）",
  ]) assert.ok(source.includes(label), `missing berry label: ${label}`);
  for (const label of ["Razz Berry (catch rate ×1.25)", "Golden Razz Berry (catch rate ×1.5)", "Pinap Berry (battle XP +25%)", "Rowap Berry (roamers stay for 30 min)"]) {
    assert.ok(source.includes(label), `missing English berry label: ${label}`);
  }
  assert.ok(source.includes('"rowap-berry": { family: "roam"'));
  assert.equal(source.includes('label: "经验果"'), false);
  for (const label of ["橙橙果", "桃桃果", "文柚果", "靛莓果", "培育屋产蛋进度 +5 分钟", "百变怪下一颗蛋的异色率 ×2"]) {
    assert.ok(source.includes(label), `missing Day Care berry text: ${label}`);
  }
  assert.ok(source.includes('data-act="pension-berries"'));
  assert.ok(source.includes('data-berry-stock="${key}"'));
  assert.ok(source.includes('node.dataset.berryStock'));
});

test("berry renewal respects families, reserve, strength, region-side buffs and the v0.6.32 top-up rule", () => {
  const berries = {
    "razz-berry": { family: "capture" },
    "golden-razz-berry": { family: "capture" },
    "rowap-berry": { family: "roam" },
  };
  const settings = { berries: {
    "razz-berry": { enabled: true, reserve: 1 },
    "golden-razz-berry": { enabled: true, reserve: 0 },
    "rowap-berry": { enabled: true, reserve: 2 },
  } };
  const { berryUseCandidates } = sourceFunctions(["berryUseCandidates"], { BERRIES: berries, settings, Date });
  const base = { lastTick: 1_000, items: { "razz-berry": 5, "golden-razz-berry": 1, "rowap-berry": 2 }, buffs: {} };
  const keys = (save) => Array.from(berryUseCandidates(save, 1_000), (item) => item.key);
  assert.deepEqual(keys(base), ["golden-razz-berry"]);
  // v0.6.32：剩余 > 60 分钟不补；≤ 60 分钟只补当前生效的同一种（换种会把剩余时长顶掉）
  assert.deepEqual(keys({ ...base, buffs: { capture: { key: "golden-razz-berry", until: 1_000 + 2 * 3600_000 } } }), []);
  assert.deepEqual(keys({ ...base, buffs: { capture: { key: "golden-razz-berry", until: 1_000 + 30 * 60_000 } } }), ["golden-razz-berry"]);
  assert.deepEqual(keys({ ...base, buffs: { capture: { key: "razz-berry", until: 1_000 + 30 * 60_000 } } }), ["razz-berry"]);
  assert.deepEqual(
    keys({ ...base, items: { "razz-berry": 1, "golden-razz-berry": 1, "rowap-berry": 2 }, buffs: { capture: { key: "razz-berry", until: 1_000 + 30 * 60_000 } } }),
    [],
    "生效中的 key 断货时不换别的果子顶掉它",
  );
  assert.deepEqual(keys({ ...base, link: { side: "to" }, buffs: { capture: { until: 2_000, side: "from" } } }), ["golden-razz-berry"]);
});

test("expired berries renew independently using the game's clock and verify activation", () => {
  const activeBuffAt = sourceFunction("activeBuffAt");
  assert.equal(activeBuffAt({ buffs: { xp: { key: "pinap-berry", until: 2_000 } } }, "xp", 1_999)?.key, "pinap-berry");
  assert.equal(activeBuffAt({ buffs: { xp: { key: "pinap-berry", until: 2_000 } } }, "xp", 2_000), null);
  assert.equal(activeBuffAt({ buffs: { roam: { key: "rowap-berry", until: 2_000 } } }, "roam", 1_999)?.key, "rowap-berry");
  assert.ok(source.includes("function berryUseCandidates(save, now = Number(save.lastTick) || Date.now())"));
  assert.ok(source.includes("if (!runtime.paused && !runtime.error && berryMomentReady(save)) await manageBerries(save);"));
  // 树果只在「真的在打」时吃（自动目标在跑，或战斗 / 联盟 / 塔 / 团体战进行中），idle 空等不吃
  assert.ok(source.includes("function berryMomentReady(save) {"));
  assert.ok(source.includes('if (runtime.mode && runtime.mode !== "idle") return true;'));
  assert.ok(source.indexOf("await manageBerries(save)") < source.indexOf('if (runtime.mode === "idle" || runtime.paused)'));
  assert.ok(source.includes("const countBefore = Number(save.items?.[choice.key] || 0);"));
  assert.ok(source.includes("buff?.key === choice.key"));
  assert.ok(source.includes('`${berryLabel(choice.info)}生效`'));
});

test("manual target input previews Pokedex numbers and names", () => {
  assert.ok(source.includes('id="pca-manual-target-preview"'));
  assert.ok(source.includes("function manualTargetPreviewHtml"));
  assert.ok(source.includes('event.target.id === "pca-manual-targets"'));
  assert.ok(source.includes('String(id).padStart(3, "0")'));
});

test("manual targets resolve visible alternate-form numbers", () => {
  const { resolveManualTarget } = sourceFunctions(["resolveManualTarget"], { DATA: data });
  assert.equal(resolveManualTarget("201-H"), 20107);
  assert.equal(resolveManualTarget("201H"), 20107);
  assert.equal(resolveManualTarget("No.493-A"), 49301);
  assert.equal(resolveManualTarget("493A"), 49301);
  assert.equal(resolveManualTarget("未知图腾H"), 20107);
});

test("duplicate retention bulk controls check each owned Pokedex number", () => {
  assert.ok(source.includes('data-act="dup-on"'));
  assert.ok(source.includes('data-act="dup-off"'));
  assert.ok(source.includes('data-act="dup-cancel"'));
  assert.ok(source.includes('data-duplicate-region="${key}"'));
  assert.ok(source.includes('detail.querySelector(".keep-row")'));
  const { species, pokemonHomeRegion, duplicateKeepCandidates } = sourceFunctions(
    ["species", "pokemonHomeRegion", "duplicateKeepCandidates"],
    { DATA: data, REGION_ORDER: ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"] },
  );
  assert.deepEqual(
    Array.from(duplicateKeepCandidates({ mons: [{ uid: "a", id: 1, reg: "kanto" }, { uid: "b", id: 2, reg: "kanto2" }, { uid: "c", id: 4, reg: "hoenn" }] }, ["johto"]), (item) => item.id),
    [2],
  );
  assert.deepEqual(
    Array.from(duplicateKeepCandidates({ mons: [{ uid: "a", id: 1 }, { uid: "b", id: 1, reg: "kanto" }, { uid: "c", id: 4, reg: "hoenn" }] }, ["kanto", "hoenn"]), (item) => item.id),
    [1, 4],
  );
});

test("team automation uses the game's drag interaction instead of opening details", () => {
  assert.ok(source.includes("async function dragPokemon"));
  assert.ok(source.includes('event("pointerdown"'));
  assert.ok(source.includes('event("pointermove"'));
  assert.ok(source.includes('event("pointerup"'));
  assert.equal(source.includes("card.click();"), false);
  const fifthTeamSignature = sourceFunction("fifthTeamSignature");
  assert.equal(fifthTeamSignature({ team: ["new-1", "new-2"], teamSets: { on: 4, list: [[], [], [], [], ["old-1"]] } }), "new-1|new-2");
  assert.equal(fifthTeamSignature({ team: ["other"], teamSets: { on: 2, list: [[], [], [], [], ["saved-1", "saved-2"]] } }), "saved-1|saved-2");
  assert.ok(sourceFunctionText("applyRecommendedTeam").includes("fifthTeamSignature(readSave())"));
  assert.ok(sourceFunctionText("detectManualTeamChange").includes("fifthTeamSignature(save)"));
});

test("automated page actions use randomized conservative pacing", () => {
  assert.ok(source.includes("async function pacedAction"));
  assert.ok(source.includes("beforeMin = 700"));
  assert.ok(source.includes("beforeMax = 1_700"));
  assert.ok(source.includes("afterMin = 450"));
  assert.ok(source.includes("afterMax = 1_100"));
  assert.ok(source.includes("runtime.lastAutomatedActionAt"));
  assert.ok(source.includes("await pacedClick(go, "));
  assert.ok(source.includes("await pacedClick(preset"));
  assert.ok(source.includes("await pacedClick(button, berryLabel(choice.info))"));
  assert.equal((source.match(/\.click\(\)/g) || []).length, 1, "automated clicks must go through pacedClick");
  assert.ok(source.includes('await jitter(35, 85);'));
  assert.ok(source.includes('await jitter(450, 1_100);'));
});

test("cross-region chapter switching selects the target region before its chapter", () => {
  const switchChapter = source.slice(
    source.indexOf("async function switchChapter"),
    source.indexOf("async function enterSpecialZone"),
  );
  assert.ok(switchChapter.includes("const targetChapter = chapter(chapterIndex);"));
  assert.ok(switchChapter.includes("const targetRegion = targetChapter?.region;"));
  assert.ok(switchChapter.includes('`.rg.open[data-rg="${targetRegion}"]`'));
  assert.ok(switchChapter.indexOf("await pacedClick(regionButton") < switchChapter.indexOf("const row = await waitFor"));
});

test("assistant status mounts into the native top bar instead of floating over game content", () => {
  assert.ok(source.includes('document.querySelector(".topbar .tb-sep")'));
  assert.ok(source.includes('host.classList.add("pca-host")'));
  assert.ok(source.includes("host.append(panel)"));
  assert.ok(source.includes(".topbar .tb-sep.pca-host"));
  assert.ok(!source.includes("enablePanelDragging(panel)"));
  assert.ok(!source.includes('data-act="pin"'));
});

test("task status remains visible in the native bar while settings use a dismissable modal", () => {
  assert.equal((source.match(/\$\{statusSummaryHtml\(\)\}/g) || []).length, 1);
  assert.ok(source.includes('class="pca-native-bar"'));
  assert.ok(source.includes('class="pca-modal-shade" data-act="collapse"'));
  assert.ok(source.includes('role="dialog" aria-modal="true"'));
  assert.ok(source.includes("#${PANEL_ID}:not(.collapsed) .pca-modal{display:flex}"));
  assert.ok(source.includes('data-status="mode"'));
  assert.ok(source.includes('data-status="target"'));
  assert.ok(source.includes('data-status="attempts"'));
});

test("docked settings attach below the game top bar instead of centering", () => {
  assert.ok(source.includes("align-items:flex-start"));
  assert.ok(source.includes("padding:var(--pca-dock-top,12px)"));
  assert.equal(source.includes("align-items:center;justify-content:center;padding:24px"), false);
  const dock = sourceFunctionText("applyDockPosition");
  assert.ok(dock.includes('document.querySelector(".topbar")'));
  assert.ok(dock.includes('panel.querySelector(".pca-native-bar")'));
  assert.ok(dock.includes('panel.style.setProperty("--pca-dock-top"'));
  assert.ok(source.includes("requestAnimationFrame(() => applyDockPosition(panel))"));
});

// 窗口尺寸必须跟页签无关：换页签、换内容都不该让面板变大变小。
test("every tab shares one dialog size, so switching tabs never jumps the window", () => {
  // 曾经培养页单独放宽到 780px，切过去整块面板会跟着变宽、位置也跳。
  assert.ok(!source.includes(".training-open .pca-dialog"));
  assert.ok(!source.includes("training-open"));
  // 宽和高都只在 .pca-dialog 这一处定义，不带任何 tab 条件。
  const dialogRule = /\.pca-dialog\{([^}]*)\}/.exec(source)[1];
  assert.ok(dialogRule.includes("width:min(620px"));
  assert.ok(dialogRule.includes("height:min("));
  assert.ok(dialogRule.includes("display:flex"));
  assert.ok(dialogRule.includes("overflow:hidden"));
  // 内容多的时候由内容区自己滚，不许把窗口撑开。
  assert.ok(sourceFunctionText("selectPanelTab").indexOf("width") === -1);
});

// 浮动窗口整套去掉：多一套可拖拽、可改尺寸的形态，就等于多一种不一致。
test("the panel has exactly one presentation, with no floating variant", () => {
  assert.ok(!source.includes('data-act="float"'));
  assert.ok(!source.includes('classList.toggle("floating"'));
  assert.ok(!source.includes(".floating .pca-dialog"));
  assert.ok(!source.includes("floatPosition"));
  assert.ok(!source.includes("floatSize"));
  assert.ok(!source.includes("applyFloatPosition"));
  assert.ok(!source.includes("enableFloatDragging"));
  assert.ok(!source.includes("observeFloatSize"));
  // 头部只留：语言 / 版本 / 作者 / 关闭。
  assert.ok(!source.includes("dockWindow"));
  assert.ok(!source.includes("floatWindow"));
});

test("local development uses vite-plugin-monkey", () => {
  assert.equal(packageJson.scripts.dev, "vite --host 127.0.0.1 --port 5173 --strictPort");
  assert.equal(packageJson.scripts.predev, "npm run build");
  assert.ok(packageJson.devDependencies["vite-plugin-monkey"]);
  assert.ok(viteConfig.includes('name: "Dev: PokeCatch Assistant / 全图鉴与推图助手"'));
  assert.ok(viteConfig.includes("prefix: false"));
  assert.ok(viteConfig.includes('entry: "src/template.user.js"'));
});
