import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

// 只抠"纯计算"部分（UG 常量表 → ugForecast）。后面引用 language()/species()
// 的函数在定义阶段不会求值，因此不调用就安全。
function loadUndergroundMath() {
  const start = template.indexOf("  const UG = {");
  const end = template.indexOf("  function ugPanelHtml(");
  assert.ok(start > 0 && end > start, "underground math block not found");
  const block = template.slice(start, end);
  return new Function(`${block}
    return { UG, UG_GROUPS, ugBand, ugCapFloor, ugEnemyLevel, ugStatMult,
      ugWallMs, ugFloorSeconds, ugStartFloors, ugItemOdds, ugForecast,
      ugPerDay, ugSlotCap, ugSlotProgress, ugParisDay, ugSentToday };`)();
}

test("underground constants match the values extracted from the game bundle", () => {
  const { UG } = loadUndergroundMath();
  // 下面这些数字抄自 app.355cbfe644.js 的 CONFIG.UNDERGROUND，属于金标准；
  // 游戏改表时这条会先炸，提醒重新核对。
  assert.deepEqual(UG.bands, [1, 25, 50, 75, 100, 150]);
  assert.deepEqual(UG.money, [150, 300, 450, 600, 800, 1000]);
  assert.deepEqual(UG.fight, [100, 150, 200, 250, 300, 350]);
  assert.deepEqual(UG.shards, [1, 1, 1, 1, 2, 2]);
  assert.deepEqual(UG.guardShards, [1, 1, 1, 1, 2, 3]);
  assert.deepEqual(UG.wallSlow, [1.8, 1.8, 1.2, 1]);
  assert.equal(UG.perDay, 8);
  assert.equal(UG.team, 3);
  assert.equal(UG.floors, 500);
  assert.equal(UG.guardEvery, 10);
  assert.equal(UG.guardRollMult, 3);
  assert.equal(UG.stepMs, 2800);
  assert.equal(UG.wallFrom[150], 10000);
  assert.equal(UG.startBonus[150], 1.3);
  assert.equal(UG.themes.length, 6);
  assert.deepEqual(UG.themes.find((theme) => theme.key === "crystal").types, ["ice", "psychic", "steel"]);
  assert.deepEqual(UG.items.find((item) => item.id === "geode3").w, [0, 0, 0, 0, 0.9, 2.4]);
});

test("floor banding and level curve follow the game's formulas", () => {
  const { ugBand, ugCapFloor, ugEnemyLevel, ugStatMult } = loadUndergroundMath();
  assert.equal(ugBand(1), 0);
  assert.equal(ugBand(24), 0);
  assert.equal(ugBand(25), 1);
  assert.equal(ugBand(149), 4);
  assert.equal(ugBand(150), 5);
  assert.equal(ugBand(500), 5);

  assert.equal(ugCapFloor(), 101);
  assert.equal(ugEnemyLevel(1), 30);
  assert.equal(ugEnemyLevel(101), 100);
  assert.equal(ugEnemyLevel(500), 100);

  // 1 + max(0, min(floor,200) - 101) * 0.007 + max(0, floor - 200) * 0.002
  assert.equal(ugStatMult(1), 1);
  assert.equal(ugStatMult(101), 1);
  assert.ok(Math.abs(ugStatMult(200) - (1 + 99 * 0.007)) < 1e-9);
  assert.ok(Math.abs(ugStatMult(500) - (1 + 99 * 0.007 + 300 * 0.002)) < 1e-9);
});

test("wall clock per floor uses the start floor and the alive multiplier", () => {
  const { ugFloorSeconds } = loadUndergroundMath();
  // (FLOOR_EXTRA * STEP_MS + WALL_FROM[start] * WALL_SLOW[alive]) / 1000
  assert.ok(Math.abs(ugFloorSeconds(1, 3) - (0.83 * 2800 + 45000) / 1000) < 1e-9);
  assert.ok(Math.abs(ugFloorSeconds(150, 3) - (0.83 * 2800 + 10000) / 1000) < 1e-9);
  // 两人存活 → 1.2 倍墙体时间；0/1 人 → 1.8 倍
  assert.ok(Math.abs(ugFloorSeconds(25, 2) - (0.83 * 2800 + 40000 * 1.2) / 1000) < 1e-9);
  assert.ok(Math.abs(ugFloorSeconds(25, 1) - ugFloorSeconds(25, 0)) < 1e-9);
  assert.ok(ugFloorSeconds(25, 3) < ugFloorSeconds(25, 2));
});

test("start floors unlock by deepest record and keep the 1F option", () => {
  const { ugStartFloors } = loadUndergroundMath();
  assert.deepEqual(ugStartFloors(0), [1]);
  assert.deepEqual(ugStartFloors(24), [1]);
  assert.deepEqual(ugStartFloors(25), [1, 25]);
  assert.deepEqual(ugStartFloors(74), [1, 25, 50]);
  assert.deepEqual(ugStartFloors(500), [1, 25, 50, 75, 100, 150]);
});

test("daily run budget grows with bought slots", () => {
  const { ugPerDay, ugSlotCap } = loadUndergroundMath();
  assert.equal(ugPerDay({}), 8);
  assert.equal(ugPerDay({ extra: 1 }), 9);
  // PER_BOUGHT = [1, 1, 2]：买第一个 +1，第二个 +1，第三个 +2
  assert.equal(ugPerDay({ extra: 2 }), 10);
  assert.equal(ugPerDay({ extra: 3 }), 12);
  assert.equal(ugSlotCap({}), 1);
  assert.equal(ugSlotCap({ extra: 1 }), 2);
  assert.equal(ugSlotCap({ extra: 2 }), 3);
});

test("daily counter resets when the Paris day rolls over", () => {
  const { ugParisDay, ugSentToday } = loadUndergroundMath();
  const today = ugParisDay();
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(ugSentToday({ day: today, sent: 3 }), 3);
  // 隔天还没进地下通道界面时，游戏里 sent 仍是旧值，这里必须按 0 算
  assert.equal(ugSentToday({ day: "2000-01-01", sent: 8 }), 0);
  assert.equal(ugSentToday(null), 0);
});

test("theme names follow the official zh-Hans string table", () => {
  const { UG } = loadUndergroundMath();
  // 取自 lang-zh-Hans.8966451780.js 的 Inondés/Volcaniques/Cristaux/Obscurs/Anciens/Galeries
  assert.deepEqual(UG.themes.map((theme) => theme.zh), ["水淹", "火山", "水晶", "幽暗", "远古", "坑道"]);
  assert.equal(UG.geodes[1].zh, "少见晶洞");
  assert.equal(UG.geodes[3].zh, "传说晶洞");
});

test("loot weights normalise to a full distribution in every band", () => {
  const { ugItemOdds, UG } = loadUndergroundMath();
  for (let band = 0; band < 6; band += 1) {
    const odds = ugItemOdds(band);
    const normal = Object.values(odds.normal).reduce((sum, value) => sum + value, 0);
    const guard = Object.values(odds.guard).reduce((sum, value) => sum + value, 0);
    assert.ok(Math.abs(normal - 1) < 1e-9, `band ${band} normal sum ${normal}`);
    assert.ok(Math.abs(guard - 1) < 1e-9, `band ${band} guard sum ${guard}`);
    // 第一档没有任何守卫专属条目，权重表必须仍然成立（本档全部条目都算可选）
    assert.ok(Object.keys(odds.normal).length > 0);
  }
  // 深层才有传说晶洞：band 0/1 的权重为 0，必须完全不出现
  assert.equal(ugItemOdds(0).normal.geode3, undefined);
  assert.equal(ugItemOdds(1).normal.geode3, undefined);
  assert.ok(ugItemOdds(5).normal.geode3 > 0);
  assert.ok(UG.items.some((item) => item.id === "fossil"));
});

test("forecast only counts guard rewards on every tenth floor", () => {
  const { ugForecast, UG, ugBand } = loadUndergroundMath();
  const plain = ugForecast(25, 25);
  assert.equal(plain.guards, 0);
  assert.equal(plain.floors, 1);
  assert.ok(Math.abs(plain.seconds - (0.83 * 2800 + 40000) / 1000) < 1e-9);
  // 第 25 层没有守卫，碎片只能来自掉落 roll（band 1，SHARDS=1）
  const shardOdds = 20 / 840.25;
  assert.ok(Math.abs(plain.shards - shardOdds * 2 * UG.shards[1]) < 1e-6);

  const guard = ugForecast(30, 30);
  assert.equal(guard.guards, 1);
  assert.equal(ugBand(30), 1);
  // 守卫层：固定 GUARD_SHARDS + 掉落里的碎片按 GUARD_MULT 倍结算
  assert.ok(guard.shards > plain.shards);
  assert.ok(guard.money > UG.fight[1]);
});

test("a long run scales monotonically and never exceeds the floor cap", () => {
  const { ugForecast, UG } = loadUndergroundMath();
  const short = ugForecast(1, 50);
  const long = ugForecast(1, 200);
  assert.equal(short.floors, 50);
  assert.equal(long.floors, 200);
  assert.ok(long.money > short.money);
  assert.ok(long.seconds > short.seconds);
  assert.ok(Math.abs(long.seconds - 200 * short.seconds / 50) < 1e-6);
  const capped = ugForecast(400, 2000);
  assert.equal(capped.to, UG.floors);
  assert.equal(capped.from, 400);
});

test("slot progress translates res.at step marks into a floor number", () => {
  const { ugSlotProgress, UG } = loadUndergroundMath();
  const start = 1_700_000_000_000;
  // res.at[i] = 完成第 i 层所需的累计"步数"
  const slot = {
    start,
    end: start + 100 * UG.stepMs,
    res: { floors: 3, at: [0, 10, 20, 30] },
  };
  // at[i] = 打通第 i 层时的累计步数；超过 at[1]=10 就已经在第 2 层
  assert.equal(ugSlotProgress(slot, start + 5 * UG.stepMs).floor, 1);
  assert.equal(ugSlotProgress(slot, start + 15 * UG.stepMs).floor, 2);
  assert.equal(ugSlotProgress(slot, start + 25 * UG.stepMs).floor, 3);
  assert.equal(ugSlotProgress(slot, start + 35 * UG.stepMs).floor, 3);
  const finished = ugSlotProgress(slot, start + 100 * UG.stepMs);
  assert.equal(finished.done, true);
  assert.equal(finished.floor, 3);
  assert.equal(finished.left, 0);
});

test("underground panel is registered as a tab with its own i18n labels", () => {
  assert.ok(template.includes('ugTab: "地下"'));
  assert.ok(template.includes('ugTab: "Underground"'));
  assert.ok(template.includes('data-tabpanel="underground"'));
  assert.ok(template.includes('["underground",t("ugTab")]'));
  assert.ok(template.includes('"pension", "underground", "plan", "mega", "casino", "raid", "diagnostics"'));
  assert.ok(template.includes('if (settings.activeTab === "underground") { renderUndergroundPanel(); renderRankPanel(); }'));
});

test("underground module stays read-only", () => {
  const start = template.indexOf("// ───────────────────────── 地下通道情报");
  const end = template.indexOf("  function renderPanel(");
  assert.ok(start > 0 && end > start, "underground block not found");
  const block = template.slice(start, end);
  assert.ok(block.length > 6000, "underground block looks truncated");
  assert.equal(/localStorage\.setItem|writeSave|save\.\w+\s*=/.test(block), false);
  // 不代打远征：不允许调用游戏内的 underground 接口
  assert.equal(/Underground\.(send|start|collect|open)/.test(block), false);
});
