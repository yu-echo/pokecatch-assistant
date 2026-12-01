import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// 产蛋资格是对着游戏包 app.f0f2fa4e23.js 的 Ka()/ka() 核出来的：
//   Ka = id!==132 && !NO_EGG.includes(cn(id)) && (ka(cn(id))<3 || LAYS[id]!=null)
//   ka = 稀有度档（unique 4 / 传说幻兽 3 / 捕获率 45→2,120→1 / 其余 0），不是进化阶数。
// 也就是说：三阶进化体照常能产蛋，只有传说幻兽不行，玛纳霏与霏欧纳是例外。
//
// 换包核对记录（f0f2fa4e23 相对 c6e894e455）：
//   NO_EGG  [137,442,479,47901,47902,47903,47904,47905,556]  完全一致
//   LAYS     {490:489,489:489}                                完全一致
//   稀有度档  函数体 604 字节逐字一致（仅压缩标识符改名 wa→ka、ua→la、Ra→$a）
//   → 727 − 87 = 640 只的结论不变。

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");
const dist = fs.readFileSync(path.join(root, "dist/pokecatch-assistant.user.js"), "utf8");
const DATA = JSON.parse(/const DATA = (\{[\s\S]*?\});\n  const SAVE_KEY/.exec(dist)[1]);

function loadResidents() {
  const start = template.indexOf("  const EGG_RULES = {");
  const end = template.indexOf("  function pensionLaid(");
  assert.ok(start > 0 && end > start, "pension residents block not found");
  const block = template.slice(start, end);
  return new Function(
    "DATA",
    "species",
    `${block}; return { pensionResidents };`,
  )(DATA, (id) => DATA.species[id]);
}

test("laying eligibility matches the game's rarity gate, not evolution stage", () => {
  const ids = Object.keys(DATA.species).map(Number);
  const save = { pension: { mons: ids.map((id) => ({ mon: { id } })) } };
  const residents = loadResidents().pensionResidents(save);
  const byId = new Map(residents.map((resident) => [resident.id, resident]));

  // 游戏侧算出来是 640 只可产蛋（727 - 87），对不上就是判据漂了
  assert.equal(residents.filter((resident) => resident.lays).length, 640);

  // 三阶进化体：游戏允许，旧实现（stage<3）错误地排除了它们
  for (const id of [3, 9, 154, 445, 635]) {
    assert.equal(byId.get(id).lays, true, `${DATA.species[id].n} 应该能产蛋`);
  }
  // 传说 / 幻兽：游戏不允许
  for (const id of [150, 151, 249, 493, 49301, 38601]) {
    assert.equal(byId.get(id).lays, false, `${DATA.species[id].n} 不该产蛋`);
  }
  // LAYS 例外 + 百变怪 + NO_EGG
  assert.equal(byId.get(490).lays, true, "玛纳霏是 LAYS 例外");
  assert.equal(byId.get(489).lays, true, "霏欧纳是 LAYS 例外");
  assert.equal(byId.get(132).lays, false, "百变怪不产蛋");
  for (const id of [137, 442, 479, 47901, 556]) {
    assert.equal(byId.get(id).lays, false, `${DATA.species[id].n} 在 NO_EGG 里`);
  }
});

test("the candidate pool is what feeds the parent pick, so it must stay exact", () => {
  // 培育屋里有三阶进化体时，旧判据会把池子缩小一位 → 同一颗蛋的亲本整体错位。
  const save = {
    pension: {
      mons: [{ mon: { id: 132 } }, { mon: { id: 154 } }, { mon: { id: 39 } }],
    },
  };
  const candidates = loadResidents().pensionResidents(save).filter((resident) => resident.lays);
  assert.deepEqual(candidates.map((resident) => resident.id), [154, 39]);
});
