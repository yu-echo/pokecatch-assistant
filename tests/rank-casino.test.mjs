// 升星宝石缺口 + 游戏城 + 宝可方块三块只读面板。
// 沙盒跟 mega-panel 一样：把「超级进化 → 攻略阵容」整段抠出来跑，注入真实 DATA / TEXT。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");
const dist = fs.readFileSync(path.join(root, "dist/pokecatch-assistant.user.js"), "utf8");

const block = (from, to) => {
  const start = template.indexOf(from);
  const end = template.indexOf(to, start + 1);
  assert.ok(start > 0 && end > start, `block not found: ${from}`);
  return template.slice(start, end);
};
const BLOCK = block("  // ── 超级进化（只读）", "  // ── 攻略阵容");

const dataMarker = "const DATA = ";
const dataStart = dist.indexOf(dataMarker) + dataMarker.length;
let depth = 0;
let dataEnd = dataStart;
for (; dataEnd < dist.length; dataEnd += 1) {
  if (dist[dataEnd] === "{") depth += 1;
  else if (dist[dataEnd] === "}") { depth -= 1; if (!depth) { dataEnd += 1; break; } }
}
const DATA = JSON.parse(dist.slice(dataStart, dataEnd));

const textStart = dist.indexOf("const TEXT = ") + "const TEXT = ".length;
const textEnd = dist.lastIndexOf(";", dist.indexOf("const DEFAULT_SETTINGS", textStart));
const TEXT = new Function(`return (${dist.slice(textStart, textEnd)})`)();

function load(save, world = {}) {
  const source = `
    const DATA = DATA_ARG;
    const TEXT = TEXT_ARG;
    const language = () => "zh";
    const t = (key) => TEXT.zh[key] || TEXT.en[key] || key;
    const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const species = (id) => DATA.species[String(id)] || null;
    const undergroundRank = (mon) => Math.min(DATA.rankMax, Math.max(0, Math.floor(Number(mon?.rank) || 0)));
    const regionChampionDone = (s, region) => (s?.adv?.badges || []).includes("kalos-champion");
    const pokemonHomeRegion = (mon) => (["kanto","johto","hoenn","sinnoh","unova","kalos"].includes(mon?.reg) ? mon.reg : "kanto");
    const readSave = () => SAVE_ARG;
    const settings = { rankTarget: 5, rankShowAll: false };
    ${BLOCK}
    return {
      rankNeed, rankFusePool, rankFuseCost, rankPlan, rankWhy, rankPanelHtml, rankKeysOf, rankGemTier,
      casinoReelCounts, casinoTripleChance, casinoPanelHtml, casinoHash,
      tasteEff, tasteFinv, tasteMult, tasteUps, tasteNature, tasteFeed, tasteDraw, tasteValid,
      tasteNextDraw, tastePanelHtml,
    };
  `;
  return new Function("DATA_ARG", "SAVE_ARG", "TEXT_ARG", source)(DATA, save, TEXT);
}

const baseSave = (patch = {}) => ({
  adv: { unlocked: 101, badges: ["kalos-champion"], gifts: {} },
  trainer: { since: "1700000000", id: "abc123" },
  mons: [],
  pension: { mons: [] },
  under: { slots: [], gems: {} },
  mega: { g: {}, s: {} },
  ...patch,
});

// ───────────────────────── 升星 ─────────────────────────

test("rank data is complete and self-consistent", () => {
  assert.equal(DATA.rank.max, 5);
  assert.equal(DATA.rank.maxLevel, 100);
  assert.deepEqual(DATA.rank.fuse, { cost: 3, costMega: 5, top: 2 });
  assert.equal(DATA.rank.price.length, 5);
  // 42 颗石头 + 8 个没石头的传说 mega 都有 key
  for (const gem of DATA.mega.gems) assert.ok(DATA.rank.keys[gem.mega]?.length, `no gem key for ${gem.key}`);
  // supreme 正好是那 8 个没石头的传说 mega —— 蛋白石只给它们升星
  const legendIds = DATA.mega.legendForms.map((form) => form.id).sort((a, b) => a - b);
  assert.deepEqual([...DATA.rank.supreme].sort((a, b) => a - b), legendIds);
  for (const id of DATA.rank.supreme) {
    assert.equal(DATA.rank.tiers[id], 5, `supreme ${id} must be tier 5`);
    for (const key of DATA.rank.keys[id]) assert.match(key, /:4$/, "supreme 用蛋白石档");
  }
  // 42 颗石头的 mega 形态都不是 supreme（升星会被 r0 迁移清零）
  for (const gem of DATA.mega.gems) assert.ok(!DATA.rank.supreme.includes(gem.mega));
});

test("rankNeed sums every step up to the target", () => {
  const api = load(baseSave());
  assert.equal(api.rankNeed(0, 5), 15);
  assert.equal(api.rankNeed(1, 5), 14);
  assert.equal(api.rankNeed(2, 5), 12);
  assert.equal(api.rankNeed(4, 5), 5);
  assert.equal(api.rankNeed(5, 5), 0);
  // 目标星级比现在还低 → 0，不给负数
  assert.equal(api.rankNeed(4, 2), 0);
  // 超过上限的目标被夹住
  assert.equal(api.rankNeed(0, 99), 15);
});

test("gems fuse 3:1 up one tier and stop at the fuse cap", () => {
  const api = load(baseSave());
  // tier 2：直接 1 颗 + tier 1 的 9 颗折 3 颗 = 4
  assert.equal(api.rankFusePool({ "poison:2": 1, "poison:1": 9 }, "poison", 2), 4);
  // tier 0 的 9 颗 → tier 1 的 3 颗 → tier 2 的 1 颗
  assert.equal(api.rankFusePool({ "poison:0": 9 }, "poison", 2), 1);
  // 不够 3 颗就合不了
  assert.equal(api.rankFusePool({ "poison:1": 2 }, "poison", 2), 0);
  // 传说档（tier 3）合不出来，只能靠直接持有
  assert.equal(api.rankFusePool({ "psychic:3": 2, "psychic:2": 30 }, "psychic", 3), 2);
  // 蛋白石（tier 4）同理
  assert.equal(api.rankFusePool({ "psychic:4": 3, "psychic:2": 30 }, "psychic", 4), 3);
  // reserved 扣掉「被别的目标占用的」那部分
  assert.equal(api.rankFusePool({ "poison:2": 4 }, "poison", 2, { "poison:2": 3 }), 1);
  assert.equal(api.rankFusePool({ "poison:1": 9 }, "poison", 2, { "poison:1": 6 }), 1);
});

test("rankWhy follows the game's own order", () => {
  const api = load(baseSave());
  const mon = { uid: "u1", id: 94, level: 100, rank: 0, reg: "kanto" };
  assert.equal(api.rankWhy(baseSave({ mons: [mon] }), mon), "");
  assert.equal(api.rankWhy(baseSave({ mons: [{ ...mon, rank: 5 }] }), { ...mon, rank: 5 }), "max");
  assert.equal(api.rankWhy(baseSave({ pension: { mons: [{ mon }] } }), mon), "not-in-box");
  assert.equal(api.rankWhy(baseSave({ under: { slots: [{ mons: [mon] }] } }), mon), "not-in-box");
  assert.equal(api.rankWhy(baseSave({ tradeOut: { mon } }), mon), "not-in-box");
  assert.equal(api.rankWhy(baseSave({ mons: [{ ...mon, level: 99 }] }), { ...mon, level: 99 }), "level");
  // 有 mega 形态但不是 supreme → 升星会被 r0 迁移清零
  const megaMon = { uid: "u2", id: 70031, level: 100, rank: 0, reg: "kanto" };
  assert.equal(api.rankWhy(baseSave({ mons: [megaMon] }), megaMon), "mega");
  // supreme mega 可以升星
  const supreme = { uid: "u3", id: 71501, level: 100, rank: 0, reg: "kanto" };
  assert.equal(api.rankWhy(baseSave({ mons: [supreme] }), supreme), "");
});

test("rankPlan picks the best attribute route and reports the gap", () => {
  const save = baseSave({ under: { slots: [], gems: { "ghost:2": 4, "poison:2": 1, "poison:1": 9 } } });
  const api = load(save);
  const plan = api.rankPlan(save, { id: 94, rank: 2 }, 5);
  assert.equal(plan.need, 12);
  assert.equal(plan.best.type, "ghost");
  assert.equal(plan.best.pool, 4);
  assert.equal(plan.have, 4);
  assert.equal(plan.missing, 8);
  // 双属性两条路都在
  assert.deepEqual(plan.routes.map((route) => route.type).sort(), ["ghost", "poison"]);
  // 持有量超过需求时缺口为 0，不给负数
  const rich = baseSave({ under: { slots: [], gems: { "ghost:2": 40 } } });
  assert.equal(api.rankPlan(rich, { id: 94, rank: 0 }, 5).missing, 0);
});

test("lower-rank targets get first claim on a shared gem key", () => {
  // 两只都要 ghost:2：★0 那只先用，★3 那只只能用剩下的
  const save = baseSave({
    mons: [
      { uid: "low", id: 94, level: 100, rank: 0, reg: "kanto" },
      { uid: "high", id: 94, level: 100, rank: 3, reg: "kanto" },
    ],
    under: { slots: [], gems: { "ghost:2": 4 } },
  });
  const api = load(save);
  const html = api.rankPanelHtml(save, { target: 5, showAll: true });
  // ★0 要 15 颗、把 4 颗全占了；★3 要 9 颗、只剩 0
  assert.match(html, /要 15 颗 · 有 4 颗 · 缺 11 颗/);
  assert.match(html, /要 9 颗 · 有 0 颗 · 缺 9 颗/);
});

test("the rank panel is read-only", () => {
  // 只看计算部分：渲染函数本身当然要拿 DOM 节点。
  const start = template.indexOf("  // ── 升星宝石缺口（只读）");
  const end = template.indexOf("  function renderRankPanel()");
  const block = template.slice(start, end);
  assert.ok(start > 0 && end > start, "rank block not found");
  assert.ok(!/save\.\w+\s*=/.test(block), "rank block must not write to the save");
  assert.ok(!/\.click\(\)/.test(block), "rank block must not click");
  assert.ok(!/a\.(Underground|Game|Mega)\b/.test(block), "rank block must not call game internals");
  assert.ok(!/document\.(getElementById|querySelector)/.test(block), "rank block must not touch the DOM");
});

test("the casino and taste blocks are read-only too", () => {
  const start = template.indexOf("  // ── 游戏城 + 宝可方块（只读）");
  const end = template.indexOf("  function renderCasinoPanel()");
  const block = template.slice(start, end);
  assert.ok(start > 0 && end > start, "casino block not found");
  assert.ok(!/save\.\w+\s*=/.test(block), "casino block must not write to the save");
  assert.ok(!/\.click\(\)/.test(block), "casino block must not click");
  assert.ok(!/a\.(Underground|Game|Mega|TASTES|Casino)\b/.test(block), "casino block must not call game internals");
  assert.ok(!/document\.(getElementById|querySelector)/.test(block), "casino block must not touch the DOM");
});

// ───────────────────────── 游戏城 ─────────────────────────

test("casino data is complete", () => {
  const casino = DATA.casino;
  assert.equal(Object.keys(casino.symbols).length, 7);
  assert.equal(casino.reels.length, 3);
  assert.equal(casino.reels[0].length, 20);
  assert.deepEqual(casino.mults, [1, 5, 10, 50, 100, 250]);
  assert.equal(casino.lines.length, 5);
  assert.equal(casino.mystery.length, 4);
  assert.equal(casino.milestones.length, 5);
  assert.equal(casino.bet, 2500);
  assert.equal(casino.twoBerry, 2);
  assert.equal(casino.twoKoki, 1);
  assert.ok(casino.houses.length >= 5);
  assert.equal(casino.pusher.coin, 10);
  assert.equal(casino.pusher.sky.every, 100);
  assert.equal(casino.pusher.sky.megaSlot, 2);
  // 每条 reel 上的符号都必须在符号表里
  const known = new Set(Object.keys(casino.symbols));
  for (const reel of casino.reels) for (const symbol of reel) assert.ok(known.has(symbol), `unknown symbol ${symbol}`);
});

test("reel counts and triple odds are derived from the strips", () => {
  const api = load(baseSave());
  const counts = api.casinoReelCounts();
  assert.equal(counts.length, 3);
  for (const row of counts) {
    assert.equal(Object.values(row).reduce((sum, value) => sum + value, 0), 20);
  }
  const chance = api.casinoTripleChance();
  assert.ok(chance.total > 0 && chance.total < 1);
  // 单符号三连概率 = 三条 reel 各自占比的乘积
  const size = DATA.casino.reels[0].length;
  const berry = chance.perSymbol.berry;
  const expected = ((counts[0].berry || 0) / size) * ((counts[1].berry || 0) / size) * ((counts[2].berry || 0) / size);
  assert.ok(Math.abs(berry - expected) < 1e-12);
});

test("the casino panel renders every section", () => {
  const api = load(baseSave());
  const html = api.casinoPanelHtml(baseSave());
  for (const key of ["casinoSlotsTitle", "casinoMultTitle", "casinoMysteryTitle", "casinoPusherTitle", "casinoHousesTitle", "tasteTitle"]) {
    assert.ok(html.includes(TEXT.zh[key]), `missing section ${key}`);
  }
});

// ───────────────────────── 宝可方块 ─────────────────────────

test("taste data is complete", () => {
  const tastes = DATA.tastes;
  assert.deepEqual(tastes.order, ["atk", "def", "spa", "spd", "spe"]);
  assert.equal(tastes.config.MAX, 25);
  assert.equal(tastes.config.CAP, 0.2);
  assert.equal(tastes.config.RAISED, 2);
  assert.equal(Object.keys(tastes.natures).length, 5);
  for (const stat of tastes.order) {
    assert.ok(tastes.items[stat].startsWith("taste-"), `bad item for ${stat}`);
    for (const other of tastes.order) if (other !== stat) assert.ok(tastes.natures[stat][other], `missing nature ${stat}/${other}`);
  }
  assert.equal(tastes.shop.price, 20);
  assert.equal(tastes.shop.mysteryPrice, 150);
});

test("eff / mult follow the game's curve", () => {
  const api = load(baseSave());
  assert.equal(api.tasteEff(0), 0);
  assert.ok(Math.abs(api.tasteEff(25) - 0.2) < 1e-9, "满级 = CAP");
  assert.ok(api.tasteEff(10) > 0 && api.tasteEff(10) < 0.2);
  // 讨厌的那项直接扣 DIS0
  const taste = { h: "atk", up: { spa: 10 }, sw: {}, n: 1 };
  assert.ok(Math.abs(api.tasteMult(taste, "atk") - 0.8) < 1e-9);
  assert.ok(api.tasteMult(taste, "spa") > 1);
  assert.equal(api.tasteMult(taste, "def"), 1);
  assert.equal(api.tasteMult(null, "atk"), 1);
  // finv 是 eff 的反函数
  for (const level of [0, 5, 12, 25]) {
    assert.ok(Math.abs(api.tasteFinv(api.tasteEff(level)) - level) < 1e-6, `finv(eff(${level}))`);
  }
});

test("feed raises a stat and drops the weakest when over the cap", () => {
  const api = load(baseSave());
  // 讨厌的口味喂不进去
  assert.deepEqual(api.tasteFeed({ h: "atk", up: {}, sw: {}, n: 0 }, "atk"), { no: "hate" });
  assert.deepEqual(api.tasteFeed(null, "spa"), { no: "none" });
  assert.deepEqual(api.tasteFeed({ h: "atk", up: {}, sw: {}, n: 0 }, "nope"), { no: "bad" });
  // 正常喂一颗
  const fed = api.tasteFeed({ h: "atk", up: {}, sw: {}, n: 2 }, "spa");
  assert.ok(fed.t, "should feed");
  assert.ok(fed.t.up.spa > 0);
  assert.equal(fed.t.n, 3);
  // 已经在养 2 项，再喂第 3 项 → 顶掉最低的那项
  const busy = api.tasteFeed({ h: "atk", up: { spa: 8, spe: 3 }, sw: {}, n: 1 }, "def");
  assert.equal(busy.reset, "spe");
  assert.ok(busy.t.up.def > 0);
  assert.ok(!(busy.t.up.spe > 0), "the dropped stat must be gone");
});

test("the next Mystery Candy draw is deterministic and reproducible", () => {
  const save = baseSave();
  const api = load(save);
  const mon = { uid: "m5", id: 445, level: 100, reg: "sinnoh", td: 4, taste: { h: "atk", up: { spa: 3.2 }, sw: {}, n: 4 } };
  const first = api.tasteNextDraw(save, mon);
  const second = api.tasteNextDraw(save, mon);
  assert.deepEqual(first, second, "same save must give the same draw");
  assert.notEqual(first.h, mon.taste.h, "the hated flavour is never drawn again");
  assert.ok(DATA.tastes.order.includes(first.up));
  // 换一只 / 换已喂次数 / 换训练师种子，结果都要变
  const other = api.tasteNextDraw(save, { ...mon, uid: "m6" });
  const more = api.tasteNextDraw(save, { ...mon, td: 5 });
  const otherTrainer = api.tasteNextDraw({ ...save, trainer: { since: "1", id: "zzz" } }, mon);
  const draws = new Set([JSON.stringify(first), JSON.stringify(other), JSON.stringify(more), JSON.stringify(otherTrainer)]);
  assert.ok(draws.size > 1, "the draw must depend on uid / fed count / trainer seed");
});

test("tasteValid rejects malformed tastes", () => {
  const api = load(baseSave());
  assert.equal(api.tasteValid({ h: "atk", up: { spa: 3 }, sw: {}, n: 1 }), true);
  assert.equal(api.tasteValid({ h: "nope", up: {}, sw: {}, n: 0 }), false);
  assert.equal(api.tasteValid({ h: "atk", up: { atk: 3 }, sw: {}, n: 0 }), false, "cannot raise the hated stat");
  assert.equal(api.tasteValid({ h: "atk", up: { spa: 3, spe: 2, def: 1 }, sw: {}, n: 0 }), false, "over RAISED");
  assert.equal(api.tasteValid({ h: "atk", up: { spa: 99 }, sw: {}, n: 0 }), false, "over MAX");
  assert.equal(api.tasteValid(null), false);
});

// ───────────────────────── 接线 ─────────────────────────

test("the casino tab is wired in and both languages have every label", () => {
  assert.ok(template.includes('["casino",t("casinoTab")]'));
  assert.ok(template.includes('data-tabpanel="casino"'));
  assert.ok(template.includes('id="pca-casino-body"'));
  assert.ok(template.includes('id="pca-rank-body"'));
  assert.ok(template.includes('"underground", "plan", "mega", "casino", "raid", "diagnostics"'));
  assert.ok(template.includes('if (tab === "casino") renderCasinoPanel();'));
  const keys = ["rankTitle", "rankNote", "rankLevelNote", "rankTarget", "rankShowAll", "rankStockTitle",
    "rankStockNote", "rankNoGems", "rankEmpty", "rankNoSave",
    "casinoTab", "casinoSlotsTitle", "casinoSlotsNote", "casinoLinesNote", "casinoMultTitle",
    "casinoMysteryTitle", "casinoMysteryNote", "casinoPusherTitle", "casinoPusherNote",
    "casinoHousesTitle", "casinoHousesNote", "tasteTitle", "tasteNote", "tasteShopNote", "tasteEmpty"];
  for (const key of keys) {
    assert.ok(TEXT.zh[key], `missing zh label ${key}`);
    assert.ok(TEXT.en[key], `missing en label ${key}`);
  }
  // 默认设置里有升星面板的两项
  assert.match(template, /rankTarget:\s*5/);
  assert.match(template, /rankShowAll:\s*false/);
});
