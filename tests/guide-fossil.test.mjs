// 化石复活（攻略里那些「抓不到」的成员）。
// 用户 2026-12-05 09:50 的问题：攻略缺的那几只能不能收集。结论是有一类只能靠化石复活，
// 而 0.22.30 的降级链会无脑切图鉴收集 —— 收集队列里根本没有它们，纯空转。
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../src/template.user.js", import.meta.url), "utf8");
const built = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");

function sliceBetween(text, startMarker, endMarker) {
  const start = text.indexOf(startMarker);
  assert.ok(start > 0, `${startMarker} not found`);
  const end = text.indexOf(endMarker, start + 1);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return text.slice(start, end);
}

function objectAt(text, marker) {
  const start = text.indexOf(marker);
  assert.ok(start > 0, `${marker} not found`);
  const open = text.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "{") depth += 1;
    if (text[index] === "}") {
      depth -= 1;
      if (depth === 0) return vm.runInThisContext(`(${text.slice(open, index + 1)})`);
    }
  }
  throw new Error(`unterminated ${marker}`);
}

const dataMarker = "const DATA = ";
const data = JSON.parse(built.slice(built.indexOf(dataMarker) + dataMarker.length, built.indexOf(";", built.indexOf(dataMarker) + dataMarker.length)));
const fossils = objectAt(source, "const FOSSIL_REVIVES = ");

test("every fossil revive points at a real trade node", () => {
  // 章号写错不会报错，只会静默把人送到错的地方 —— 所以逐条对着 DATA 核。
  for (const [item, info] of Object.entries(fossils)) {
    const chapterData = data.chapters[info.chapter];
    assert.ok(chapterData, `${item} points at a missing chapter ${info.chapter}`);
    const step = (chapterData.steps || []).find((node) => node.stepIndex === info.step);
    assert.ok(step, `${item}: chapter ${info.chapter} has no step ${info.step}`);
    assert.equal(step.kind, "trade", `${item}: step ${info.step} of chapter ${info.chapter} is not a trade node`);
    assert.equal(step.name, info.zone, `${item}: zone name must match the chapter data`);
    assert.ok(data.species[info.id], `${item} points at a missing species ${info.id}`);
  }
  assert.equal(Object.keys(fossils).length, 9, "four museums, nine fossils");
  // 当前卡点用到的那条：羽毛化石 → 始祖小鸟 → 七宝博物馆。
  assert.deepEqual(fossils["plume-fossil"], { id: 566, chapter: 67, step: 6, zone: "七宝博物馆", zh: "羽毛化石" });
});

test("the fossil species really have no wild or static source", () => {
  // 如果哪天某只化石宝可梦变成野外可抓，guideObtainable 的结论就要跟着改 —— 这条会先红。
  const areaHabitat = new Map();
  for (const [key, table] of Object.entries(data.habitats)) {
    const bar = key.indexOf("|");
    if (bar < 0) continue;
    for (const area of key.slice(bar + 1).split("+")) {
      if (!areaHabitat.has(area)) areaHabitat.set(area, []);
      areaHabitat.get(area).push(table);
    }
  }
  const TABLES = ["base", "night", "day", "rain", "sun", "sand", "fog", "storm", "snow"];
  const wild = new Set();
  for (const chapterData of data.chapters) {
    for (const route of chapterData.routes || []) {
      const tables = [];
      for (const area of route.areas || []) tables.push(...(areaHabitat.get(area) || []));
      for (const table of tables) {
        for (const name of TABLES) {
          const map = table[name];
          if (!map || typeof map !== "object") continue;
          for (const [id, weight] of Object.entries(map)) if (Number(weight) > 0) wild.add(Number(id));
        }
      }
      for (const id of route.species || []) wild.add(Number(id));
    }
  }
  const statics = new Set();
  for (const chapterData of data.chapters) {
    for (const enc of chapterData.staticEncounters || []) statics.add(Number(enc.id));
  }
  const leaked = Object.entries(fossils)
    .filter(([, info]) => wild.has(info.id) || statics.has(info.id))
    .map(([item, info]) => `${item} → ${data.species[info.id].n}`);
  assert.deepEqual(leaked, [], "these fossil species must stay fossil-only");
});

test("a fossil chain is recognised through its pre-evolution", () => {
  const body = sliceBetween(source, "  function guideFossilOf(id, depth = 0) {", "  // 「助手能不能自己把这只搞到手」");
  // 始祖大鸟(567) 不在表里，它靠 566 复活再进化 —— 不往上找一层就永远报「来源未知」。
  assert.ok(body.includes("for (const step of preEvoOf(id))"), "the lookup must climb the evolution chain");
  assert.ok(body.includes("depth >= 2"), "the climb must be bounded");
});

test("the fallback refuses to switch to collection when nothing is catchable", () => {
  const obtain = sliceBetween(source, "  function guideObtainable(save, id, depth = 0) {", "  // 化石这条路的说法");
  // 判据只能是「野外/定点有落点，或前置进化有落点」。把化石/赠礼/交换偷偷算进来，
  // 就等于又回到空转。
  assert.ok(obtain.includes("plansForSpecies(save, Number(id)).length"), "obtainable must be decided by real catch plans");
  assert.ok(obtain.includes("preEvoOf(id).some("), "an obtainable pre-evolution counts");
  assert.ok(!obtain.includes("guideFossilOf"), "a fossil revive is not something the assistant can do on its own");

  const fallback = sliceBetween(source, "  async function guideStuckFallback(save, frontier) {", "  async function regenerateTeam() {");
  const guard = fallback.indexOf("if (!reachable.length) {");
  const switchToCollect = fallback.indexOf('startMode("collect")');
  assert.ok(guard > 0, "the missing branch must ask whether anything is catchable first");
  assert.ok(switchToCollect > guard, "collection may only start after the reachability check");
  const unreachable = fallback.slice(guard, fallback.indexOf("const manual = resolved.missing.filter"));
  assert.ok(!unreachable.includes('startMode("collect")'), "an unreachable set must not switch modes");
  assert.ok(unreachable.includes("guideObtainHint(save, item.id)"), "it must say where to go instead (fossil or evolution)");
  assert.ok(unreachable.includes("return false;"), "the push tick must simply carry on");
});

test("the missing-member report says where to get the ones that need a fossil", () => {
  const apply = sliceBetween(source, "  async function applyGuideTeam() {", "  // 推图卡关（整章模拟不通过）时的降级链");
  const missing = apply.slice(apply.indexOf("if (!summary.ok) {"), apply.indexOf("runtime.userTeamOverride = false"));
  assert.ok(missing.includes("guideObtainHint(save, item.id)"), "the report must include the fossil / evolution route");
  assert.ok(missing.includes("notifyUser("), "and reach the player, not just the log");
});
