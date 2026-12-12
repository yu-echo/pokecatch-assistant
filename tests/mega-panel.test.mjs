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
  // 9 类来源都应该在
  const kinds = new Set(DATA.mega.gems.flatMap((gem) => gem.sources.map((source) => source.kind)));
  assert.deepEqual(
    [...kinds].sort(),
    ["chapter", "drop", "geode", "lab", "nurse", "pension-egg", "pusher", "rank", "spot", "tower"],
  );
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
  assert.ok(template.includes('const allowed = new Set(["push", "collect", "training", "team", "berries", "pension", "underground", "plan", "mega", "casino", "raid", "diagnostics"])'));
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
