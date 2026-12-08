// 核对「超级进化石」三份数据对不对得上：
//   ① 游戏包里的超级形态（含未翻译成中文的 Méga 写法）
//   ② 语言包里的「XX进化石」
//   ③ 玩家攻略表（xlsx）里的 42 块石头 + 图鉴编号
//
// 用法：node scripts/check-mega-data.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// 攻略表（xlsx「超级石一览」的石头 → 宝可梦 → 图鉴编号，逐行抄）
const GUIDE = [
  ["妙蛙花", 3], ["喷火龙", 6], ["喷火龙", 6], ["水箭龟", 9], ["大针蜂", 15], ["大比鸟", 18],
  ["胡地", 65], ["呆壳兽", 80], ["耿鬼", 94], ["袋兽", 115], ["凯罗斯", 127], ["暴鲤龙", 130],
  ["化石翼龙", 142], ["电龙", 181], ["大钢蛇", 208], ["巨钳螳螂", 212], ["赫拉克罗斯", 214],
  ["黑鲁加", 229], ["班基拉斯", 248], ["蜥蜴王", 254], ["火焰鸡", 257], ["巨沼怪", 260],
  ["沙奈朵", 282], ["勾魂眼", 302], ["大嘴娃", 303], ["波士可多拉", 306], ["恰雷姆", 308],
  ["雷电兽", 310], ["巨牙鲨", 319], ["喷火驼", 323], ["七夕青鸟", 334], ["诅咒娃娃", 354],
  ["阿勃梭鲁", 359], ["冰鬼护", 362], ["暴飞龙", 373], ["巨金怪", 376], ["长耳兔", 428],
  ["烈咬陆鲨", 445], ["路卡利欧", 448], ["暴雪王", 460], ["艾路雷朵", 475], ["差不多娃娃", 531],
];

const bundle = read("dist/pokecatch-assistant.user.js");
const start = bundle.indexOf("const DATA = ") + "const DATA = ".length;
let depth = 0, end = start;
for (; end < bundle.length; end += 1) { if (bundle[end] === "{") depth += 1; else if (bundle[end] === "}") { depth -= 1; if (!depth) { end += 1; break; } } }
const DATA = JSON.parse(bundle.slice(start, end));

const lang = read(".cache/live/lang-zh-Hans.0087f1dd1b.js");
const stones = new Set([...lang.matchAll(/"([^"]+?)进化石(?:Ｘ|Ｙ)?"/g)].map((m) => m[1]));

// 形态名的两种写法：`喷火龙 (超级X)` 与 `超梦 (Méga X)`（后者没翻译）
const isForm = (name) => /\((?:超级|Méga)/.test(name);
const baseName = (name) => name.replace(/\s*\((?:超级|Méga)[^)]*\)\s*$/, "").trim();
const forms = Object.values(DATA.species).filter((v) => isForm(v.n));
const baseFormSpecies = new Set(forms.map((v) => baseName(v.n)));
const untranslated = forms.filter((v) => v.n.includes("Méga")).map((v) => v.n);

const byName = new Map(Object.entries(DATA.species).map(([id, v]) => [v.n, Number(id)]));
let dexMismatch = 0;
for (const [mon, dexNo] of GUIDE) {
  const id = byName.get(mon);
  if (id !== dexNo) { dexMismatch += 1; console.log(`✗ ${mon}：表 #${dexNo}，图鉴 #${id ?? "缺"}`); }
}

const guideMons = new Set(GUIDE.map(([mon]) => mon));
const noStone = [...baseFormSpecies].filter((n) => !stones.has(n));

console.log(`形态条目 ${forms.length} 条（其中未翻译成中文的 ${untranslated.length} 条：${untranslated.join("、")}）`);
console.log(`有超级形态的基础物种 ${baseFormSpecies.size} 只`);
console.log(`语言包里「XX进化石」${stones.size} 种`);
console.log(`攻略表 ${GUIDE.length} 块石头 / ${guideMons.size} 只宝可梦，图鉴编号不符 ${dexMismatch} 条`);
console.log(`有形态但语言包里没有对应进化石：${noStone.join("、") || "（无）"}`);
console.log(`语言包有石头但攻略表没收录：${[...stones].filter((n) => !guideMons.has(n)).join("、") || "（无）"}`);
