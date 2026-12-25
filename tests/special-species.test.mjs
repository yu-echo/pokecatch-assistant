import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 261225.1 · issue #2：圣诞皮卡丘（90125）等游戏 SPECIALS 个体并入 DATA，配队遇到资料缺失的候选不崩。
const source = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");
const marker = "const DATA = ";
const start = source.indexOf(marker) + marker.length;
const end = source.indexOf(";", start);
const data = JSON.parse(source.slice(start, end));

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

test("SPECIALS 个体（90125 / 90225 / 90025）已并入 species：名字、属性、种族值、学习表、d 编号与 unique", () => {
  assert.equal(Object.keys(data.species).length, 910, "907 + 3 只 SPECIALS");
  const xmas = data.species[90125];
  assert.ok(xmas, "missing 圣诞皮卡丘 90125");
  assert.equal(xmas.n, "圣诞皮卡丘");
  assert.deepEqual(Array.from(xmas.t), ["electric", "ice"]);
  assert.deepEqual(Array.from(xmas.s), [45, 60, 50, 70, 60, 95]);
  assert.equal(xmas.d, "25-C");
  assert.equal(xmas.unique, true, "unique → 稀有度档 4（不产蛋 / 不可交换）");
  assert.equal(xmas.l.length, 15);
  assert.deepEqual(Array.from(xmas.l[0]), [1, "powder-snow"]);
  assert.ok(xmas.l.some(([level, key]) => level === 50 && key === "blizzard"));
  assert.equal(xmas.l.some(([, key]) => key === "tail-whip"), false, "游戏把 learn 整张替换，不继承 25 的招式");

  const illust = data.species[90225];
  assert.equal(illust.n, "插画家皮卡丘");
  assert.equal(illust.d, "25-B");
  assert.equal(illust.unique, true);
  assert.deepEqual(Array.from(illust.t), Array.from(data.species[25].t));
  assert.deepEqual(Array.from(illust.s), Array.from(data.species[25].s));
  assert.equal(illust.l.length, data.species[25].l.length, "没给 learn 就继承基础物种");

  const squette = data.species[90025];
  assert.equal(squette.n, "Pika'Squette");
  assert.equal(squette.d, "25-A");
  assert.equal(squette.unique, true);
  assert.deepEqual(Array.from(squette.t), ["electric"]);
  // 基础 25 本体的数据不能被覆盖
  assert.equal(data.species[25].n, "皮卡丘");
  assert.equal(data.species[25].d, undefined);
});

test("recommendTeam 跳过资料缺失的候选并记日志，其余成员照常配队；圣诞皮卡丘正常参与评分", () => {
  const logs = [];
  const helpers = sourceFunctionsForTest(logs);
  const fillers = [1, 4, 7, 25, 66, 74].map((id, index) => ({ uid: `f${index}`, id, level: 20, shiny: false, rank: 0 }));
  const xmas = { uid: "xmas", id: 90125, level: 30, shiny: false, rank: 0 };
  const unknown = { uid: "ghost", id: 99999, level: 50, shiny: false, rank: 0 };
  const save = { items: {}, team: [], teamSets: { list: [[], [], [], [], []] }, mons: [unknown, xmas, ...fillers] };
  const plan = helpers.recommendTeam(save, [{ id: 95, level: 15 }], { targetLevel: 36 });
  assert.equal(plan.mons.length, 6, "未知个体不算数，其余 7 只里照常挑 6 只");
  assert.equal(plan.mons.some((mon) => mon.uid === "ghost"), false, "资料缺失的个体绝不能进阵容");
  assert.equal(plan.mons.some((mon) => mon.uid === "xmas"), true, "圣诞皮卡丘现在有数据，按正常候选评分");
  assert.ok(logs.some((line) => line.includes("配队跳过资料缺失的候选") && line.includes("99999")), "必须提示跳过的编号");

  // 只有 5 只可用的已知成员 + 1 只未知：结果就是 5 只，不崩也不凑数
  const thin = { ...save, mons: [unknown, ...fillers.slice(0, 5)] };
  const thinPlan = helpers.recommendTeam(thin, [{ id: 95, level: 15 }], { targetLevel: 36 });
  assert.equal(thinPlan.mons.length, 5);
});

test("duelEstimate / beforeBattleAction 对缺少资料的物种返回保守结果，不抛异常", () => {
  const duelEstimate = vm.runInNewContext(`(${block("duelEstimate")})`, {
    battleStats: (mon) => (Number(mon.id) === 99999 ? null : { hp: 50, atk: 10, def: 10, spa: 10, spd: 10, spe: 10 }),
    bestDamageMove: () => ({ damage: 5 }),
  });
  const duel = duelEstimate({ id: 99999, level: 10 }, { id: 1, level: 10 });
  assert.equal(duel.clears, false);
  assert.equal(duel.outgoing, 0);
  assert.ok(duel.tempo < 0, "保守估计：永不判胜，节奏记为最差");
  const enemyMissing = duelEstimate({ id: 1, level: 10 }, { id: 99999, level: 10 });
  assert.equal(enemyMissing.clears, false);

  const beforeBattleAction = vm.runInNewContext(`(${block("beforeBattleAction")})`, {
    battleStats: () => null,
    DATA: { battle: {} },
  });
  const unit = { id: 99999, level: 10, hp: 50, status: null, statusLeft: 0, confused: 1, confusionCycle: 0 };
  const acted = beforeBattleAction(unit);
  assert.equal(acted.skip, true, "混乱自伤照常吞掉这一回合");
  assert.equal(unit.hp, 50, "没有资料就扣不了血，也不能抛异常");
});

function sourceFunctionsForTest(logs) {
  const names = [
    "species", "baseStatTotal", "undergroundRank", "combinedStatMultiplier", "combinedStatValue", "combinedStatNote",
    "normalizeCandidatePool", "pokemonHomeRegion", "isMonAvailableInCurrentRegion", "availableTeamCandidates",
    "teamIdentity", "teamMembersConflict", "preferredTeamCandidates", "teamCandidatesForRecommendation", "typeEffect", "learnedMoves",
    "battleStats", "effectiveAccuracy", "deterministicDamage", "bestDamageMove", "evolutionAvailable",
    "projectedSpeciesId", "enemyProfiles", "duelEstimate", "battleProfile", "removeClearlyDominatedCandidates",
    "roamingLevelPriorityScore", "scoreCandidate", "recommendTeam",
  ];
  const sandbox = {
    result: null,
    DATA: data,
    DEFAULT_LEVEL_WEIGHT: 0.22,
    REGION_ORDER: ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"],
    settings: { candidatePool: { enabled: false, minPower: 0, uids: [] } },
    language: () => "zh",
    SPECIAL_TEAM_APART: new Map([[643, [64602]], [644, [64601]]]),
    log: (message) => logs.push(String(message)),
  };
  vm.createContext(sandbox);
  vm.runInContext(`${names.map(block).join("\n")}\nresult = { ${names.join(", ")} };`, sandbox);
  return sandbox.result;
}
