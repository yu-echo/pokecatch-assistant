import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");
const dist = fs.readFileSync(path.join(root, "dist/pokecatch-assistant.user.js"), "utf8");

function block(startMarker, endMarker) {
  const start = template.indexOf(startMarker);
  assert.ok(start > 0, `${startMarker} not found`);
  const end = template.indexOf(endMarker, start + 1);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return template.slice(start, end);
}

// 整个超级进化模块：从分节注释到「攻略阵容」之前，全是纯计算 + 拼 HTML。
const MEGA = block("  // ── 超级进化（只读）", "  // ── 攻略阵容");

const dataMarker = "const DATA = ";
const dataStart = dist.indexOf(dataMarker) + dataMarker.length;
const DATA = JSON.parse(dist.slice(dataStart, dist.indexOf(";", dataStart)));

function loadMega(save, world = {}) {
  const source = `
    const DATA = DATA_ARG;
    const language = () => "zh";
    const t = (key) => key;
    const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const species = (id) => DATA.species[String(id)] || null;
    const undergroundRank = (mon) => Math.min(DATA.rankMax, Math.max(0, Math.floor(Number(mon?. rank) || 0)));
    const regionChampionDone = (s, region) => (s?.adv?.badges || []).includes(region === "kalos" ? "kalos-champion" : "x");
    const pokemonHomeRegion = (mon) => mon?.reg === "kanto2" ? "johto" : (["kanto","johto","hoenn","sinnoh","unova","kalos"].includes(mon?.reg) ? mon.reg : "kanto");
    const readSave = () => SAVE_ARG;
    ${MEGA}
    return {
      megaStoneState, megaBlockedReason, megaBaseId, megaOwnedMons,
      megaSourceStatus, megaGemReport, megaPanelHtml, megaWhenLabel, megaPlaceLabel,
      megaDropPredictions, megaRaidRotation, megaDropModel, megaHash, megaRoll, megaWeatherChance,
      megaBossSlotOpen, megaPredictSpot, megaPredictChapter,
      megaDropFacts, megaFilterOf, megaFilterMatch, megaDistBucket, megaDropCardHtml,
      megaGiftCardHtml, megaFingerprintReport, megaFingerprintHtml, megaBi, megaRegionName,
    };
  `;
  const factory = new Function("DATA_ARG", "SAVE_ARG", source);
  return factory(DATA, save);
}

const gemOf = (key) => DATA.mega.gems.find((gem) => gem.key === key);

const baseSave = (extra = {}) => ({
  adv: { unlocked: 101, badges: ["kalos-champion"] },
  mons: [],
  mega: { g: {}, s: {} },
  ...extra,
});

test("the extracted data covers all 42 gems and every one has a source", () => {
  assert.equal(DATA.mega.gems.length, 42);
  for (const gem of DATA.mega.gems) {
    assert.ok(gem.sources.length > 0, `${gem.key} has no source`);
    assert.ok(gem.name && gem.name !== gem.key, `${gem.key} has no translated name`);
    assert.ok(Number.isInteger(gem.base), `${gem.key} has no base species`);
  }
  // 10 类来源都应该在（story = 剧情赠礼：巴尔法姆香殿 / 冠军之路 / 精练之塔）
  const kinds = new Set(DATA.mega.gems.flatMap((gem) => gem.sources.map((source) => source.kind)));
  const sortedKinds = [...kinds].sort();
  assert.deepEqual(
    sortedKinds,
    ["chapter", "drop", "geode", "lab", "nurse", "pension-egg", "pusher", "rank", "spot", "story", "tower"],
  );
  // 剧情赠礼三颗：路卡利欧 / 大嘴娃 / 班基拉斯
  const story = DATA.mega.gems.filter((gem) => gem.sources.some((source) => source.kind === "story"));
  assert.deepEqual(story.map((gem) => gem.key).sort(), ["lucarionite", "mawilite", "tyranitarite"]);
  for (const gem of story) {
    const gift = gem.sources.find((source) => source.kind === "story");
    assert.ok(Number.isInteger(gift.chapterIndex) && gift.chapterIndex > 0, `${gem.key} story chapter`);
    assert.ok(gift.chapter && gift.place && gift.gift, `${gem.key} story fields`);
    assert.equal(DATA.chapters[gift.chapterIndex].name, gift.chapter, `${gem.key} story chapterIndex matches`);
    assert.equal(DATA.chapters[gift.chapterIndex].region, "kalos");
  }
  // 8 个传说 mega 没有石头
  assert.equal(DATA.mega.legendForms.length, 8);
  assert.equal(DATA.mega.shinyFirst, 0.1);
  assert.equal(DATA.mega.opalTier, 4);
});

test("chapter gems point at a real chapter index in the right region", () => {
  for (const gem of DATA.mega.gems) {
    for (const source of gem.sources.filter((item) => item.kind === "chapter")) {
      assert.ok(source.chapterIndex >= 0, `${gem.key} chapter index not resolved`);
      assert.equal(DATA.chapters[source.chapterIndex].region, source.region, `${gem.key} region mismatch`);
      assert.equal(DATA.chapters[source.chapterIndex].name, source.chapter, `${gem.key} chapter name mismatch`);
    }
  }
  // 路卡利欧那颗是固定异色 + 100% 掉
  const luca = gemOf("lucarionite").sources.find((item) => item.kind === "chapter");
  assert.equal(luca.shiny, true);
  assert.equal(luca.rate, 1);
});

test("gem stock is read from save.mega.g / save.mega.s and nothing else", () => {
  const save = baseSave({ mega: { g: { venusaurite: [2, 1] }, s: { venusaurite: [0, 3] } } });
  const api = loadMega(save);
  assert.deepEqual(api.megaStoneState(save, "venusaurite", false), { ready: 2, used: 1, found: true });
  assert.deepEqual(api.megaStoneState(save, "venusaurite", true), { ready: 0, used: 3, found: true });
  assert.deepEqual(api.megaStoneState(save, "gengarite", false), { ready: 0, used: 0, found: false });
  // 存档里没有 mega 字段也不能炸
  assert.deepEqual(api.megaStoneState({}, "venusaurite", false), { ready: 0, used: 0, found: false });
  assert.deepEqual(api.megaStoneState(null, "venusaurite", true), { ready: 0, used: 0, found: false });
  // 脏数据（不是数组 / 负数 / 小数）一律夹到 0，小数往下取整
  const dirty = baseSave({ mega: { g: { venusaurite: "nope" }, s: { venusaurite: [-4, 2.7] } } });
  assert.deepEqual(api.megaStoneState(dirty, "venusaurite", false), { ready: 0, used: 0, found: false });
  assert.deepEqual(api.megaStoneState(dirty, "venusaurite", true), { ready: 0, used: 2, found: true });
});

test("a ranked-up Pokémon CANNOT mega evolve until the rank is undone", () => {
  // 判定函数里有一条显式的 `if (mon.rank > 0) return "Un Pokémon ranké ne peut pas méga-évoluer."`
  // 后面 `evoBlocked({...mon, rank:0}, mega)` 抹 rank 只是为了不重复报同一个原因 —— 拦截在它前面。
  // 地下强化和 mega 互斥，想 mega 得先退星。
  const mon = { uid: "u1", id: 3, level: 100, rank: 5, reg: "kanto" };
  const api = loadMega(baseSave({ mons: [mon] }));
  assert.equal(api.megaBlockedReason(baseSave({ mons: [mon] }), mon), "ranked");
  const unranked = { ...mon, rank: 0 };
  assert.equal(api.megaBlockedReason(baseSave({ mons: [unranked] }), unranked), "");
  // 就算被别的原因拦着，rank 也在前面那条之前不会被吞掉 —— 培育屋优先
  assert.equal(
    api.megaBlockedReason(baseSave({ mons: [mon], pension: { mons: [{ mon }] } }), mon),
    "pension",
  );
});

test("the four real blockers are recognised", () => {
  const mon = { uid: "u1", id: 3, level: 100, reg: "kanto" };
  const api = loadMega(baseSave());
  assert.equal(api.megaBlockedReason(baseSave(), mon), "");
  assert.equal(api.megaBlockedReason(baseSave(), null), "missing");
  assert.equal(
    api.megaBlockedReason(baseSave({ pension: { mons: [{ mon }] } }), mon),
    "pension",
  );
  assert.equal(
    api.megaBlockedReason(baseSave({ under: { slots: [{ mons: [mon] }] } }), mon),
    "expedition",
  );
  assert.equal(api.megaBlockedReason(baseSave({ tradeOut: { mon } }), mon), "trade");
  assert.equal(api.megaBlockedReason(baseSave({ tradeIn: { mon } }), mon), "trade");
  assert.equal(api.megaBlockedReason(baseSave({ mktOut: [{ mon }] }), mon), "trade");
  // 跨地区：link 模式下个体得跟 link.to 同侧
  assert.equal(
    api.megaBlockedReason(baseSave({ link: { to: "kalos", side: "from" } }), mon),
    "region",
  );
  assert.equal(
    api.megaBlockedReason(baseSave({ link: { to: "kanto", side: "from" } }), mon),
    "",
  );
  // 别的 uid 不算
  const other = { uid: "u2", id: 3, level: 100, reg: "kanto" };
  assert.equal(api.megaBlockedReason(baseSave({ pension: { mons: [{ mon: other }] } }), mon), "");
});

test("owned mons span box, daycare, expeditions and trades without duplicates", () => {
  const box = { uid: "a", id: 3, level: 50 };
  const daycare = { uid: "b", id: 3, level: 20 };
  const expo = { uid: "c", id: 3, level: 30 };
  const trade = { uid: "d", id: 3, level: 40 };
  const save = baseSave({
    mons: [box, box],
    pension: { mons: [{ mon: daycare }] },
    under: { slots: [{ mons: [expo] }] },
    tradeOut: { mon: trade },
  });
  const api = loadMega(save);
  const uids = api.megaOwnedMons(save).map((mon) => String(mon.uid)).sort();
  assert.deepEqual(uids, ["a", "b", "c", "d"]);
});

test("a ready gem plus a usable Pokémon reads as 'can mega now'", () => {
  const mon = { uid: "u1", id: 3, level: 100, reg: "kanto" };
  const save = baseSave({ mons: [mon], mega: { g: { venusaurite: [1, 0] }, s: {} } });
  const api = loadMega(save);
  const report = api.megaGemReport(save, gemOf("venusaurite"), api.megaOwnedMons(save));
  assert.equal(report.baseId, 3);
  assert.equal(report.rows[0].state, "ready");
  assert.equal(report.rows[0].usable.length, 1);
  // 异色那一行什么都没有
  assert.equal(report.rows[1].state, "none");
});

test("a shiny gem never matches a normal Pokémon and vice versa", () => {
  const normal = { uid: "u1", id: 3, level: 100, reg: "kanto", shiny: false };
  const shiny = { uid: "u2", id: 3, level: 100, reg: "kanto", shiny: true };
  const save = baseSave({ mons: [normal, shiny], mega: { g: {}, s: { venusaurite: [1, 0] } } });
  const api = loadMega(save);
  const report = api.megaGemReport(save, gemOf("venusaurite"), api.megaOwnedMons(save));
  assert.equal(report.rows[0].state, "need-gem", "normal row has no gem");
  assert.equal(report.rows[1].state, "ready", "shiny row has the gem and a shiny Pokémon");
  assert.deepEqual(report.rows[1].usable.map((item) => String(item.mon.uid)), ["u2"]);
});

test("a gem with only blocked Pokémon is reported as blocked, not ready", () => {
  const mon = { uid: "u1", id: 3, level: 100, reg: "kanto" };
  const save = baseSave({
    mons: [],
    pension: { mons: [{ mon }] },
    mega: { g: { venusaurite: [1, 0] }, s: {} },
  });
  const api = loadMega(save);
  const report = api.megaGemReport(save, gemOf("venusaurite"), api.megaOwnedMons(save));
  assert.equal(report.rows[0].state, "blocked");
  assert.equal(report.rows[0].candidates[0].blocked, "pension");
});

test("a blocked Pokémon reads as blocked even when the gem is still missing", () => {
  // 石头还没到手、个体又在探险队 —— 报「缺石头」会误导人先去刷石头，
  // 刷到了照样 mega 不了。状态必须先说「被拦」。
  const mon = { uid: "u1", id: 3, level: 100, reg: "kanto" };
  const save = baseSave({ mons: [], under: { slots: [{ mons: [mon] }] } });
  const api = loadMega(save);
  const report = api.megaGemReport(save, gemOf("venusaurite"), api.megaOwnedMons(save));
  assert.equal(report.rows[0].state, "blocked");
  assert.equal(report.rows[0].stone.ready, 0);
});

test("the wording never claims 'can mega' when the gem is missing", () => {
  const mon = { uid: "u1", id: 3, level: 100, reg: "kanto" };
  const save = baseSave({ mons: [mon] });
  const api = loadMega(save);
  const html = api.megaPanelHtml(save);
  assert.match(html, /megaHasMon/, "no gem → the 'you have this one' wording");
  assert.equal(/megaCanUse/.test(html), false, "must not say 'can mega' without a gem");
  const withGem = baseSave({ mons: [mon], mega: { g: { venusaurite: [1, 0] }, s: {} } });
  assert.match(api.megaPanelHtml(withGem), /megaCanUse/);
});

test("a gem with no Pokémon at all is told apart from a missing gem", () => {
  const save = baseSave({ mega: { g: { venusaurite: [1, 0] }, s: {} } });
  const api = loadMega(save);
  const report = api.megaGemReport(save, gemOf("venusaurite"), api.megaOwnedMons(save));
  assert.equal(report.rows[0].state, "no-mon");
});

test("a Pokémon already in mega form is not offered as a candidate", () => {
  // mega 形态的 id 是 70031，base 是 3 —— 已经在 mega 形态的个体不能再 mega 一次。
  const megas = { uid: "u1", id: 70031, level: 100, reg: "kanto" };
  const save = baseSave({ mons: [megas], mega: { g: { venusaurite: [0, 1] }, s: {} } });
  const api = loadMega(save);
  const report = api.megaGemReport(save, gemOf("venusaurite"), api.megaOwnedMons(save));
  assert.equal(report.rows[0].state, "used");
  assert.equal(report.rows[0].candidates.length, 0, "the mega form itself is not a candidate");
  assert.equal(report.rows[0].megas.length, 1);
});

test("a Pokémon with the gem but no stone yet is 'need-gem' and lists its sources", () => {
  const mon = { uid: "u1", id: 3, level: 100, reg: "kanto" };
  const save = baseSave({ mons: [mon] });
  const api = loadMega(save);
  const report = api.megaGemReport(save, gemOf("venusaurite"), api.megaOwnedMons(save));
  assert.equal(report.rows[0].state, "need-gem");
  // 妙蛙花有两处来源：野外掉落 + 实验室默认赠礼
  assert.deepEqual(report.sources.map((item) => item.source.kind), ["drop", "lab"]);
  assert.equal(report.sources[0].status.ready, true);
});

test("chapter sources stay locked until the chapter is unlocked", () => {
  const api = loadMega(baseSave());
  const pidgeot = gemOf("pidgeotite").sources.find((item) => item.kind === "chapter");
  assert.equal(pidgeot.chapterIndex, 0);
  const locked = baseSave({ adv: { unlocked: -1, badges: [] } });
  assert.equal(api.megaSourceStatus(locked, gemOf("pidgeotite"), pidgeot).ready, false);
  const open = baseSave({ adv: { unlocked: 0, badges: [] } });
  assert.equal(api.megaSourceStatus(open, gemOf("pidgeotite"), pidgeot).ready, true);
});

test("rank / tower / nurse / geode / lab sources report real progress", () => {
  const api = loadMega(baseSave());
  const rank = gemOf("gardevoirite").sources.find((item) => item.kind === "rank");
  assert.equal(api.megaSourceStatus(baseSave({ mons: [{ uid: "a", id: 282, rank: 3 }] }), gemOf("gardevoirite"), rank).ready, false);
  assert.equal(api.megaSourceStatus(baseSave({ mons: [{ uid: "a", id: 282, rank: 5 }] }), gemOf("gardevoirite"), rank).ready, true);

  const tower = gemOf("metagrossite").sources.find((item) => item.kind === "tower");
  assert.equal(api.megaSourceStatus(baseSave({ tower: { top: 100 } }), gemOf("metagrossite"), tower).ready, false);
  assert.equal(api.megaSourceStatus(baseSave({ tower: { top: 165 } }), gemOf("metagrossite"), tower).ready, true);
  // best.floor 也算（游戏里 top = max(top, best.floor)）
  assert.equal(api.megaSourceStatus(baseSave({ tower: { best: { floor: 170 } } }), gemOf("metagrossite"), tower).ready, true);

  const nurse = gemOf("audinite").sources.find((item) => item.kind === "nurse");
  assert.equal(nurse.need, 25);
  assert.equal(api.megaSourceStatus(baseSave({ mega: { g: {}, s: {}, au: [24, 0] } }), gemOf("audinite"), nurse).ready, false);
  assert.equal(api.megaSourceStatus(baseSave({ mega: { g: {}, s: {}, au: [25, 0] } }), gemOf("audinite"), nurse).ready, true);

  const geode = gemOf("aerodactylite").sources.find((item) => item.kind === "geode");
  assert.equal(api.megaSourceStatus(baseSave({ under: { geodes: [0, 0, 0, 0, 0] } }), gemOf("aerodactylite"), geode).ready, false);
  assert.equal(api.megaSourceStatus(baseSave({ under: { geodes: [0, 0, 0, 0, 2] } }), gemOf("aerodactylite"), geode).ready, true);

  const lab = gemOf("charizardite-x").sources.find((item) => item.kind === "lab");
  // 实验室赠礼：`gifts["starter-kanto-kalos"]` 存的是初始宝可梦的**图鉴号**，不是次数。
  assert.equal(lab.starter, 4);
  assert.equal(lab.group.join(","), "charizardite-x,charizardite-y");
  assert.equal(lab.cap, 1);
  assert.equal(api.megaSourceStatus(baseSave(), gemOf("charizardite-x"), lab).ready, false);
  assert.equal(
    api.megaSourceStatus(
      baseSave({ adv: { unlocked: 101, badges: ["kalos-champion"], gifts: { "starter-kanto-kalos": 4 } } }),
      gemOf("charizardite-x"),
      lab,
    ).ready,
    true,
  );
  // 初始不是小火龙 → 这条来源不算
  assert.equal(
    api.megaSourceStatus(
      baseSave({ adv: { unlocked: 101, badges: ["kalos-champion"], gifts: { "starter-kanto-kalos": 7 } } }),
      gemOf("charizardite-x"),
      lab,
    ).ready,
    false,
  );
  // 领过了就不再算
  assert.equal(
    api.megaSourceStatus(
      baseSave({
        adv: { unlocked: 101, badges: ["kalos-champion"], gifts: { "gem-kanto-kalos": true, "starter-kanto-kalos": 4 } },
      }),
      gemOf("charizardite-x"),
      lab,
    ).ready,
    false,
  );
  // 默认支（妙蛙种子）和 7 号支（杰尼龟）各有一颗
  const venusaurLab = gemOf("venusaurite").sources.find((item) => item.kind === "lab");
  const blastoiseLab = gemOf("blastoisinite").sources.find((item) => item.kind === "lab");
  assert.equal(venusaurLab.starter, undefined, "默认支不带 starter");
  assert.equal(blastoiseLab.starter, 7);
  assert.equal(
    api.megaSourceStatus(baseSave({ adv: { gifts: { "starter-kanto-kalos": 1 } } }), gemOf("venusaurite"), venusaurLab).ready,
    true,
  );
  assert.equal(
    api.megaSourceStatus(baseSave({ adv: { gifts: { "starter-kanto-kalos": 4 } } }), gemOf("venusaurite"), venusaurLab).ready,
    false,
  );
  assert.equal(
    api.megaSourceStatus(baseSave({ adv: { gifts: { "starter-kanto-kalos": 7 } } }), gemOf("blastoisinite"), blastoiseLab).ready,
    true,
  );
});

test("a spot gem waiting to be picked up says so", () => {
  const api = loadMega(baseSave());
  const spot = gemOf("gengarite").sources.find((item) => item.kind === "spot");
  assert.equal(spot.gap, 15);
  assert.equal(spot.rate, 0.01);
  assert.deepEqual(spot.team, [94]);
  const waiting = baseSave({ mega: { g: {}, s: {}, wait: { gengarite: 0 } } });
  assert.match(api.megaSourceStatus(waiting, gemOf("gengarite"), spot).text, /等着/);
  const idle = baseSave({ mega: { g: {}, s: {}, q: { gengarite: 7 } } });
  assert.match(api.megaSourceStatus(idle, gemOf("gengarite"), spot).text, /已掷 7 次/);
});

test("the panel renders opals and the eight gem-less megas", () => {
  const save = baseSave({
    mons: [{ uid: "u1", id: 3, level: 100, reg: "kanto" }],
    mega: { g: { venusaurite: [1, 0] }, s: {} },
    under: { gems: { "psychic:4": 3, "fire:4": 1, "fire:3": 99 } },
  });
  const api = loadMega(save);
  const html = api.megaPanelHtml(save);
  assert.match(html, /妙蛙花/);
  assert.match(html, /megaStateReady/);
  // 蛋白石只数第 5 档（":4"），":3" 不算
  assert.match(html, /psychic ×3/);
  assert.match(html, /fire ×1/);
  assert.equal(/fire ×99/.test(html), false);
  // 8 个没石头的 mega 都列出来
  assert.match(html, /megaNoStone/);
  assert.equal((html.match(/megaNoStone/g) || []).length, 8);
});

test("the panel says so when the Kalos League is not cleared", () => {
  const api = loadMega(baseSave({ adv: { unlocked: 101, badges: [] } }));
  assert.match(api.megaPanelHtml(baseSave({ adv: { unlocked: 101, badges: [] } })), /megaKalosLocked/);
  assert.match(api.megaPanelHtml(baseSave()), /megaKalosDone/);
});

test("the mega module never writes, clicks, or calls the game's Mega API", () => {
  assert.equal(/localStorage\.setItem|writeSave|save\.\w+\s*=/.test(MEGA), false, "must stay read-only");
  assert.equal(/\.click\(\)/.test(MEGA), false, "the single-click invariant covers the whole file");
  assert.equal(/a\.Mega|Mega\.(evolve|unmega|give|refund)/.test(MEGA), false, "no game API calls");
  assert.equal(/pacedClick|querySelector/.test(MEGA), false, "no DOM interaction at all");
});

test("the mega tab is wired into the panel and both languages have its labels", () => {
  assert.ok(template.includes('["mega",t("megaTab")]'));
  assert.ok(template.includes('data-tabpanel="mega"'));
  assert.ok(template.includes('const allowed = new Set(["push", "collect", "training", "berries", "pension", "underground", "mega", "casino", "raid", "diagnostics"])'));
  assert.ok(template.includes('if (tab === "mega") renderMegaPanel();'));
  assert.ok(template.includes('if (settings.activeTab === "mega") renderMegaPanel();'));
  assert.ok(template.includes('megaTab: "超级进化"'));
  assert.ok(template.includes('megaTab: "Mega"'));
  const zh = template.slice(template.indexOf("const TEXT = {"), template.indexOf("  en: {"));
  const en = template.slice(template.indexOf("  en: {"));
  const keys = [
    "megaTab", "megaTitle", "megaNote", "megaKalosDone", "megaKalosLocked", "megaStateReady",
    "megaStateBlocked", "megaStateNeedGem", "megaStateNoMon", "megaStateUsed", "megaShiny",
    "megaStock", "megaCanUse", "megaHasMon", "megaAlready", "megaEmpty", "megaNoSave", "megaNoStone",
    "megaOpalTitle", "megaOpalNote", "megaNoOpal", "megaLegendTitle", "megaLegendNote",
    "megaDropTitle", "megaDropNote", "megaDropEmpty", "megaDropLeft", "megaDropShinyLeft",
    "megaDropNextNormal", "megaDropNextShiny", "megaDropOther", "megaDropFar",
    "megaDropPendingWait", "megaDropPendingSpot", "megaDropCool", "megaDropKindWild",
    "megaDropKindChapter", "megaDropKindSpot", "megaDropKindGeode",
    "megaRaidTitle", "megaRaidNote", "megaRaidNow", "megaRaidUpcoming", "megaRaidUntil",
    "megaRaidStarts", "megaRaidWeather", "megaRaidToday", "megaRaidEmpty", "megaRaidHidden",
  ];
  for (const key of keys) {
    assert.ok(zh.includes(`${key}: `), `zh missing ${key}`);
    assert.ok(en.includes(`${key}: `), `en missing ${key}`);
  }
});

test("place names and weather labels are translated for the Chinese panel", () => {
  const api = loadMega(baseSave());
  assert.equal(api.megaPlaceLabel("Forêt de Jade"), "常青森林");
  assert.equal(api.megaPlaceLabel("Route 12-13"), "12-13号道路");
  assert.equal(api.megaPlaceLabel("未知地点"), "未知地点");
  assert.equal(api.megaWhenLabel("rain"), "下雨");
  assert.equal(api.megaWhenLabel("blizzard"), "暴风雪");
  assert.equal(api.megaWhenLabel("weird"), "weird");
});

// ── 超级石掉落预测（照游戏 784c82c0ab 的 rolled 标签 / 通道号 / 保底公式） ──────────
const dropSave = (extra = {}) => ({
  trainer: { since: 1700000000000, id: "u42" },
  adv: { unlocked: 101, badges: ["kalos-champion"] },
  stats: { battles: 0 },
  mega: { g: {}, s: {}, n: {}, q: {}, qb: {}, qd: {}, r: {}, dry: {}, wait: {}, spot: null },
  under: { opened: [0, 0, 0, 0, 0] },
  ...extra,
});
const predictOf = (save, key) => loadMega(save).megaDropPredictions(save).find((item) => item.key === key);

test("wild drops scan gem:<tag> channels 0/1/2 from save.mega.n and pick inside the shared pool", () => {
  const save = dropSave({ mega: { ...dropSave().mega, n: { charizardite: 7 } } });
  const api = loadMega(save);
  // 喷火龙 X/Y 同池：同一串掷点，按掷点顺序各自拿第一颗
  const seeds = [];
  for (let offset = 0; offset < 6000 && seeds.length < 2; offset += 1) {
    const k = 7 + offset;
    if (api.megaRoll(save, "gem:charizardite", k, 0) < 0.01) seeds.push({ k, offset: offset + 1 });
  }
  assert.ok(seeds.length >= 1, "fixture should hit at least once");
  const x = predictOf(save, "charizardite-x");
  const y = predictOf(save, "charizardite-y");
  assert.equal(x.kind, "wild");
  assert.equal(x.unit, 0);
  assert.ok([x.left, y.left].includes(seeds[0].offset), "first hit goes to one of the two stones");
  assert.equal(Math.min(x.left, y.left), seeds[0].offset);
  assert.ok(x.left !== y.left, "the shared pool never gives the same counter to both");
  // 首颗普通之后，同池那颗必须再掷到异色才有 shinyLeft
  for (const item of [x, y]) {
    if (item.shiny === false) assert.ok(item.shinyLeft > item.left, `${item.key} shinyLeft after first normal`);
  }
});

test("geode (geode4) uses channels 20/21/22 and under.opened[4] as the seed", () => {
  const save = dropSave({ mega: { ...dropSave().mega }, under: { opened: [0, 0, 0, 0, 55] } });
  const api = loadMega(save);
  const geode = api.megaDropModel().geodes.map((entry) => entry.gem.key);
  assert.deepEqual(geode.sort(), ["aerodactylite", "sablenite", "steelixite"]);
  // 通道 20 的首个命中：与 ch0 的扫描结果不同（fixture 已选 opened[4]=55）
  let firstAt = null;
  let wrongChannel = null;
  for (let offset = 0; offset < 200; offset += 1) {
    if (firstAt == null && api.megaRoll(save, "geode4", 55 + offset, 20) < 0.1) firstAt = offset + 1;
    if (wrongChannel == null && api.megaRoll(save, "geode4", 55 + offset, 0) < 0.1) wrongChannel = offset + 1;
  }
  assert.ok(firstAt > 0);
  const list = api.megaDropPredictions(save).filter((item) => item.kind === "geode");
  assert.equal(Math.min(...list.map((item) => item.left)), firstAt, "first geode drop lands on the ch20 roll");
  if (wrongChannel !== firstAt) assert.ok(list.every((item) => item.left >= firstAt));
});

test("chapter boss uses mraid:<key> ch0 (shiny roll) and ch1 (drop roll) with the 0.03 base", () => {
  const save = dropSave();
  const api = loadMega(save);
  const item = api.megaDropPredictions(save).find((entry) => entry.key === "manectite");
  const key = "manectite";
  let firstDrop = null;
  for (let offset = 0; offset < 6000 && firstDrop == null; offset += 1) {
    if (api.megaRoll(save, "mraid:" + key, offset, 1) < 0.03) firstDrop = offset + 1;
  }
  assert.equal(item.kind, "chapter");
  assert.equal(item.left, firstDrop);
  const bossShiny = api.megaRoll(save, "mraid:" + key, firstDrop - 1, 0) < 0.1;
  assert.equal(item.shiny, bossShiny);
});

test("pity raises the drop chance only after the dry counter passes FROM", () => {
  const api = loadMega(dropSave());
  const key = "manectite";
  // 找一个首颗掷点落在 [0.03, 0.365) 的 trainer 种子：无保底（dry=0）掉不出来，dry=100 时 chance=0.365 一颗就出
  let seed = null;
  for (let id = 1; id < 4000 && !seed; id += 1) {
    const save = dropSave({ trainer: { since: 1700000000000, id: "s" + id } });
    const roll1 = api.megaRoll(save, "mraid:" + key, 0, 1);
    if (roll1 >= 0.03 && roll1 < 0.365) seed = save;
  }
  assert.ok(seed, "seed search should find a roll inside the pity window");
  const plain = seed.mega;
  seed.mega = { ...plain, r: { [key]: 0 }, dry: { [key]: { n: 100, s: 0 } } };
  const boosted = predictOf(seed, key);
  assert.equal(boosted.left, 1, "chance .365 makes the first boss drop");
  seed.mega = { ...plain, r: { [key]: 0 }, dry: { [key]: { n: 0, s: 0 } } };
  const base = predictOf(seed, key);
  assert.ok(base.left > 1, "chance .03 does not make it drop");
  // 保底只加在「还没到手」的那个成色上：已持异色、dry 只有普通计满 → 首颗仍是保底前 .03
  seed.mega = { ...plain, r: { [key]: 0 }, s: { [key]: [1, 0] }, dry: { [key]: { n: 0, s: 100 } } };
  assert.equal(predictOf(seed, key).left, base.left);
});

test("chapter fixed-rate gem (lucarionite) drops on the first boss and is always shiny", () => {
  const save = dropSave();
  const item = predictOf(save, "lucarionite");
  assert.equal(item.status, "ready");
  assert.equal(item.left, 1);
  assert.equal(item.shiny, true);
  // 已拿到异色 → 隐藏 / 算完成
  const got = dropSave({ mega: { ...dropSave().mega, s: { lucarionite: [1, 0] } } });
  const after = predictOf(got, "lucarionite");
  assert.ok(!after || after.status === "done");
});

test("spot prediction: cooldown, pending wait/spot, and the qd pity default", () => {
  const key = "gengarite";
  // 冷却：battles 100、上次判定 90 → 还差 5 场
  const cooling = dropSave({
    stats: { battles: 100 },
    mega: { ...dropSave().mega, q: { [key]: 0 }, qb: { [key]: 90 } },
  });
  const cool = predictOf(cooling, key);
  assert.equal(cool.kind, "spot");
  assert.equal(cool.unit, 2);
  assert.equal(cool.cool, 5);
  // 冷却结束（差 15 场）→ cool 0
  const free = dropSave({
    stats: { battles: 105 },
    mega: { ...dropSave().mega, q: { [key]: 0 }, qb: { [key]: 90 } },
  });
  assert.equal(predictOf(free, key).cool, 0);
  // 已触发待结算（wait）→ pending
  const waiting = dropSave({
    mega: { ...dropSave().mega, wait: { [key]: 1 } },
  });
  const pending = predictOf(waiting, key);
  assert.equal(pending.status, "pending");
  assert.equal(pending.pending, "wait");
  assert.equal(pending.left, 0);
  assert.equal(pending.shiny, true);
  // 踩到定点还没领（mega.spot）→ pending spot
  const spotted = dropSave({ mega: { ...dropSave().mega, spot: { key, shiny: false, place: "x" } } });
  const spotPending = predictOf(spotted, key);
  assert.equal(spotPending.status, "pending");
  assert.equal(spotPending.pending, "spot");
  // qd 缺省：没持有 → q；持有任一成色 → 0（游戏 we(te) 的缺省分支）
  const api = loadMega(dropSave());
  const fresh = dropSave({ mega: { ...dropSave().mega, q: { [key]: 40 } } });
  const withQ = predictOf(fresh, key);
  const firstHit = (() => {
    let qd = 40;
    for (let offset = 0; offset < 6000; offset += 1) {
      const chance = Math.min(1, 0.01 + Math.max(0, qd + 1 - 30) * 0.005);
      if (api.megaRoll(fresh, "spot:" + key, 40 + offset, 0) < chance) return offset + 1;
      qd += 1;
    }
    return null;
  })();
  assert.equal(withQ.left, firstHit, "qd defaults to q when the stone is not held yet");
  const held = dropSave({ mega: { ...dropSave().mega, g: { [key]: [1, 0] }, q: { [key]: 40 } } });
  const heldHit = (() => {
    let qd = 0;
    for (let offset = 0; offset < 6000; offset += 1) {
      const chance = Math.min(1, 0.01 + Math.max(0, qd + 1 - 30) * 0.005);
      if (api.megaRoll(held, "spot:" + key, 40 + offset, 0) < chance) return offset + 1;
      qd += 1;
    }
    return null;
  })();
  assert.equal(predictOf(held, key).left, heldHit, "qd defaults to 0 once one flavour is held");
});

test("weather slot chance matches the game's FNV roll and the rotation windows line up", () => {
  const api = loadMega(dropSave());
  // 独立算的黄金向量（游戏 WEATHER.B：FNV-1a + 三轮 avalanche）
  assert.equal(api.megaWeatherChance("mraid:slowbronite|480000"), 0.5722324766684324);
  assert.equal(api.megaWeatherChance("mraid:manectite|480000"), 0.04432859946973622);
  assert.equal(api.megaWeatherChance("mraid:abomasite|480123"), 0.5300731419119984);
  assert.equal(api.megaWeatherChance("mraid:lucarionite|479999"), 0.1567509425804019);
  // 480000 时：manectite 开（.0443<.075）、slowbronite 关
  assert.equal(api.megaBossSlotOpen("manectite", 480000, 0.075), true);
  assert.equal(api.megaBossSlotOpen("slowbronite", 480000, 0.075), false);
});

test("raid rotation: open-now entries end in the future, upcoming start inside the hour, shiny stones hidden", () => {
  const save = dropSave();
  const api = loadMega(save);
  const now = Date.UTC(2026, 11, 16, 12, 30, 0);
  const rot = api.megaRaidRotation(save, now);
  assert.equal(rot.items.length, 10);
  assert.equal(rot.hidden, 0);
  let withWindow = 0;
  for (const item of rot.items) {
    assert.ok(Array.isArray(item.windows));
    if (item.windows.length) withWindow += 1;
    for (const w of item.windows) assert.match(w, /^\d\d:\d\d–(\d\d:\d\d|24:00)$/);
    // 当天完全没开窗的（7.5% 的格子，整天全黑很常见）不允许 nowOpen
    if (!item.windows.length) assert.equal(item.nowOpen, false);
  }
  assert.ok(withWindow > 0, "a whole day with no boss window at all would be suspicious");
  for (const cur of rot.current) {
    assert.equal(cur.nowOpen, true);
    assert.ok(cur.endAt > now, `${cur.key} open-now must end after now`);
    assert.ok(cur.remaining.length > 0);
  }
  for (const up of rot.upcoming) {
    assert.ok(up.startAt > now && up.startAt <= now + 3600000, `${up.key} starts within the hour`);
    assert.ok(up.startsIn.length > 0);
  }
  // current 恰好等于「此刻开着的」那批
  const curSlot = Math.floor(now / 3600000);
  assert.deepEqual(
    rot.items.filter((item) => api.megaBossSlotOpen(item.key, curSlot, 0.075)).map((item) => item.key).sort(),
    rot.current.map((item) => item.key).sort(),
  );
  // 已拿异色石的章：隐藏、不出现
  const got = dropSave({ mega: { ...dropSave().mega, s: { slowbronite: [1, 0] } } });
  const rot2 = loadMega(got).megaRaidRotation(got, now);
  assert.equal(rot2.hidden, 1);
  assert.ok(!rot2.items.some((item) => item.key === "slowbronite"));
  assert.equal(rot2.items.length, 9);
});

test("the mega panel renders both new read-only cards", () => {
  const save = dropSave();
  const html = loadMega(save).megaPanelHtml(save);
  assert.ok(html.includes("megaDropTitle"));
  assert.ok(html.includes("megaRaidTitle"));
  // 预测卡片里每个未集齐的石头都有一条
  assert.ok(html.includes("megaDropKindWild"));
  assert.ok(html.includes("megaDropKindChapter"));
});

// ── 面板补齐：筛选 / 地点条件标注 / 剧情赠礼 / 自检指纹 ─────────────────────
const ALL_FILTER = { region: "all", kind: "all", dist: "all", variant: "all", q: "" };
const countIn = (html) => {
  const match = /共 (\d+) 项/.exec(html);
  return match ? Number(match[1]) : NaN;
};
const visibleWith = (api, save, filter) => api.megaDropPredictions(save)
  .filter((item) => item.status !== "done")
  .filter((item) => api.megaFilterMatch(item, filter, api.megaDropFacts(save, item)));

test("drop cards carry filter chips, a name search and an accurate count", () => {
  const save = dropSave();
  const api = loadMega(save);
  const all = api.megaDropPredictions(save).filter((item) => item.status !== "done");
  const html = api.megaDropCardHtml(save, ALL_FILTER);
  assert.ok(html.includes('class="pca-mega-filters"'));
  for (const group of ["region", "kind", "dist", "variant"]) {
    assert.ok(html.includes(`data-mega-filter="${group}"`), `missing ${group} chips`);
  }
  assert.ok(html.includes('id="pca-mega-search"'));
  assert.equal(countIn(html), all.length, "all-filter count matches the uncollected list");

  // 按地区：卡洛斯那批 + 不限地图的野外掉落
  const kalos = { ...ALL_FILTER, region: "kalos" };
  const kalosHtml = api.megaDropCardHtml(save, kalos);
  const expectedKalos = visibleWith(api, save, kalos);
  assert.equal(countIn(kalosHtml), expectedKalos.length);
  assert.ok(expectedKalos.length > 0);
  assert.ok(expectedKalos.every((item) => item.kind === "chapter" || item.gem.sources.some((s) => s.kind === "chapter" && s.region === "kalos") || !item.gem.sources.some((s) => s.kind === "drop" && s.at?.length)));
  assert.ok(kalosHtml.includes('class="pca-chip on" data-mega-filter="region" data-value="kalos"'), "selected chip is highlighted");
  assert.ok(!kalosHtml.includes('class="pca-chip on" data-mega-filter="region" data-value="all"'));

  // 地下晶洞：只有 3 颗 geode
  const underHtml = api.megaDropCardHtml(save, { ...ALL_FILTER, region: "under" });
  assert.equal(countIn(underHtml), 3);
  assert.equal((underHtml.match(/megaDropKindGeode/g) || []).length >= 3, true);

  // 来源 + 远近 + 成色 各筛一次，数目都得跟纯函数对上
  for (const filter of [
    { ...ALL_FILTER, kind: "spot" },
    { ...ALL_FILTER, kind: "wild" },
    { ...ALL_FILTER, dist: "near" },
    { ...ALL_FILTER, dist: "mid" },
    { ...ALL_FILTER, dist: "far" },
    { ...ALL_FILTER, variant: "shiny" },
    { ...ALL_FILTER, variant: "normal" },
    { ...ALL_FILTER, region: "kalos", kind: "spot" },
  ]) {
    const expected = visibleWith(api, save, filter);
    assert.equal(countIn(api.megaDropCardHtml(save, filter)), expected.length, JSON.stringify(filter));
  }

  // 名称搜索：耿鬼 → 只剩耿鬼进化石；搜不到就明说
  const search = api.megaDropCardHtml(save, { ...ALL_FILTER, q: "耿鬼" });
  assert.equal(countIn(search), 1);
  assert.ok(search.includes("耿鬼进化石"));
  assert.ok(!search.includes("妙蛙花进化石"));
  assert.equal(countIn(api.megaDropCardHtml(save, { ...ALL_FILTER, q: "zzz" })), 0);
  assert.ok(api.megaDropCardHtml(save, { ...ALL_FILTER, q: "zzz" }).includes("没有符合条件的石头"));
});

test("every drop row says where, when and what condition is still missing", () => {
  // 只解锁第 0 章：卡洛斯和大多数地点都还没打到
  const save = dropSave({ adv: { unlocked: 0, badges: ["kalos-champion"] } });
  const api = loadMega(save);
  const html = api.megaDropCardHtml(save, ALL_FILTER);
  assert.ok(html.includes("pca-mega-loc"), "location tags rendered");
  assert.match(html, /pca-mega-loc locked/, "unreached chapters are marked locked");
  assert.ok(html.includes("（还没打到）"));
  // 条件：夜晚限定、定点要求队伍、未限定专属地图
  assert.ok(html.includes("限夜晚"));
  assert.ok(html.includes("队伍要有 耿鬼"));
  assert.ok(html.includes("限雾天") || html.includes("限夜里") || html.includes("限"), "weather conditions are spelled out");
  assert.ok(html.includes("未限定专属地图"));
  // 地点名走中文标注
  assert.ok(html.includes("常青森林"));
  assert.ok(html.includes("3号道路"));

  // 没通关卡洛斯联盟：卡片点明解锁条件，每条（非晶洞）再挂一句前置
  const lockedSave = dropSave({ adv: { unlocked: 101, badges: [] } });
  const lockedHtml = loadMega(lockedSave).megaDropCardHtml(lockedSave, ALL_FILTER);
  assert.ok(lockedHtml.includes("要先通关卡洛斯联盟"));
  assert.ok(lockedHtml.includes("还没通关"));
  const clearedHtml = api.megaDropCardHtml(save, ALL_FILTER);
  assert.ok(clearedHtml.includes("已通关"));
  assert.ok(!clearedHtml.includes("要先通关卡洛斯联盟"));
});

test("gift card lists story and lab stones with claim state", () => {
  const locked = dropSave({ adv: { unlocked: 0, badges: [] } });
  let html = loadMega(locked).megaGiftCardHtml(locked);
  assert.ok(html.includes("剧情赠礼提示"));
  assert.ok(html.includes("还没打到"));
  assert.ok(html.includes("精练之塔") && html.includes("串连地洞") && html.includes("冠军之路"));

  const open = dropSave({ adv: { unlocked: 101, badges: ["kalos-champion"] } });
  const api = loadMega(open);
  html = api.megaGiftCardHtml(open);
  assert.ok(html.includes("可领"));
  assert.ok(html.includes("布拉塔诺博士的实验室"));
  // 剧情三颗：领过前是可领，领过之后是已领
  for (const [gem, gift] of [["lucarionite", "gem-lucario"], ["mawilite", "gem-mawile"], ["tyranitarite", "gem-tyranitar"]]) {
    const source = gemOf(gem).sources.find((entry) => entry.kind === "story");
    assert.equal(api.megaSourceStatus(open, gemOf(gem), source).ready, true, `${gem} ready before claiming`);
    const claimed = dropSave({ adv: { unlocked: 101, badges: ["kalos-champion"], gifts: { [gift]: true } } });
    const status = loadMega(claimed).megaSourceStatus(claimed, gemOf(gem), source);
    assert.equal(status.ready, false, `${gem} claimed → not claimable again`);
    assert.match(status.text, /已经领过了/);
    assert.equal(loadMega(locked).megaSourceStatus(locked, gemOf(gem), source).ready, false, `${gem} unreached`);
    assert.match(loadMega(locked).megaSourceStatus(locked, gemOf(gem), source).text, /还没打到/);
  }
  const claimedHtml = api.megaGiftCardHtml(dropSave({ adv: { unlocked: 101, badges: ["kalos-champion"], gifts: { "gem-lucario": true, "gem-kanto-kalos": true } } }));
  assert.ok(claimedHtml.includes("已领"));
  assert.ok(claimedHtml.includes("已经领过了"));
});

test("self-check fingerprint grades build, save fields and the prediction engine", () => {
  const api = loadMega(dropSave());
  const good = api.megaFingerprintReport(dropSave(), DATA.appBuild);
  assert.equal(good.ok, true);
  assert.ok(good.items.length >= 4);
  assert.ok(good.items.every((item) => item.level === "pass"), JSON.stringify(good.items));
  assert.ok(good.items.some((item) => /预测引擎/.test(item.title)));

  const unknown = api.megaFingerprintReport(dropSave(), "unknown");
  assert.equal(unknown.ok, false);
  assert.equal(unknown.items[0].level, "warn");
  const strange = api.megaFingerprintReport(dropSave(), "deadbeef");
  assert.equal(strange.items[0].level, "warn");
  assert.match(strange.items[0].detail, /deadbeef/);

  const bare = api.megaFingerprintReport({}, DATA.appBuild);
  assert.equal(bare.ok, false);
  assert.ok(bare.items.some((item) => item.level === "warn" && /没写入|缺失/.test(item.title)), JSON.stringify(bare.items));
  const noSave = api.megaFingerprintReport(null, DATA.appBuild);
  assert.ok(noSave.items.some((item) => item.level === "fail" && /没读到存档/.test(item.title)), JSON.stringify(noSave.items));

  const html = api.megaFingerprintHtml(dropSave(), DATA.appBuild);
  assert.ok(html.includes("pca-mega-fp"));
  assert.ok(html.includes("pca-fp-item pass"));
  const warnHtml = api.megaFingerprintHtml(dropSave(), "deadbeef");
  assert.ok(warnHtml.includes("pca-fp-item warn"));
});

test("the mega panel wires the start button, filters, gift card and self-check", () => {
  const save = dropSave();
  const html = loadMega(save).megaPanelHtml(save, ALL_FILTER, DATA.appBuild);
  assert.ok(html.includes('data-act="start-mega"'));
  assert.ok(html.includes('data-act="pause"') && html.includes('data-act="stop"'));
  assert.ok(html.includes("pca-mega-filters"));
  assert.ok(html.includes("剧情赠礼提示"));
  assert.ok(html.includes("pca-mega-fp"));
  assert.ok(html.includes("pca-card pca-mega-run"));
  // 没存档也先给控制按钮，再提示没读到存档
  const noSave = loadMega(null).megaPanelHtml(null, ALL_FILTER, DATA.appBuild);
  assert.ok(noSave.includes('data-act="start-mega"'));
  assert.ok(noSave.includes("megaNoSave"));
  // 筛选偏好持久化字段有默认值，坏值会被夹回 all
  assert.ok(template.includes('megaFilter: { region: "all", kind: "all", dist: "all", variant: "all", q: "" }'));
  const api = loadMega(save);
  assert.deepEqual(api.megaFilterOf(), { region: "all", kind: "all", dist: "all", variant: "all", q: "" });
});

test("the panel wiring hooks chip clicks, search input and the start-mega action", () => {
  assert.ok(template.includes('event.target.closest("[data-mega-filter]")'));
  assert.ok(template.includes('settings.megaFilter = { ...megaFilterOf(), [chip.dataset.megaFilter]: chip.dataset.value };'));
  assert.ok(template.includes('event.target.id === "pca-mega-search"'));
  assert.ok(template.includes('settings.megaFilter = { ...megaFilterOf(), q: event.target.value };'));
  assert.ok(template.includes('else if (action === "start-mega") startMode("mega");'));
  assert.ok(template.includes('const typing = active?.id === "pca-mega-search";'));
  assert.ok(template.includes('input.setSelectionRange(caret, caret)'));
  assert.ok(template.includes('else if (runtime.mode === "mega") await megaCollectTick(current);'));
  assert.ok(template.includes('const SESSION_MODES = ["push", "collect", "roaming", "combined", "mega"];'));
  assert.ok(template.includes('startMega: () => startMode("mega")'));
});
