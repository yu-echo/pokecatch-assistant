import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

function functionText(name) {
  const signature = `function ${name}(`;
  const from = template.indexOf(signature);
  assert.ok(from > 0, `missing function ${name}`);
  const parametersStart = template.indexOf("(", from);
  let parameterDepth = 0;
  let bodyStart = -1;
  for (let index = parametersStart; index < template.length; index += 1) {
    if (template[index] === "(") parameterDepth += 1;
    if (template[index] === ")" && (parameterDepth -= 1) === 0) {
      bodyStart = template.indexOf("{", index);
      break;
    }
  }
  assert.ok(bodyStart > 0, `missing body for ${name}`);
  let depth = 0;
  for (let index = bodyStart; index < template.length; index += 1) {
    if (template[index] === "{") depth += 1;
    if (template[index] === "}") depth -= 1;
    if (depth === 0) return template.slice(from, index + 1);
  }
  throw new Error(`unterminated function ${name}`);
}

function loadSnapshot() {
  const sandbox = {
    species: (id) => ({ 19: { n: "小拉达" }, 25: { n: "皮卡丘" } }[Number(id)] || null),
    document: { querySelector: () => null },
    snapshot: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${functionText("battleSnapshot")}\nsnapshot = battleSnapshot;`, sandbox);
  return sandbox.snapshot;
}

// 真机 2026-12-08 的诊断 JSON 里出现过 `enemies[1].name = "NaN"` —— 那一行既没有 id /
// species，也没有能当名字的文本，`Number(undefined)` 得 NaN，再被 String() 写成 "NaN"。
// 诊断是给人看的，宁可少一条也不能塞垃圾进去。
test("the battle snapshot never writes NaN for an enemy it cannot identify", () => {
  const snapshot = loadSnapshot();
  const result = snapshot({
    adv: {
      chapter: 85,
      node: 11,
      battle: {
        enemies: [
          { id: 19, level: 21, hp: 30, maxHp: 40 },
          { slot: 1, finished: true },
        ],
        allies: [{ id: 25, level: 22, hp: 12, max: 50 }],
      },
    },
  });

  assert.equal(JSON.stringify(result).includes("NaN"), false, "no NaN may reach the diagnostic JSON");
  assert.deepEqual(Array.from(result.enemies, (entry) => entry.name), ["小拉达"]);
  assert.equal(result.allies[0].name, "皮卡丘");
  // 认不出来的那条不能被静默吞掉：原文要留着，下次能看出游戏换了什么结构。
  assert.equal(result.unparsed.enemies.length, 1);
  assert.ok(result.unparsed.enemies[0].includes('"slot":1'), "the raw row must be kept for diagnosis");
});

test("a readable label survives even when the id is not numeric", () => {
  const snapshot = loadSnapshot();
  const result = snapshot({
    adv: { chapter: 85, battle: { enemies: ["小拉达 Lv.21", { id: 19, level: 21 }, {}], allies: [] } },
  });
  assert.deepEqual(Array.from(result.enemies, (entry) => entry.name), ["小拉达 Lv.21", "小拉达"]);
  assert.equal(result.unparsed.enemies.length, 1, "the empty object is still unparsed");
  assert.equal(result.enemies[0].id, null, "a text label carries no id");
});

test("an empty battlefield still yields no snapshot", () => {
  const snapshot = loadSnapshot();
  assert.equal(snapshot({ adv: { chapter: 1, battle: {} } }), null);
  assert.equal(snapshot({ adv: { chapter: 1, battle: { enemies: [{}] } } }), null, "all rows unparsed and no log means nothing worth reporting");
});
