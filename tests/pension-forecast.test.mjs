import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

// 把培育屋预测里"纯计算"的一段抠出来单独跑：EGG_RULES → pensionEggRate。
// 后面的函数虽然引用 DATA，但只在被调用时才求值，不影响本测试。
function loadPensionMath() {
  const start = template.indexOf("const EGG_RULES = {");
  const end = template.indexOf("function pensionResidents(");
  assert.ok(start > 0 && end > start, "pension math block not found in template");
  const block = template.slice(start, end);
  return new Function(`${block}; return { eggHash, eggRoll, pensionEggRate };`)();
}

test("egg hash matches the game's own qo() for known keys", () => {
  // 期望值来自直接执行游戏包 app.e2eb68ec8c.js 内的 qo()，
  // 不是由本实现反推出来的，用于挡住哈希实现漂移。
  const { eggHash } = loadPensionMath();
  const cases = [
    ["1700000000000:2602|egg|100|0", 0.533461748838],
    ["1700000000000:2602|egg|100|1", 0.107519333156],
    ["1699999999999:42|egg|0|0", 0.043089229056],
    ["1700000000000:2602|egg|101|0", 0.320451560522],
    ["1700000000000:2602|egg|0|1", 0.032117200867],
  ];
  for (const [key, expected] of cases) {
    const actual = eggHash(key);
    assert.ok(actual >= 0 && actual < 1, `${key} out of range: ${actual}`);
    assert.ok(Math.abs(actual - expected) < 1e-9, `${key}: expected ${expected}, got ${actual}`);
  }
});

test("egg shiny rate follows the game's max(parent, base) times berry multiplier", () => {
  const { pensionEggRate } = loadPensionMath();
  assert.equal(pensionEggRate(false, false), 1 / 512);
  assert.equal(pensionEggRate(true, false), 1 / 16);
  assert.equal(pensionEggRate(false, true), 1 / 256);
  assert.equal(pensionEggRate(true, true), 1 / 8);
});

test("egg roll key includes trainer identity, egg index and offset", () => {
  const { eggRoll } = loadPensionMath();
  const save = { trainer: { since: 1700000000000, id: 2602 } };
  const roll = eggRoll(save, 7);
  assert.ok(Number.isFinite(roll) && roll >= 0 && roll < 1);
  assert.notEqual(eggRoll(save, 7, 0), eggRoll(save, 7, 1));
  assert.notEqual(eggRoll(save, 7), eggRoll(save, 8));
  const other = { trainer: { since: 1700000000000, id: 2603 } };
  assert.notEqual(eggRoll(save, 7), eggRoll(other, 7));
});

test("pension panel is registered as a tab with its own i18n labels", () => {
  assert.ok(template.includes('pensionTab: "培育屋"'));
  assert.ok(template.includes('pensionTab: "Day Care"'));
  assert.ok(template.includes('data-tabpanel="pension"'));
  assert.ok(template.includes('["pension",t("pensionTab")]'));
  assert.ok(template.includes('const allowed = new Set(["push", "collect", "training", "team", "berries", "pension", "underground", "plan", "mega", "casino", "raid", "diagnostics"])'));
});

test("pension prediction never writes to the save", () => {
  const start = template.indexOf("// ───────────────────────── 培育屋蛋闪预测");
  const end = template.indexOf("// ───────────────────────── 地下通道情报");
  const block = template.slice(start, end);
  assert.ok(block.length > 2000, "pension block not found");
  assert.equal(/localStorage\.setItem|writeSave|save\.\w+\s*=/.test(block), false, "pension block must stay read-only");
});
