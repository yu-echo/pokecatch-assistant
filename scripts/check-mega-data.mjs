// 核对「超级进化石」数据自洽性（全部来自 dist 里构建期抽好的 DATA.mega，不再依赖 .cache/live/）：
//   ① DATA.mega.gems —— 42 块石头 × 名称 / 超级形态图鉴号 / 基础物种 / 来源列表
//   ② 玩家攻略表（xlsx「超级石一览」）里的 42 块石头 + 图鉴编号，逐行对照
//   ③ DATA.mega.legendForms —— 有 mega 形态但没有石头的（传说 / 幻兽）
//
// 用法：node scripts/check-mega-data.mjs
// 任何一条断言不过 → 退出码 1（CI / 发版前门禁用）。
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

// 来源分类必须齐这十一种（build.mjs 漏抽任何一类都会在这里炸出来）
const EXPECTED_KINDS = ["drop", "chapter", "spot", "geode", "rank", "tower", "lab", "pension-egg", "nurse", "pusher", "story"];

const bundle = read("dist/pokecatch-assistant.user.js");
const start = bundle.indexOf("const DATA = ") + "const DATA = ".length;
let depth = 0, end = start;
for (; end < bundle.length; end += 1) { if (bundle[end] === "{") depth += 1; else if (bundle[end] === "}") { depth -= 1; if (!depth) { end += 1; break; } } }
const DATA = JSON.parse(bundle.slice(start, end));

const fails = [];
const check = (ok, label) => { if (!ok) fails.push(label); console.log(`${ok ? "✓" : "✗"} ${label}`); };

const mega = DATA.mega || {};
const gems = mega.gems || [];
const legendForms = mega.legendForms || [];
const speciesOf = (id) => DATA.species?.[String(id)] || null;

console.log("── 石头总表 ──");
check(gems.length === 42, `石头 ${gems.length} 块（期望 42）`);
check(gems.every((gem) => gem.key && gem.name && gem.name !== gem.key), "每块石头都有 key 和已翻译的名字");
check(gems.every((gem) => Number.isFinite(gem.mega) && speciesOf(gem.mega)), "每块石头的超级形态图鉴号都能在图鉴里查到");
check(gems.every((gem) => Number.isFinite(gem.base) && speciesOf(gem.base)), "每块石头的基础物种图鉴号都能查到");
check(new Set(gems.map((gem) => gem.key)).size === gems.length, "石头 key 无重复");
check(new Set(gems.map((gem) => gem.mega)).size === gems.length, "超级形态图鉴号无重复");

console.log("── 来源 ──");
check(gems.every((gem) => (gem.sources || []).length > 0), "每块石头至少一个来源");
const kinds = {};
for (const gem of gems) for (const source of gem.sources || []) kinds[source.kind] = (kinds[source.kind] || 0) + 1;
console.log(`   来源分类统计：${EXPECTED_KINDS.map((kind) => `${kind}=${kinds[kind] || 0}`).join("  ")}`);
check(EXPECTED_KINDS.every((kind) => kinds[kind] > 0), `来源覆盖全部 ${EXPECTED_KINDS.length} 类`);
const multi = gems.filter((gem) => gem.sources.length > 1).map((gem) => `${gem.name}×${gem.sources.length}`);
console.log(`   多来源石头：${multi.join("、") || "（无）"}`);

// 章节来源必须能定位到真实章节（index 为 -1 说明章节名 / 地区对不上）
const chapterSources = gems.flatMap((gem) => gem.sources.filter((source) => source.kind === "chapter"));
check(chapterSources.length > 0 && chapterSources.every((source) => Number.isInteger(source.chapterIndex) && source.chapterIndex >= 0),
  `章节来源 ${chapterSources.length} 条都能定位到章节索引`);
check(chapterSources.every((source) => source.rate > 0 && source.rate <= 1), "章节来源掉率在 (0,1]");

// 剧情赠礼（story）：3 颗，各自要能定位章节（卡洛斯篇）与赠礼 key（gem-lucario / gem-mawile / gem-tyranitar）
const storySources = gems.flatMap((gem) => gem.sources.filter((source) => source.kind === "story").map((source) => ({ gem, source })));
check(storySources.length === 3, `剧情赠礼来源 ${storySources.length} 条（期望 3）`);
check(storySources.every(({ source }) => source.region === "kalos" && Number.isInteger(source.chapterIndex) && source.chapterIndex >= 0
  && source.gift && /^gem-/.test(source.gift) && source.place && source.chapter), "剧情赠礼都能定位章节、地点与 gift key");
check(storySources.some(({ source }) => source.gift === "gem-tyranitar" && source.once === "mega-tyranitar"), "班基拉斯赠礼带一次性 key");
check(storySources.some(({ source }) => source.gift === "gem-lucario" && source.once == null), "路卡利欧赠礼没有 once（固定异色 100%）");

console.log("── 攻略表对照 ──");
const byName = new Map(Object.entries(DATA.species || {}).map(([id, value]) => [value.n, Number(id)]));
let dexMismatch = 0;
for (const [mon, dexNo] of GUIDE) {
  const id = byName.get(mon);
  if (id !== dexNo) { dexMismatch += 1; console.log(`   ✗ ${mon}：表 #${dexNo}，图鉴 #${id ?? "缺"}`); }
}
check(dexMismatch === 0, `攻略表 ${GUIDE.length} 行图鉴编号全部对得上（不符 ${dexMismatch} 条）`);

// 攻略表 → DATA.mega：逐行都要有对应石头（喷火龙两块，同名行出现两次）
const baseNameOf = (gem) => speciesOf(gem.base)?.n || "";
const gemCountByBase = new Map();
for (const gem of gems) gemCountByBase.set(baseNameOf(gem), (gemCountByBase.get(baseNameOf(gem)) || 0) + 1);
const guideCountByBase = new Map();
for (const [mon] of GUIDE) guideCountByBase.set(mon, (guideCountByBase.get(mon) || 0) + 1);
const guideDiff = [...new Set([...gemCountByBase.keys(), ...guideCountByBase.keys()])]
  .filter((name) => gemCountByBase.get(name) !== guideCountByBase.get(name))
  .map((name) => `${name}（表 ${guideCountByBase.get(name) || 0} / 数据 ${gemCountByBase.get(name) || 0}）`);
check(guideDiff.length === 0, `攻略表与石头数据的「宝可梦 → 石头数」一致${guideDiff.length ? `：${guideDiff.join("、")}` : ""}`);

console.log("── 没石头的 mega 形态 ──");
const gemMegaIds = new Set(gems.map((gem) => gem.mega));
const allMegaForms = Object.entries(DATA.species || {})
  .filter(([, value]) => /\((?:超级|Méga|Primo)/.test(value.n))
  .map(([id]) => Number(id));
const missing = allMegaForms.filter((id) => !gemMegaIds.has(id)).sort((a, b) => a - b);
console.log(`   图鉴里共 ${allMegaForms.length} 个 mega 形态，其中 ${missing.length} 个没有石头：${missing.map((id) => speciesOf(id)?.n || id).join("、")}`);
check(missing.length === legendForms.length && missing.every((id) => legendForms.some((form) => form.id === id)),
  `legendForms 与「有形态没石头」的 ${missing.length} 个形态一一对应`);
check(legendForms.every((form) => Number.isFinite(form.base) && speciesOf(form.base)), "legendForms 的基础物种都查得到");

console.log("── 其它字段 ──");
check(Number.isFinite(mega.shinyFirst) && mega.shinyFirst > 0 && mega.shinyFirst < 1, `异色优先概率 shinyFirst=${mega.shinyFirst}`);
check(mega.opalTier === 4, `蛋白石档位 opalTier=${mega.opalTier}（地下宝石第 5 档，key 形如 "{type}:4"）`);

console.log("");
if (fails.length) {
  console.error(`✗ ${fails.length} 条不通过：\n  - ${fails.join("\n  - ")}`);
  process.exit(1);
}
console.log(`✓ 全部通过（石头 ${gems.length} 块 / 来源 ${EXPECTED_KINDS.length} 类 / legendForms ${legendForms.length} 个）`);
