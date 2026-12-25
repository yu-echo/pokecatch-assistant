import fs from "node:fs";
import os from "node:os";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [, , bundlePath, langPath] = process.argv;
if (!bundlePath || !langPath) {
  throw new Error("usage: node scripts/build.mjs <app-bundle.js> <lang-zh-Hans.js>");
}

async function readBuildSource(inputPath) {
  if (fs.existsSync(inputPath)) return fs.readFileSync(inputPath, "utf8");
  const filename = path.basename(inputPath).replace(/^pokecatch-/, "");
  const cached = path.join(os.tmpdir(), "pokecatch-battle-model", path.basename(inputPath));
  if (fs.existsSync(cached)) return fs.readFileSync(cached, "utf8");
  const response = await fetch(`https://pokecatch-online.pages.dev/bundle/${filename}`);
  if (!response.ok) throw new Error(`failed to download ${filename}: HTTP ${response.status}`);
  return response.text();
}

const bundle = await readBuildSource(bundlePath);
const langSource = await readBuildSource(langPath);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

// 版本号是「YYMMDD.当日序号」，只认 package.json 一处。
// 这里挡住三类漂移：文件头 @version、代码里的 VERSION 常量、package.json 互不相同。
const pkgVersion = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
{
  const headerVersion = template.match(/^\/\/ @version\s+(\S+)\s*$/m)?.[1];
  const constantVersion = template.match(/const VERSION = "([^"]+)"/)?.[1];
  if (!/^\d{6}\.\d+$/.test(pkgVersion)) {
    throw new Error(`package.json 版本 ${pkgVersion} 不是 YYMMDD.N 格式（例：261208.1）`);
  }
  if (headerVersion !== pkgVersion || constantVersion !== pkgVersion) {
    throw new Error(
      `版本号不一致：package.json=${pkgVersion} / @version=${headerVersion} / VERSION=${constantVersion}`,
    );
  }
  // 自动更新源只能是「只放产物的公开仓」；指回上游或钉死 sha 都会让更新静默失效
  const updateUrl = template.match(/^\/\/ @updateURL\s+(\S+)$/m)?.[1];
  if (!updateUrl) throw new Error("模板缺少 @updateURL，Tampermonkey 不会自动更新");
  if (updateUrl.includes("stdAri") || /\/raw\/[0-9a-f]{40}\//.test(updateUrl)) {
    throw new Error(`@updateURL 不可用：${updateUrl}`);
  }
  if (!updateUrl.includes("yu-echo/pokecatch-assistant/main/dist/")) {
    throw new Error(`@updateURL 必须指向本仓库 main 上的 dist：${updateUrl}`);
  }
}

function extractLiteral(marker, open, close) {
  const start = bundle.indexOf(marker);
  if (start < 0) throw new Error(`marker not found: ${marker}`);
  const literalStart = start + marker.length - 1;
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = literalStart; i < bundle.length; i += 1) {
    const char = bundle[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === open) depth += 1;
    else if (char === close && --depth === 0) {
      return bundle.slice(literalStart, i + 1);
    }
  }
  throw new Error(`unterminated literal: ${marker}`);
}

function sliceBalanced(source, literalStart, open, close, label = "") {
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = literalStart; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === open) depth += 1;
    else if (char === close && --depth === 0) return source.slice(literalStart, i + 1);
  }
  throw new Error(`unterminated literal: ${label}`);
}

// FORMS 的结构换过：旧包是 `FORMS=function(){const X=[{id:35101,...}]}`，
// 新包（2026-12-08，bd2af65dff）前面先建了一张形态招式表（`{71271:[[20,"wing-attack"],…]}`），
// 真正的 LIST 变成第二个字面量，混淆名也从 h 换成了 n；末尾还多出两段展开：
//   ...a.KALOS.forms、...(a.KALOS.megas).filter(B=>a.POKEDEX.some(...)).map(...)
// 卡洛斯那批（形态 + Mega）就在这两段里。所以不再猜位置：把函数体里每个 `=[` 都试一遍，
// 求值时把 a 换成真的 KALOS / POKEDEX，取「求值出来是形态数组」的那一个。
function extractFormsList(kalos, pokedex) {
  const start = bundle.indexOf(".FORMS=function(");
  if (start < 0) throw new Error("FORMS function not found");
  const body = bundle.slice(start, Math.min(bundle.length, start + 40_000));
  const pattern = /=\s*\[/g;
  let match;
  while ((match = pattern.exec(body)) !== null) {
    const literalStart = match.index + match[0].length - 1;
    let value;
    try {
      value = evaluateLiteral(sliceBalanced(body, literalStart, "[", "]", "FORMS list"), { a: { KALOS: kalos, POKEDEX: pokedex } });
    } catch {
      continue;
    }
    if (Array.isArray(value) && value.length > 10 && value[0]?.base && value[0]?.slug && value[0]?.types) return value;
  }
  throw new Error("forms list not found inside FORMS");
}

function extractLiteralFromPattern(pattern, open, close) {
  const match = bundle.match(pattern);
  if (!match || match.index == null) throw new Error(`pattern not found: ${pattern}`);
  const literalStart = bundle.indexOf(open, match.index);
  if (literalStart < 0) throw new Error(`literal not found after pattern: ${pattern}`);
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = literalStart; i < bundle.length; i += 1) {
    const char = bundle[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === open) depth += 1;
    else if (char === close && --depth === 0) return bundle.slice(literalStart, i + 1);
  }
  throw new Error(`unterminated literal after pattern: ${pattern}`);
}

/**
 * 与 extractLiteralFromPattern 相同，但字面量必须紧贴 pattern 末尾。
 * 用于 `xxx.STATUS=function(){const s={` 这种「括号前面还有嵌套括号」的标记，
 * 否则会错误地截到函数体而不是对象字面量。
 */
function extractLiteralEndingAtPattern(pattern, open, close) {
  const match = bundle.match(pattern);
  if (!match || match.index == null) throw new Error(`pattern not found: ${pattern}`);
  const literalStart = match.index + match[0].length - 1;
  if (bundle[literalStart] !== open) throw new Error(`pattern does not end at "${open}": ${pattern}`);
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = literalStart; i < bundle.length; i += 1) {
    const char = bundle[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === open) depth += 1;
    else if (char === close && --depth === 0) return bundle.slice(literalStart, i + 1);
  }
  throw new Error(`unterminated literal ending at pattern: ${pattern}`);
}

function evaluateLiteral(source, args = {}) {
  return Function(...Object.keys(args), `"use strict"; return (${source});`)(...Object.values(args));
}

// 数据只认字面量、不认混淆后的变量名（每次构建都会换）：
// 用数据里稳定的字符串当锚点，再在它前面一小段窗口里找紧挨着的常量定义。
// 例如 `const N=.01,d=15,…O=[{gem:"gengarite"`（新包）与 `const D=.01,h=15,_=[{gem:"gengarite"`（旧包）。
function matchNear(anchor, pattern, window = 1200) {
  const at = bundle.indexOf(anchor);
  if (at < 0) return null;
  return bundle.slice(Math.max(0, at - window), Math.min(bundle.length, at + window)).match(pattern);
}

// 标记只按属性名匹配，不绑定混淆后的命名空间变量（a./s./i. 每次构建都会变）
const pokedex = evaluateLiteral(extractLiteralEndingAtPattern(/\.POKEDEX=\[/, "[", "]"));
const moves = evaluateLiteral(extractLiteralEndingAtPattern(/\.MOVES=\{/, "{", "}"));
const evolutions = evaluateLiteral(extractLiteralEndingAtPattern(/\.EVOLUTIONS=\{/, "{", "}"));
const statusMoves = evaluateLiteral(extractLiteralEndingAtPattern(/\.STATUS=function\(\)\{const [A-Za-z_$][\w$]*=\{/, "{", "}"));
const typeChart = evaluateLiteral(extractLiteralEndingAtPattern(/\.TYPE_CHART=\{/, "{", "}"));
const encounters = evaluateLiteral(extractLiteralEndingAtPattern(/\.ENCOUNTERS=\{/, "{", "}"));
const habitats = evaluateLiteral(extractLiteralEndingAtPattern(/\.HABITATS=\{/, "{", "}"));
const weather = evaluateLiteral(extractLiteral("WEATHER:{", "{", "}"));
const roamingWeather = evaluateLiteral(extractLiteral("MIN_LEVEL:100,WEATHER:{", "{", "}"));
const roamingGroups = evaluateLiteral(extractLiteral("ROAMING:{GROUPS:[", "[", "]"));
const eliteItemRewards = evaluateLiteral(extractLiteral("LEGENDS:1,ITEMS:{", "{", "}"));
const shinyStatBonus = Number(bundle.match(/SHINY_STAT_BONUS:([.\d]+)/)?.[1]);
const undergroundStats = bundle.match(/RANK_MAX:(\d+),RANK_STAT:([.\d]+)/);
if (!Number.isFinite(shinyStatBonus) || !undergroundStats) throw new Error("stat bonus constants not found");
const kalos = evaluateLiteral(extractLiteralEndingAtPattern(/\.KALOS=\{/, "{", "}"));
const forms = extractFormsList(kalos, pokedex);

// 特别个体：游戏运行时 `a.SPECIALS=function(){const t=[…]}` 往 POKEDEX 追加的那几只
// （圣诞皮卡丘 90125 / 插画家皮卡丘 90225 / Pika'Squette 90025 …），不在 POKEDEX 字面量里。
// 表的结构：{ id, base, name? | label?, types?, stats?, learn?, noShiny?, unique? }。
// 老包没有这一块就返回空数组；表格存在却读不出来时直接抛错，别让「静默少几只」混过去。
function extractSpecialList() {
  const start = bundle.indexOf(".SPECIALS=function(");
  if (start < 0) return [];
  const body = bundle.slice(start, Math.min(bundle.length, start + 60_000));
  const match = /=\s*\[/.exec(body);
  if (!match) throw new Error("SPECIALS table not found");
  const literalStart = match.index + match[0].length - 1;
  const list = evaluateLiteral(sliceBalanced(body, literalStart, "[", "]", "SPECIALS"));
  if (!Array.isArray(list) || !list.every((item) => item && Number(item.id) && Number(item.base))) {
    throw new Error("SPECIALS table is malformed");
  }
  return list;
}
const specialList = extractSpecialList();

// ── 地下升星 / 宝石（a.Underground）────────────────────────────────────
// 宝石 key 形如 `"{属性}:{档位}"`，档位 0..4（4 = 蛋白石，只给 supreme mega 升星用）。
//   `gemKey(id)`  = 主属性 + ":" + ht(id)，`ht` 把 tierIndex 5 压成 4、其余夹到 0..3
//   `rankKeys(id)`= 该宝可梦全部属性各一个 key（双属性就有两条路）
//   `fuseTo(key)` = 下一档，且 `档位+1 <= GEM_FUSE_TOP(2)` —— 传说宝石合不出来，最高合到稀有
//   `fuseCost`    = 传说档 5 换 1，其余 3 换 1
//   `rankOf(mon)` = { next, need, have, why, key, kinds }；why 依次是
//                   「满档」/「不在盒子里」/「没到 100 级」/「宝石不够」/ null
//   `rankUp`      = 扣宝石 → `Object.assign(mon, { rank: next, level: 5, xp: 0 })`，等级回 5 级
// tierIndex 是 Game 的 `wt()`：捕获率 + 栖息地占比 + 家族种族值 + TIER_MIN + mega 形态加成，
// mega 的 base 是传说/幻兽 → 5（supreme），普通 base → max(pt(mega), min(3, tierIndex(base)))。
const gemPrice = evaluateLiteral(extractLiteral("GEM_PRICE:[", "[", "]"));
const gemFuse = Number(bundle.match(/GEM_FUSE:(\d+)/)?.[1]);
const gemFuseMega = Number(bundle.match(/GEM_FUSE_MEGA:(\d+)/)?.[1]);
const gemFuseTop = Number(bundle.match(/GEM_FUSE_TOP:(\d+)/)?.[1]);
const tierMin = evaluateLiteral(extractLiteral("TIER_MIN:{", "{", "}"));
const tierList = evaluateLiteral(extractLiteral("TIERS:[", "[", "]"));
if (![gemFuse, gemFuseMega, gemFuseTop].every(Number.isFinite)) throw new Error("gem fuse constants not found");

// 游戏里的 `r`（DEX）= POKEDEX ∪ FORMS，tierIndex 全靠它。形态条目没有 captureRate / baby。
const baseOfForm = new Map(forms.map((form) => [form.id, form.base]));
const baseOfId = (id) => baseOfForm.get(id) ?? id;
const fullDex = new Map();
for (const pokemon of pokedex) {
  fullDex.set(pokemon.id, {
    types: pokemon.types,
    stats: pokemon.stats,
    captureRate: pokemon.captureRate,
    legendary: !!pokemon.legendary,
    mythical: !!pokemon.mythical,
    baby: !!pokemon.baby,
    mega: false,
    unique: !!pokemon.unique,
  });
}
for (const form of forms) {
  const base = fullDex.get(form.base);
  if (!base) continue;
  fullDex.set(form.id, {
    types: form.types || base.types,
    stats: form.stats || base.stats,
    captureRate: form.captureRate ?? base.captureRate,
    legendary: !!form.legendary,
    mythical: !!form.mythical,
    baby: false,
    mega: !!form.mega,
    unique: !!form.unique,
  });
}
// `ga(f)` = 进化前（from 不能是 baby）；`Xe` 是 {to: {from}} 形状
const prevoOf = new Map();
for (const [from, list] of Object.entries(evolutions)) {
  for (const entry of list) {
    if (entry?.to != null) prevoOf.set(Number(entry.to), Number(from));
  }
}
const ga = (id) => {
  const from = prevoOf.get(id);
  return from != null && fullDex.has(from) && !fullDex.get(from).baby ? from : null;
};
const statsTotal = (id) => {
  const stats = fullDex.get(id)?.stats;
  return stats ? Object.values(stats).reduce((sum, value) => sum + Number(value || 0), 0) : 0;
};
// `da(f)` = 家族（从根往下，跳过传说 / 幻兽 / mega）
const familyChildren = (() => {
  const map = new Map();
  for (const id of fullDex.keys()) {
    const from = ga(id);
    if (from == null) continue;
    if (!map.has(from)) map.set(from, []);
    map.get(from).push(id);
  }
  return map;
})();
const familyOf = (id) => {
  let root = id;
  for (let cur = ga(id); cur != null; cur = ga(cur)) root = cur;
  const out = [];
  const walk = (cur) => {
    out.push(cur);
    for (const next of familyChildren.get(cur) || []) {
      const entry = fullDex.get(next);
      if (entry && !entry.legendary && !entry.mythical && !entry.mega) walk(next);
    }
  };
  walk(root);
  return out;
};
// `at(f)` = 该宝可梦在所有栖息地变体里出现占比的最大值（按 base 归一）
const habitatShare = (() => {
  const map = new Map();
  for (const zone of Object.values(habitats)) {
    const base = zone?.base || {};
    const variants = [["base", base], ...Object.entries(zone)
      .filter(([key]) => key !== "base" && key !== "lv" && !key.startsWith("quest:"))
      .map(([key, value]) => [key, { ...base, ...value }])];
    for (const [, table] of variants) {
      let total = 0;
      for (const weight of Object.values(table)) total += Number(weight) || 0;
      if (!(total > 0)) continue;
      for (const [rawId, weight] of Object.entries(table)) {
        if (!(weight > 0)) continue;
        const id = baseOfId(Number(rawId));
        const share = (100 * weight) / total;
        if (share > (map.get(id) || 0)) map.set(id, share);
      }
    }
  }
  return map;
})();
// `pt(stats)`：mega 形态种族值总和 >= 600 记 2 档，否则 1 档；`mt(base)` 取该 base 所有 mega 的最大值
const megaRankOfBase = (() => {
  const map = new Map();
  for (const [id, entry] of fullDex) {
    if (!entry.mega) continue;
    const base = baseOfId(id);
    const baseEntry = fullDex.get(base);
    if (baseEntry == null || baseEntry.legendary || baseEntry.mythical) continue;
    const rank = statsTotal(id) >= 600 ? 2 : 1;
    map.set(base, Math.max(map.get(base) || 0, rank));
  }
  return map;
})();
const tierCache = new Map();
const tierIndexOf = (id) => {
  if (tierCache.has(id)) return tierCache.get(id);
  const entry = fullDex.get(id);
  if (!entry) return 0;
  const base = baseOfForm.get(id);
  let tier;
  if (base != null && base !== id && !entry.mega && fullDex.has(base)) {
    tier = tierIndexOf(base);
  } else if (entry.unique) {
    tier = 4;
  } else if (entry.mega) {
    const megaBase = base ?? null;
    const baseEntry = megaBase != null ? fullDex.get(megaBase) : null;
    tier = baseEntry && !baseEntry.legendary && !baseEntry.mythical
      ? Math.max(statsTotal(id) >= 600 ? 2 : 1, Math.min(3, tierIndexOf(megaBase)))
      : 5;
  } else if (entry.legendary || entry.mythical) {
    tier = 3;
  } else {
    tier = entry.captureRate <= 45 ? 2 : entry.captureRate <= 120 ? 1 : 0;
    if (entry.baby) {
      const targets = (evolutions[id] || []).map((evo) => evo.to).filter((to) => fullDex.has(to));
      if (targets.length) tier = Math.min(tier, ...targets.map(tierIndexOf));
    }
    if (!entry.baby) {
      let share = habitatShare.get(id) || 0;
      for (let cur = ga(id); cur != null; cur = ga(cur)) share = Math.max(share, habitatShare.get(cur) || 0);
      const shareRank = share >= 15 ? 0 : share >= 5 ? 1 : 2;
      const familyMax = Math.max(...familyOf(id).map((member) => statsTotal(member)));
      const familyTotal = Math.max(statsTotal(id), familyMax - 100);
      const totalRank = familyTotal >= 500 ? 2 : familyTotal >= 400 ? 1 : 0;
      tier = shareRank + totalRank >= 3 ? 2 : shareRank + totalRank === 2 ? 1 : 0;
      const prev = ga(id);
      if (prev != null) tier = Math.max(tier, 1, Math.min(2, tierIndexOf(prev)));
      tier = Math.max(tier, tierMin[id] ?? 0, megaRankOfBase.get(id) || 0);
    }
  }
  tierCache.set(id, tier);
  return tier;
};
const isSupremeId = (id) => !!fullDex.get(id)?.mega && tierIndexOf(id) === 5;
// 宝石 key：档位 5（supreme）压成 4（蛋白石），其余夹到 0..3
const gemTierOfId = (id) => {
  const tier = tierIndexOf(id);
  return tier === 5 ? 4 : Math.max(0, Math.min(3, tier));
};
const gemKeysOfId = (id) => {
  const types = fullDex.get(id)?.types || [];
  return [...new Set(types.map((type) => `${type}:${gemTierOfId(id)}`))];
};
const gemTiers = {};
const gemKeys = {};
for (const id of fullDex.keys()) {
  gemTiers[id] = tierIndexOf(id);
  const keys = gemKeysOfId(id);
  if (keys.length) gemKeys[id] = keys;
}
// 蛋白石只给 supreme mega 升星：KALOS.megas 里 tierIndex === 5 的那些（base 是传说 / 幻兽）
const supremeIds = (kalos.megas || [])
  .map((mega) => mega.id)
  .filter((id) => fullDex.has(id) && isSupremeId(id))
  .sort((a, b) => a - b);

// ── 超级进化（a.Mega）──────────────────────────────────────────────────
// 42 颗石头 + 8 个没有石头的传说 mega。存档形状：
//   save.mega = { g:{key:[ready,used]}, s:{key:[ready,used]}, n, q, qb, au:[n,n], lab, r0, spot, wait:{key:shiny} }
//   g = 普通石、s = 异色石；`state(key,shiny)` → "ready" / "used" / null
// 全部来源都要 `Mega.open()`（卡洛斯已实装）+ `regionDone("kalos")`（通关卡洛斯联盟）才掉。
const megaGems = evaluateLiteral(extractLiteralEndingAtPattern(/\.MEGA_GEMS=\[/, "[", "]"));
const megaDrops = evaluateLiteral(extractLiteralFromPattern(/=\[\{gem:"venusaurite",fam:\[1,2,3\]/, "[", "]"));
const megaSpots = evaluateLiteral(extractLiteralFromPattern(/=\[\{gem:"gengarite",at:"kanto:Tour Pokémon"/, "[", "]"));
const megaRankGems = evaluateLiteral(extractLiteralFromPattern(/=\{282:"gardevoirite"/, "{", "}"));
const megaTowerGem = evaluateLiteral(extractLiteralFromPattern(/=\{key:"metagrossite",floor:165/, "{", "}"));
const megaStones = evaluateLiteral(extractLiteralFromPattern(/MEGA_STONES:\{KEYS:\[/, "{", "}"));
// 第 8 类来源：章节 mega 首领战（a.MegaChapters）。10 条，出现在指定章节的指定路段 + 指定天气。
//   `{key, mega, reg, chapter, at:[...], when, power, hp, trainer?, shiny?, gem?}`
//   `gem` 是掉落率（缺省用 CONFIG.MEGA_CHAPTER.GEM）；`shiny:true` 表示这只首领固定异色。
//   `Xe(z)` = `!!z.shiny && Mega.found(key, true)` → 异色石到手后这只首领就不再出现。
const megaChapters = evaluateLiteral(extractLiteralFromPattern(/=\[\{key:"slowbronite",mega:70801,reg:"kanto"/, "[", "]"));
const megaChapterConfig = evaluateLiteral(extractLiteralFromPattern(/MEGA_CHAPTER:\{/, "{", "}"));
// 第 9 类来源：推币机（a.CoinPusher）天空的 megaSlot 固定掉一颗 —— 目前只有 alakazite。
// 掉落条件是 `!Mega.found(key,false) && !Mega.found(key,true)`（普通 + 异色都到手后就不掉了），
// 落地时按「普通已有→给异色 / 异色已有→给普通 / 都没有→10% 异色」结算。
// 变量名每次构建都换：`Yr="alakazite",Wr=["kings-rock"`（旧）→ `ai="alakazite",hi=["kings-rock"`（新）
const megaPusherKey = matchNear('="alakazite",', /="([a-z-]+)",[A-Za-z_$][\w$]*=\["kings-rock"/)?.[1];
if (!megaPusherKey) throw new Error("coin pusher mega key not found");
// 第 10 类来源：布拉塔诺博士实验室的一次性赠礼 —— 章节 steps 里的
//   `{kind:"gift", gift:{key:"gem-kanto-kalos", items:[...]}, byStarter:{starter:"starter-kanto-kalos", 4:{gift}, 7:{gift}}}`
// 默认（初始宝可梦是妙蛙种子）给 venusaurite；`byStarter` 按 gifts["starter-kanto-kalos"] 的值分支：
//   4 = 小火龙 → charizardite-x / y 二选一；7 = 杰尼龟 → blastoisinite。
// 注意这个值是**初始宝可梦的图鉴号**，不是「领了几次」。
// 另有补正 `Aa()`：已领过这份赠礼 + 初始是小火龙 + 没从野外掉过 charizardite 时，
// 把普通版 X+Y 的持有数压回 1 颗（多余的直接删掉）。
const megaLabDefault = evaluateLiteral(extractLiteralFromPattern(/gift:\{key:"gem-kanto-kalos",items:\[/, "[", "]"));
const megaLabStarter4 = evaluateLiteral(extractLiteralFromPattern(
  /byStarter:\{starter:"starter-kanto-kalos",4:\{gift:\{key:"gem-kanto-kalos",items:\[/, "[", "]"));
const megaLabStarter7 = evaluateLiteral(extractLiteralFromPattern(/,7:\{gift:\{key:"gem-kanto-kalos",items:\[/, "[", "]"));
const megaLab = {
  gift: "gem-kanto-kalos",
  starterGift: "starter-kanto-kalos",
  default: megaLabDefault,
  byStarter: { 4: megaLabStarter4, 7: megaLabStarter7 },
  // 喷火龙 X/Y 合计只留 1 颗（`Aa()` 的压数上限）
  charizardCap: 1,
};
// 培育屋：袋兽（115）带 egg 标记 → kangaskhanite；差不多娃娃（531）在培育屋里孵满 25 颗蛋 → audinite
// 新包 `ee=115,Z=531,ce=25`，旧包 `fe=115,oe=531,le=25` —— 只看紧挨着 115 的那几个常量。
const megaNurseCfg = matchNear('=115,', /([A-Za-z_$][\w$]*)=(\d+),([A-Za-z_$][\w$]*)=(\d+),([A-Za-z_$][\w$]*)=(\d+),/, 160);
const megaKangaskhan = Number(megaNurseCfg?.[2]);
const megaNurse = Number(megaNurseCfg?.[4]);
const megaNurseEggs = Number(megaNurseCfg?.[6]);
// 定点 mega 掉落率 / 冷却：`const N=.01,d=15,…`（新）或 `const D=.01,h=15,…`（旧）
const megaSpotCfg = matchNear('{gem:"gengarite",at:"kanto:Tour Pokémon"', /const [A-Za-z_$][\w$]*=([.\d]+),[A-Za-z_$][\w$]*=(\d+),/);
const megaSpotRate = Number(megaSpotCfg?.[1]);
const megaSpotGap = Number(megaSpotCfg?.[2]);
// 定点「越掷越香」：`const N=.01,d=15,ie={FROM:30,STEP:.005}` —— 第 we+1 次起
// 每次判定概率 +STEP（`Mt = min(1, N + max(0, we+1-FROM)*STEP)`），掉落成功后 qd 归零。
const megaSpotFresh = matchNear('{gem:"gengarite",at:"kanto:Tour Pokémon"', /=\{[^{}]*FROM:(\d+),STEP:([.\d]+)[^{}]*\}/);
// 章节 mega 首领战的小时轮换：`WEATHER:{SLOT_MS:36e5,…}`，轮换判定用 `WEATHER.chance("mraid:"+key, slot)`。
const weatherSlotCfg = bundle.match(/WEATHER:\{SLOT_MS:([\deE.+]+)/);
// 首次异色概率：`xe=.1,I=[{gem:"venusaurite"`（新）或 `C=.1,O=[{gem:"venusaurite"`（旧）
const megaShinyFirst = Number(matchNear('{gem:"venusaurite",fam:[1,2,3]', /([A-Za-z_$][\w$]*)=([.\d]+),[A-Za-z_$][\w$]*=\[\{gem:"venusaurite",fam:\[1,2,3\]/)?.[2]);
if (!megaLabDefault.length || !megaLabStarter4.length || !megaLabStarter7.length) {
  throw new Error("mega lab gift items not found");
}
for (const [label, value] of [
  ["NURSE", megaNurse], ["NURSE_EGGS", megaNurseEggs], ["kangaskhan", megaKangaskhan],
  ["SHINY_FIRST", megaShinyFirst], ["SPOT_RATE", megaSpotRate], ["SPOT_GAP", megaSpotGap],
  ["SPOT_FRESH_FROM", Number(megaSpotFresh?.[1])], ["SPOT_FRESH_STEP", Number(megaSpotFresh?.[2])],
  ["WEATHER_SLOT_MS", Number(weatherSlotCfg?.[1])],
  ["CHAPTER_EVENT", Number(megaChapterConfig?.EVENT)], ["CHAPTER_GEM", Number(megaChapterConfig?.GEM)],
  ["CHAPTER_SHINY", Number(megaChapterConfig?.SHINY)],
  ["CHAPTER_PITY_FROM", Number(megaChapterConfig?.PITY?.FROM)], ["CHAPTER_PITY_STEP", Number(megaChapterConfig?.PITY?.STEP)],
  ["CHAPTER_PITY_SHINY_FROM", Number(megaChapterConfig?.PITY?.SHINY_FROM)], ["CHAPTER_PITY_SHINY_STEP", Number(megaChapterConfig?.PITY?.SHINY_STEP)],
]) {
  if (!Number.isFinite(value)) throw new Error(`mega constant not found: ${label}`);
}
const megaGemIds = new Set(megaGems.map((gem) => gem.mega));

// ── 游戏城（老虎机 / 弹珠台 / 推币机）─────────────────────────────────
// 三台机器共用一份 4 档神秘道具权重表 `Ee`（老虎机 `Ma()` 和弹珠台赔率页都读它）。
// 老虎机：3 条 20 格 reel、5 条赔付线、每局 5 条线全打；3 连同符号按 `pay × 倍率` 赔，
//   **线头两个树莓果**赔 2×、**线头两个 Kokiyas**赔 1×（`A=2` / `me=1`）。
//   倍率 6 档 `W=[1,5,10,50,100,250]`，`ee` 是倍率→系数，`B` 是倍率→奖池。
// 推币机：一枚硬币 10 jetons；天空每 100 枚掉一个物品，槽位 `[[.3,0],[.4,1],[.5,0],[.6,1],[.7,0]]`，
//   槽 2 = mega 石头；`kinds` = 宝石 55% / 石头 30% / 进化道具 15%，宝石 4 档权重 `GEM_TIERS`。
const casinoSymbols = evaluateLiteral(extractLiteralFromPattern(/=\{seven:\{pay:\d+,html:/, "{", "}"));
const casinoReels = evaluateLiteral(extractLiteralFromPattern(/=\["seven berry psy koki pika bar magneti berry/, "[", "]"))
  .map((row) => String(row).split(" ").filter(Boolean));
const casinoLines = evaluateLiteral(extractLiteralFromPattern(/=\[\{id:1,rows:\[1,1,1\]\}/, "[", "]"));
const casinoLineMult = evaluateLiteral(extractLiteralFromPattern(/=\{1:1,2:3,3:5\}/, "{", "}"));
const casinoMults = evaluateLiteral(extractLiteralFromPattern(/=\[1,5,10,50,100,250\]/, "[", "]"));
const casinoMultCoef = evaluateLiteral(extractLiteralFromPattern(/=\{1:1,5:1\.5,10:2,50:3,100:4,250:5\}/, "{", "}"));
const casinoJackpot = evaluateLiteral(extractLiteralFromPattern(/=\{1:5,5:25,10:50,50:250,100:500\}/, "{", "}"));
const casinoMystery = evaluateLiteral(extractLiteralFromPattern(/=\[\[\["exp-candy-s"/, "[", "]"));
const casinoMilestones = evaluateLiteral(extractLiteralFromPattern(/=\[\{at:25e3,id:137\}/, "[", "]"));
// 线头两个树莓果 / 两个 Kokiyas 的额外赔付：新包 `O=2,fe=1,J=["seven berry…`，旧包 `A=2,me=1,re=["seven berry…`
const casinoTwoCfg = matchNear('=["seven berry psy koki pika bar magneti berry', /([A-Za-z_$][\w$]*)=(\d+),([A-Za-z_$][\w$]*)=(\d+),([A-Za-z_$][\w$]*)=\["seven berry psy koki pika bar magneti berry/, 400);
const casinoTwoBerry = Number(casinoTwoCfg?.[2]);
const casinoTwoKoki = Number(casinoTwoCfg?.[4]);
const casinoBet = Number(bundle.match(/\?\.bet\|\|(\d+)/)?.[1]);
// 每局转动时长：新包 `de=J[0].length,z=120,`，旧包 `he=re[0].length,ne=120,`
const casinoSpinMs = Number(bundle.match(/\.map\([A-Za-z_$][\w$]*=>[A-Za-z_$][\w$]*\.split\(" "\)\),[A-Za-z_$][\w$]*=[A-Za-z_$][\w$]*\[0\]\.length,[A-Za-z_$][\w$]*=(\d+),/)?.[1]);
const casinos = evaluateLiteral(extractLiteral("CASINOS:[", "[", "]"));
const pusherDef = evaluateLiteral(extractLiteralFromPattern(/=\{W:\d+,D:\d+,R:\d+,PMIN:\d+,PMAX:\d+/, "{", "}"));
if (!casinoSymbols.seven || !casinoReels.length || !casinoLines.length || !casinoMults.length
  || !casinoMystery.length || !casinoMilestones.length || !casinos.length || !pusherDef.SKY) {
  throw new Error("casino data not found");
}
for (const [label, value] of [["twoBerry", casinoTwoBerry], ["twoKoki", casinoTwoKoki], ["bet", casinoBet], ["spinMs", casinoSpinMs]]) {
  if (!Number.isFinite(value)) throw new Error(`casino constant not found: ${label}`);
}
if (casinoReels.some((row) => row.length !== casinoReels[0].length)) throw new Error("casino reels have different lengths");

// ── 宝可方块（a.TASTES）───────────────────────────────────────────────
// `mon.taste = { h, up:{stat:level}, sw:{}, n }`：`h` 是讨厌的口味，`up` 是各能力已提升的等级。
//   `eff(level)`  = CAP * ((1-LIN) * (1-(1-o)^2) + LIN*o)，o = level / MAX
//   `mult(stat)`  = 1 + eff(up[stat]) - (stat === h ? DIS0 : 0)
//   `feed(taste, stat)`：喂一个该口味的方块；`RAISED` 只能同时养 2 项，超了会顶掉最低的那项
//   `draw(taste, rand)`：神秘糖果重抽口味 —— 随机源是 `zo("taste", uid:td, n)`，
//                        `td` 是已喂次数，所以**下一次抽到什么可以精确复算**
const tastesConfig = evaluateLiteral(extractLiteral("TASTES:{", "{", "}"));
const tasteOrder = evaluateLiteral(extractLiteralFromPattern(/=\["atk","def","spa","spd","spe"\],/, "[", "]"));
const tasteNatures = evaluateLiteral(extractLiteralFromPattern(/=\{atk:\{def:"Solo"/, "{", "}"));
// 2026-12-20 新包（3e8639af06）把口味方块改成 map：`["spicy",…].map(s=>({id:"taste-"+s,price:20,region:"unova"}))`
const tasteShopPrice = Number(bundle.match(/"taste-"\+[A-Za-z_$][\w$]*,price:(\d+)/)?.[1]);
const tasteShopRegion = bundle.match(/"taste-"\+[A-Za-z_$][\w$]*,price:\d+,region:"([a-z]+)"/)?.[1];
const mysteryCandyPrice = Number(bundle.match(/\{id:"mystery-candy",price:(\d+)/)?.[1]);
const mysteryCandyLeague = bundle.match(/\{id:"mystery-candy",price:\d+,region:"[a-z]+",league:"([a-z]+)"/)?.[1];
const tasteItems = Object.fromEntries(tasteOrder.map((stat) => [stat, `taste-${tastesConfig.FLAVORS[stat]}`]));
if (!tastesConfig.FLAVORS || tasteOrder.length !== 5 || !tasteNatures.atk) throw new Error("tastes data not found");
if (!Number.isFinite(tasteShopPrice) || !Number.isFinite(mysteryCandyPrice)) throw new Error("taste shop prices not found");

// 神兽区数组（SPECIAL ZONES）里引用了几个外壳变量：三兽 / 三鸟 / 蛋门 / 门条件辅助函数。
// 2026-12-08 的包又多了一个 `{kind:"eggs",key:"legend:716",badge:"Maître Kalos",need:50}`
// （卡洛斯的那道蛋门），并且辅助函数声明顺序也变了 —— 原来那条「三兽,三鸟,某个对象,门函数」
// 的正则直接失配。改成按特征逐个找名字，找不到就明确报错，不猜。
function conditionDeclaration(label, pattern) {
  const match = bundle.match(pattern);
  if (!match) throw new Error(`condition helper not found: ${label}`);
  const source = match[0].slice(match[0].indexOf("=") + 1);
  const value = /=>/.test(source) ? Function(`"use strict"; return (${source});`)() : evaluateLiteral(source);
  return [match[1], value];
}

const [beastsConditionName, beastsCondition] = conditionDeclaration(
  "beasts",
  /([A-Za-z_$][\w$]*)=\{kind:"owns",ids:\[243,244,245\][^}]*\}/,
);
const [birdsConditionName, birdsCondition] = conditionDeclaration(
  "birds",
  /([A-Za-z_$][\w$]*)=\{kind:"owns",ids:\[144,145,146\][^}]*\}/,
);
const [eggsConditionName, eggsCondition] = conditionDeclaration(
  "kalos eggs",
  /([A-Za-z_$][\w$]*)=\{kind:"eggs",key:"legend:716"[^}]*\}/,
);
const [doorConditionName, doorCondition] = conditionDeclaration(
  "door",
  /([A-Za-z_$][\w$]*)=[A-Za-z_$][\w$]*=>\(\{cond:\{kind:"door",key:[^}]+\}\}\)/,
);
// Zygarde 的细胞在数组里写的是 `a.CONFIG.CELLS.owns` / `.need`，把这张表原样喂进去。
const zygardeCells = evaluateLiteral(extractLiteralFromPattern(/CELLS:\{item:"zygarde-cell"/, "{", "}"));
const specialZones = evaluateLiteral(
  extractLiteralFromPattern(/[A-Za-z_$][\w$]*=\[\{id:145,weather:"storm"/, "[", "]"),
  {
    [beastsConditionName]: beastsCondition,
    [birdsConditionName]: birdsCondition,
    [eggsConditionName]: eggsCondition,
    [doorConditionName]: doorCondition,
    a: { CONFIG: { CELLS: zygardeCells } },
  },
);
const compactWeather = {
  slotMs: weather.SLOT_MS,
  chance: weather.CHANCE,
  climates: weather.CLIMATES,
  regionOff: weather.REGION_OFF,
  regionWeights: weather.REGION_WEIGHTS,
  translate: weather.TRANSLATE,
  types: weather.TYPES,
};

const compactHabitats = Object.fromEntries(Object.entries(habitats).map(([key, tables]) => {
  const questSpecies = new Set(Object.entries(tables)
    .filter(([table]) => table.startsWith("quest:"))
    .flatMap(([, entries]) => Object.keys(entries || {})));
  const wildTables = Object.entries(tables)
    .filter(([table]) => !table.startsWith("quest:"))
    .map(([table, entries]) => [
      table,
      Object.fromEntries(Object.entries(entries || {}).filter(([id]) => !questSpecies.has(id))),
    ])
    .filter(([, entries]) => Object.keys(entries).length);
  return [key, Object.fromEntries(wildTables)];
}));
const storyRegions = evaluateLiteral(extractLiteralFromPattern(/REGIONS:\[\{key:"kanto"/, "[", "]"));
const chapterLiteral = extractLiteral("CHAPTERS:[", "[", "]");
const unownLetters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "!", "?"];
const unownIds = unownLetters.map((_, index) => index === 0 ? 201 : 20100 + index);
const chapterScope = { a: { UNOWN: { ids: unownIds } } };

// 章节数组会引用包里的几张外部表（玛纳霏蛋门、卡洛斯的蛋池 `zu` / `kl` 之类），
// 而它们的声明形态每版都换（`const X=` → 逗号连写），名字还跟着混淆变。
// 与其一次次补正则，不如让它自愈：求值报 "X is not defined" 就去包里找 X 的声明、
// 求值、塞进作用域，重试。找不到或者解析不了就明确失败。
function sliceExpression(source, from) {
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = from; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === "[" || char === "{" || char === "(") depth += 1;
    else if (char === "]" || char === "}" || char === ")") depth -= 1;
    else if (depth === 0 && (char === "," || char === ";")) return source.slice(from, i);
  }
  throw new Error("unterminated expression");
}

function resolveScopedDeclaration(name, beforeIndex) {
  const pattern = new RegExp(`(?:^|[^.\\w$])${name}\\s*=\\s*(?=[[{])`, "g");
  let match;
  let last = null;
  while ((match = pattern.exec(bundle)) !== null) {
    if (match.index >= beforeIndex) break;
    last = match;
  }
  if (!last) throw new Error(`declaration not found for ${name}`);
  let from = last.index + last[0].length;
  while (from < bundle.length && /\s/.test(bundle[from])) from += 1;
  return evaluateLiteral(sliceExpression(bundle, from));
}

function evaluateChapterLiteral(source) {
  const args = { ...chapterScope };
  const chapterAt = bundle.indexOf("CHAPTERS:[");
  for (let attempt = 0; attempt < 16; attempt += 1) {
    try {
      return Function(...Object.keys(args), `"use strict"; return (${source});`)(...Object.values(args));
    } catch (error) {
      const missing = /^([A-Za-z_$][\w$]*) is not defined$/.exec(error.message || "");
      if (!missing || missing[1] in args) throw error;
      args[missing[1]] = resolveScopedDeclaration(missing[1], chapterAt);
    }
  }
  throw new Error("chapter scope could not be resolved");
}

const chapters = evaluateChapterLiteral(chapterLiteral);
const chapterRegions = [];
let chapterRegion = "kanto";
for (const chapter of chapters) {
  chapterRegion = chapter.reg || chapterRegion;
  chapterRegions.push(chapterRegion);
}
const storyRegionByKey = new Map(storyRegions.filter((region) => region.key).map((region) => [region.key, region]));
const exactChapterAce = chapters.map((chapter, index) => {
  if (chapter.ace != null) return chapter.ace;
  const region = storyRegionByKey.get(chapterRegions[index]);
  if (!region?.ace) return null;
  const ordinal = chapters.filter((previous, previousIndex) => (
    previousIndex < index && chapterRegions[previousIndex] === chapterRegions[index] && previous.ace == null
  )).length;
  return region.ace[0] + region.ace[1] * ordinal + (chapter.aceUp || 0);
});
const exactChapterCaps = chapters.map((chapter, index) => {
  const margin = chapter.capMargin ?? (chapter.league ? 3 : 0);
  let cap = Number(exactChapterAce[index] || 100) + margin;
  const champion = (chapter.steps || []).some((step) => step.champion);
  if (chapter.league && chapter.capMargin == null && !champion) {
    const leagueMax = Math.max(...chapters.map((item, itemIndex) => (
      item.league && chapterRegions[itemIndex] === chapterRegions[index] ? Number(exactChapterAce[itemIndex] || 0) : 0
    )));
    cap = Math.min(cap, leagueMax);
  }
  return Math.min(100, cap);
});

const exactChapterBands = chapters.map((chapter, index) => {
  const ace = exactChapterAce[index];
  if (ace == null) return null;
  const region = storyRegionByKey.get(chapterRegions[index]);
  const first = chapters.findIndex((item, itemIndex) => chapterRegions[itemIndex] === chapterRegions[index]);
  const previousAce = index > first ? exactChapterAce[index - 1] : null;
  return [previousAce ?? Number(region?.base || 0) + 2, ace - 1];
});

const context = { window: {} };
vm.createContext(context);
vm.runInContext(langSource, context, { timeout: 2_000 });
const lang = context.window.I18N_DATA?.["zh-Hans"] || {};
const translations = context.window.I18N?.["zh-Hans"] || {};

const translate = (value) => translations[value] || value;
const pokemonNames = Object.fromEntries(
  Object.entries(lang.pokemon || {}).map(([id, data]) => [id, data?.[0] || String(id)]),
);

// ── 超级进化：名字要等语言包解析完才能取 ────────────────────────────────
// 石头名走 lang.items（42 条都有中文），法文原名只留作回退。
const langItems = lang.items || {};
const megaFormById = new Map(forms.filter((form) => form.mega).map((form) => [form.id, form]));
// `at` 的匹配规则照抄游戏里的 `se`：`Be === 地点 || Be === "地区:地点" || Be === "地区:*"`，
// 所以 `"Parc Safari"`（不带地区）等于「任何地区的狩猎地带」。这里原样保留，面板自己判。
// 剧情赠礼：卡洛斯篇里直接给超级石的剧情节点 —— `gift` 步（`gem-lucario`）和静态战 `reward`
// （`gem-mawile` / `gem-tyranitar`）。领没领过记在 `adv.gifts[gift.key]`。
// 布拉塔诺博士那一组（`gem-kanto-kalos` + byStarter）已经由 MegaLab 建模成 `lab`，这里不重复。
const megaGemKeys = new Set(megaGems.map((gem) => gem.key));
const megaStoryGifts = new Map();
chapters.forEach((chapterItem, index) => {
  for (const step of chapterItem.steps || []) {
    const pack = step.kind === "gift" ? step.gift : step.kind === "static" ? step.reward : null;
    if (!pack || !Array.isArray(pack.items) || pack.key === megaLab.gift) continue;
    const keys = pack.items.filter((key) => megaGemKeys.has(key));
    if (!keys.length) continue;
    for (const key of keys) {
      if (!megaStoryGifts.has(key)) megaStoryGifts.set(key, []);
      megaStoryGifts.get(key).push({
        kind: "story",
        chapter: translate(chapterItem.name),
        sourceChapter: chapterItem.name,
        chapterIndex: index,
        region: chapterItem.reg || chapterRegions[index],
        place: translate(step.name),
        sourcePlace: step.name,
        gift: pack.key,
        ...(step.once ? { once: step.once } : {}),
        ...(pack.items.length > 1 ? { choice: pack.items.slice() } : {}),
      });
    }
  }
});
if (megaStoryGifts.size < 3) throw new Error("story gem gifts not found");
const megaSources = megaGems.map((gem) => {
  const form = megaFormById.get(gem.mega);
  const drop = megaDrops.find((entry) => [].concat(entry.gem).includes(gem.key));
  const spot = megaSpots.find((entry) => entry.gem === gem.key);
  const rankBase = Object.entries(megaRankGems).find(([, key]) => key === gem.key)?.[0];
  const sources = [];
  if (drop) {
    sources.push({
      kind: "drop",
      family: drop.fam,
      rate: drop.rate,
      ...(drop.when ? { when: drop.when } : {}),
      ...(drop.at ? { at: drop.at } : {}),
      // 喷火龙 X/Y 共用一个掉落组：两颗石头在同一个 `tag` 下轮着出
      ...(drop.tag ? { tag: drop.tag } : {}),
    });
  }
  if (spot) {
    sources.push({
      kind: "spot",
      at: spot.at,
      team: spot.team,
      ...(spot.when ? { when: spot.when } : {}),
      rate: megaSpotRate,
      gap: megaSpotGap,
    });
  }
  if (rankBase) sources.push({ kind: "rank", base: Number(rankBase), need: Number(undergroundStats[1]) });
  if (megaTowerGem.key === gem.key) {
    sources.push({ kind: "tower", need: megaTowerGem.floor, shinyNeed: megaTowerGem.shiny });
  }
  if (megaStones.KEYS.includes(gem.key)) sources.push({ kind: "geode", rate: megaStones.RATE });
  if (megaPusherKey === gem.key) sources.push({ kind: "pusher" });
  const chapter = megaChapters.find((entry) => entry.key === gem.key);
  if (chapter) {
    // 游戏里 `la(h)` = CHAPTERS.findIndex(J => (J.reg||"kanto")===h.reg && J.name===h.chapter)
    const chapterIndex = chapters.findIndex((item) => (item.reg || "kanto") === chapter.reg && item.name === chapter.chapter);
    sources.push({
      kind: "chapter",
      region: chapter.reg,
      chapter: translate(chapter.chapter),
      sourceChapter: chapter.chapter,
      chapterIndex,
      at: chapter.at,
      ...(chapter.when ? { when: chapter.when } : {}),
      rate: chapter.gem ?? megaChapterConfig.GEM,
      // 条目自带 `gem`（路卡利欧 = 1）时游戏直接用它、不走保底递增
      ...(chapter.gem != null ? { fixedRate: true } : {}),
      ...(chapter.trainer ? { trainer: chapter.trainer } : {}),
      ...(chapter.shiny ? { shiny: true } : {}),
    });
  }
  if (gem.key === "kangaskhanite") sources.push({ kind: "pension-egg", base: megaKangaskhan });
  if (gem.key === "audinite") sources.push({ kind: "nurse", base: megaNurse, need: megaNurseEggs });
  // 实验室赠礼：默认那支给 venusaurite，`byStarter` 的两支按初始宝可梦图鉴号给
  const labStarter = Object.entries(megaLab.byStarter).find(([, items]) => items.includes(gem.key))?.[0];
  if (megaLab.default.includes(gem.key) || labStarter) {
    sources.push({
      kind: "lab",
      gift: megaLab.gift,
      starterGift: megaLab.starterGift,
      // 没带 starter 的就是默认支：初始宝可梦不是 4 / 7 时给这颗
      ...(labStarter ? { starter: Number(labStarter) } : {}),
      // 喷火龙 X/Y 二选一，合计只留 1 颗
      ...(megaLab.byStarter[4].includes(gem.key) ? { group: megaLab.byStarter[4], cap: megaLab.charizardCap } : {}),
    });
  }
  for (const story of megaStoryGifts.get(gem.key) || []) sources.push(story);
  return { key: gem.key, name: langItems[gem.key] || gem.key, mega: gem.mega, base: form?.base ?? null, sources };
});
// 这些是「有 mega 形态但游戏里根本没有对应石头」的传说 mega —— 面板要单独标出来，别让人去白找。
const megaLegendForms = forms
  .filter((form) => form.mega && !megaGemIds.has(form.id))
  .map((form) => ({ id: form.id, base: form.base, name: translate(form.form) }));

let inheritedRegion = "kanto";
const compactChapters = chapters.map((chapter, index) => {
  inheritedRegion = chapter.reg || inheritedRegion;
  const steps = chapter.steps || [];
  const routeSteps = steps.filter((step) => step.kind === "route");
  const routeBands = new Map(routeSteps.map((step, routeIndex) => {
    if (step.lv) return [step, step.lv];
    const band = exactChapterBands[index];
    if (!band) return [step, null];
    const width = (band[1] - band[0]) / Math.max(1, routeSteps.length);
    const min = Math.round(band[0] + width * routeIndex);
    const max = Math.round(band[0] + width * (routeIndex + 1));
    return [step, [min, Math.max(min + 1, max)]];
  }));
  const boss = [...steps].reverse().find((step) => step.kind === "gym" || step.kind === "trainer");
  return {
    index,
    name: translate(chapter.name),
    sourceName: chapter.name,
    region: inheritedRegion,
    league: !!chapter.league,
    day: !!chapter.day,
    weather: chapter.weather,
    ace: chapter.ace || boss?.team?.reduce((max, [, level]) => Math.max(max, level), 0) || 1,
    gym: steps.some((step) => step.kind === "gym"),
    champion: steps.some((step) => step.champion),
    levelCap: exactChapterCaps[index],
    steps: steps.map((step, stepIndex) => ({
      stepIndex,
      kind: step.kind,
      name: translate(step.name),
      sourceName: step.name,
      ...(step.kind === "route" ? {
        wild: step.wild || 0,
        trainers: step.trainers || 0,
        areas: step.areas || [],
        species: step.species || [],
        habitat: step.habitat || null,
        bg: step.bg || null,
        indoor: step.indoor,
        climate: step.climate || null,
        weather: step.weather,
        levelBand: routeBands.get(step),
      } : {}),
      ...(step.kind === "trainer" ? {
        team: step.team || [],
        scale: !!step.scale,
        below: step.below ?? null,
        double: !!step.double,
      } : {}),
      ...(step.kind === "static" ? {
        id: step.id,
        level: step.level ?? null,
        power: step.power || 1,
      } : {}),
      ...(step.kind === "gym" ? {
        team: step.team || [],
        ace: step.ace ?? null,
        aceOffset: step.aceOffset || 0,
        power: step.power || 1,
        double: !!step.double,
        badge: step.badge || null,
        champion: !!step.champion,
        type: step.type || null,
      } : {}),
    })),
    routes: steps
      .map((step, stepIndex) => ({
        stepIndex,
        kind: step.kind,
        name: translate(step.name),
        sourceName: step.name,
        habitat: step.habitat || null,
        bg: step.bg || null,
        indoor: step.indoor,
        weather: step.weather,
        wild: step.wild || 0,
        trainers: step.trainers || 0,
        areas: step.areas || [],
        species: step.species || [],
        day: !!step.day,
        night: !!step.night,
        skies: step.skies || [],
        climate: step.climate || null,
        levelBand: routeBands.get(step),
      }))
      .filter((step) => step.wild > 0),
    staticEncounters: steps
      .map((step, stepIndex) => ({
        stepIndex,
        kind: step.kind,
        id: step.id,
        name: translate(step.name),
        sourceName: step.name,
        bg: step.bg || null,
        indoor: step.indoor,
        climate: step.climate || null,
        weather: step.weather,
        skies: step.skies || [],
        day: !!step.day,
        night: !!step.night,
        chance: step.chance || 1,
        caught: step.caught || [],
        ...(step.needs ? { needs: step.needs, needN: step.needN || 1 } : {}),
        ...(step.after ? { after: step.after } : {}),
        once: step.once || null,
        level: step.level || null,
        rate: step.rate || null,
      }))
      .filter((step) => step.kind === "static" && step.id != null && step.chance < 1 && step.caught.length),
    boss: boss
      ? {
          name: translate(boss.leader || boss.trainer || boss.name),
          type: boss.type || null,
          team: boss.team || [],
          badge: boss.badge || null,
          champion: !!boss.champion,
          ace: boss.ace ?? null,
          aceOffset: boss.aceOffset || 0,
          power: boss.power || 1,
          double: !!boss.double,
        }
      : null,
  };
});

const preEvolution = new Map();
for (const [from, options] of Object.entries(evolutions)) {
  for (const option of options) if (!preEvolution.has(Number(option.to))) preEvolution.set(Number(option.to), Number(from));
}

function inheritedLearnset(pokemon) {
  const rows = [];
  const seen = new Set();
  for (let id = pokemon.id; id != null; id = preEvolution.get(Number(id))) {
    const ancestor = pokedex.find((entry) => Number(entry.id) === Number(id));
    for (const [level, key] of ancestor?.learn || []) {
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push([level, key]);
    }
  }
  return rows.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
}

const compactSpecies = Object.fromEntries(
  pokedex.map((pokemon) => [
    pokemon.id,
    {
      n: pokemonNames[pokemon.id] || pokemon.name,
      t: pokemon.types,
      s: [pokemon.stats.hp, pokemon.stats.atk, pokemon.stats.def, pokemon.stats.spa, pokemon.stats.spd, pokemon.stats.spe],
      l: inheritedLearnset(pokemon),
      g: !!pokemon.legendary,
      m: !!pokemon.mythical,
    },
  ]),
);

const singleFormBases = new Set(forms.filter((form) => form.single).map((form) => form.base));
for (const base of singleFormBases) {
  if (compactSpecies[base]) compactSpecies[base].u = base;
}

const baseUnown = compactSpecies[201];
baseUnown.n = `${baseUnown.n} A`;
baseUnown.d = "201-A";
for (let index = 1; index < unownLetters.length; index += 1) {
  const id = unownIds[index];
  compactSpecies[id] = { ...baseUnown, n: `${pokemonNames[201]} ${unownLetters[index]}`, d: `201-${unownLetters[index]}` };
}

const formIndexes = new Map();
for (const form of forms) {
  const base = compactSpecies[form.base];
  if (!base) continue;
  const index = formIndexes.get(form.base) || 0;
  formIndexes.set(form.base, index + 1);
  const suffix = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[index];
  const stats = form.stats
    ? [form.stats.hp, form.stats.atk, form.stats.def, form.stats.spa, form.stats.spd, form.stats.spe]
    : base.s;
  const extraMoves = [form.move, ...(form.moves || [])].filter((key) => key && moves[key]);
  compactSpecies[form.id] = {
    ...base,
    n: `${pokemonNames[form.base]} (${translate(form.form)})`,
    t: form.types || base.t,
    s: stats,
    l: [...base.l, ...extraMoves.map((key) => [50, key])],
    d: `${form.base}-${suffix}`,
    ...(singleFormBases.has(form.base) ? { u: form.base } : {}),
    // 超级进化形态标记：对应游戏 `FORMS.isMega(id)`（形态表里的 `mega` 位）。
    // 队伍规则「一队只能一只 mega」靠它判；缺了它，推荐会把两只 mega 放进同一队。
    ...(form.mega ? { mega: true } : {}),
  };
}

// SPECIALS：继承基础物种（`base`），名字走语言包（`label` 是法文键：「Pikachu de Noël」→ 圣诞皮卡丘）；
// `learn` 是整张学习表的替换（不是叠加），没有就沿用基础物种。`d` 接着普通特殊形态的字母排，
// 家族图鉴 / PC 搜索才认得出它是基础物种的形态（例如 25-A / 25-B / 25-C）。
// 攻击 / 防御 / 血量等 6 项照游戏 `stats` 的键序转成 `s` 数组。
for (const special of specialList) {
  const base = compactSpecies[special.base];
  if (!base) continue;
  const index = formIndexes.get(special.base) || 0;
  formIndexes.set(special.base, index + 1);
  const suffix = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[index] || `S${index + 1}`;
  const stats = special.stats
    ? [special.stats.hp, special.stats.atk, special.stats.def, special.stats.spa, special.stats.spd, special.stats.spe]
    : base.s;
  const learn = Array.isArray(special.learn)
    ? special.learn
      .filter(([, key]) => moves[key])
      .map(([level, key]) => [level, key])
      .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]))
    : base.l;
  const label = special.name || special.label || "";
  compactSpecies[special.id] = {
    ...base,
    n: translate(label) || base.n,
    t: special.types || base.t,
    s: stats,
    l: learn,
    d: `${special.base}-${suffix}`,
    // 游戏里的 SPECIALS 条目一律带 `unique:!0`（稀有度档 Ua=4）：不能产蛋、不能交换。
    unique: true,
  };
}

const compactMoves = Object.fromEntries(
  Object.entries(moves).map(([key, move]) => [key, [move.type, move.power || 0, move.acc || 100, move.cat || "status"]]),
);

const compactStatusMoves = Object.fromEntries(
  Object.entries(statusMoves).map(([key, [status, chance]]) => [key, [status, chance]]),
);

const compactEvolutions = Object.fromEntries(
  Object.entries(evolutions).map(([id, options]) => [id, options.map((option) => ({
    to: option.to,
    ...(option.level != null ? { level: option.level } : {}),
    ...(option.item ? { item: option.item } : {}),
  }))]),
);

const numericConfig = (key, fallback) => {
  const match = bundle.match(new RegExp(`${key}:([.\\d]+)`));
  return match ? Number(match[1]) : fallback;
};

const gymTrainerConfig = bundle.match(/GYM_TRAINERS:\{counts:\[([.\d,]+)\],below:\[([.\d,]+)\],damage:([.\d]+)\}/);

const battle = {
  maxLevel: numericConfig("MAX_LEVEL", 100),
  leagueDoneCap: numericConfig("LEAGUE_DONE_CAP", 100),
  levelGap: numericConfig("LEVEL_GAP", 1.06),
  damageRoll: 0.85,
  gymDamage: numericConfig("GYM_DAMAGE", 1.3),
  gymHpMult: numericConfig("GYM_HP_MULT", 1.3),
  gymTeamExp: numericConfig("GYM_TEAM_EXP", 0.7),
  enemyHpPerAlly: numericConfig("ENEMY_HP_PER_ALLY", 0.7),
  enemyDamage: {
    wild: Number(bundle.match(/ENEMY_DAMAGE:\{wild:([.\d]+)/)?.[1] || 0.85),
    trainer: Number(bundle.match(/ENEMY_DAMAGE:\{wild:[.\d]+,trainer:([.\d]+)/)?.[1] || 0.9),
    static: Number(bundle.match(/ENEMY_DAMAGE:\{wild:[.\d]+,trainer:[.\d]+,static:([.\d]+)/)?.[1] || 1),
  },
  gymTrainers: {
    counts: gymTrainerConfig?.[1].split(",").map(Number) || [1, 2, 2, 3],
    below: gymTrainerConfig?.[2].split(",").map(Number) || [4, 2, 2],
    damage: Number(gymTrainerConfig?.[3] || 0.8),
  },
  hpLevelScale: numericConfig("HP_LEVEL_SCALE", 1.5),
  hpLevelMax: numericConfig("HP_LEVEL_MAX", 2.5),
  hpBoost: numericConfig("HP_BOOST", 1.1),
  statusMoveChance: numericConfig("STATUS_MOVE_CHANCE", 0.3),
  fullParalysisChance: numericConfig("FULL_PARA_CHANCE", 0.25),
  confusionSelfHitChance: numericConfig("CONFUSION_SELF_HIT", 1 / 3),
  thawChance: numericConfig("THAW_CHANCE", 0.2),
  statusFx: {
    dotTurns: Number(bundle.match(/STATUS_FX:\{STAT:\{[^}]+\},DOT_TURNS:(\d+)/)?.[1] || 5),
    paralysisTurns: Number(bundle.match(/STATUS_FX:\{STAT:\{[^}]+\},DOT_TURNS:\d+,PARA_TURNS:(\d+)/)?.[1] || 3),
  },
  bossStatus: {
    hurt: numericConfig("HURT", 60),
    dotTurns: Number(bundle.match(/BOSS_STATUS:\{HURT:[.\d]+,DOT_TURNS:(\d+)/)?.[1] || 4),
    lockMax: Number(bundle.match(/BOSS_STATUS:\{HURT:[.\d]+,DOT_TURNS:\d+,LOCK_MAX:(\d+)/)?.[1] || 2),
    paralysisBlock: Number(bundle.match(/BOSS_STATUS:\{[^}]+PARA_BLOCK:([.\d]+)/)?.[1] || 0.2),
  },
  trainerItemEvolutionLevel: numericConfig("TRAINER_ITEM_EVO_LEVEL", 40),
};

const compactCondition = (condition) => condition ? {
  kind: condition.kind,
  ...(condition.ids ? { ids: condition.ids } : {}),
  ...(condition.region ? { region: condition.region } : {}),
  ...(condition.item ? { item: condition.item } : {}),
  ...(condition.key ? { key: condition.key } : {}),
  ...(condition.types ? { types: condition.types } : {}),
  ...(condition.type ? { type: condition.type } : {}),
  ...(condition.dex ? { dex: condition.dex } : {}),
  ...(condition.need != null ? { need: condition.need } : {}),
  ...(condition.field ? { field: condition.field } : {}),
  ...(condition.zone != null ? { zone: condition.zone } : {}),
  ...(condition.tier != null ? { tier: condition.tier } : {}),
  ...(condition.text ? { text: translate(condition.text) } : {}),
  ...(condition.list ? { list: condition.list.map(compactCondition) } : {}),
} : null;

const compactSpecialZones = specialZones.map((zone) => {
  const anchor = zone.at ? compactChapters.find((chapter) => (
    chapter.region === zone.region && chapter.sourceName === zone.at
  ))?.index : undefined;
  return {
    id: zone.id,
    region: zone.region,
    zone: translate(zone.zone),
    sourceZone: zone.zone,
    areas: zone.areas || [],
    dex: zone.dex || null,
    level: zone.level || 100,
    badge: zone.badge || null,
    badgeName: zone.badge ? translate(zone.badge) : null,
    condition: compactCondition(zone.cond),
    ...(anchor != null ? { anchor } : {}),
    ...(zone.when ? { when: zone.when } : {}),
    ...(zone.moon ? { moon: zone.moon } : {}),
    ...(zone.forms ? { forms: zone.forms } : {}),
  };
});

// A fixed encounter may depend on several items. Match its conditions against
// the original route loot tables so a future map reorder changes the build too.
const conditionLeaves = (condition) => !condition ? [] : condition.kind === "all"
  ? (condition.list || []).flatMap(conditionLeaves) : [condition];
const legendaryItemKeys = new Set(compactSpecialZones.flatMap((zone) => conditionLeaves(zone.condition))
  .filter((condition) => condition.kind === "item").map((condition) => condition.item));
const roadItemSources = chapters.flatMap((entry, chapter) => entry.steps.flatMap((route, step) => {
  if (route.kind !== "route" || !route.item) return [];
  return Object.entries(route.loot || {}).filter(([key]) => legendaryItemKeys.has(key))
    .map(([key, loot]) => ({ chapter, step, key, owns: loot.owns || [], badge: loot.badge || null }));
}));
const eliteItemSources = Object.entries(eliteItemRewards)
  .filter(([key]) => legendaryItemKeys.has(key))
  .map(([key, [zone, tier]]) => ({ key, zone, tier }));

// 有些地区每一章都自带等级上限，不只是道馆章 —— 游戏里 REGIONS[].everyCap（目前只有卡洛斯）。
// nextGymOf 在这种地区连普通剧情章也算数，面板上限必须跟着走，否则会跳章多算几级
// （真机 2026-12-08：密阿雷市实际封顶 22，脚本跳过它直接取岩壁徽章 → 32）。
const regionEveryCaps = storyRegions
  .filter((region) => region?.key && region.everyCap)
  .map((region) => region.key);

const appMatch = bundlePath.match(/app\.([^.]+)\.js$/);
const langMatch = langPath.match(/lang-zh-Hans\.([^.]+)\.js$/);
const gameData = {
  appBuild: appMatch?.[1] || "unknown",
  langBuild: langMatch?.[1] || "unknown",
  species: compactSpecies,
  moves: compactMoves,
  statusMoves: compactStatusMoves,
  evolutions: compactEvolutions,
  typeChart,
  chapters: compactChapters,
  encounters,
  habitats: compactHabitats,
  weather: compactWeather,
  roamingWeather,
  roamingGroups,
  specialZones: compactSpecialZones,
  roadItemSources,
  eliteItemSources,
  shinyStatBonus,
  regionEveryCaps,
  rankMax: Number(undergroundStats[1]),
  rankStatMultiplier: Number(undergroundStats[2]),
  battle,
  mega: {
    gems: megaSources,
    legendForms: megaLegendForms,
    shinyFirst: megaShinyFirst,
    // 蛋白石：地下第 5 档宝石（key 形如 "{type}:4"），只给 supreme mega 升星用
    opalTier: 4,
    // 掉落预测用（与游戏包同一份常量）：定点判定 / 章节 mega 首领战 / 小时轮换
    spotRate: megaSpotRate,
    spotGap: megaSpotGap,
    spotFresh: { from: Number(megaSpotFresh?.[1]), step: Number(megaSpotFresh?.[2]) },
    chapter: {
      gem: Number(megaChapterConfig?.GEM),
      shiny: Number(megaChapterConfig?.SHINY),
      event: Number(megaChapterConfig?.EVENT),
      pity: {
        from: Number(megaChapterConfig?.PITY?.FROM),
        step: Number(megaChapterConfig?.PITY?.STEP),
        shinyFrom: Number(megaChapterConfig?.PITY?.SHINY_FROM),
        shinyStep: Number(megaChapterConfig?.PITY?.SHINY_STEP),
      },
    },
    weatherSlotMs: Number(weatherSlotCfg?.[1]),
  },
  rank: {
    max: Number(undergroundStats[1]),
    maxLevel: 100,
    tiers: tierList.map((tier) => ({ key: tier.key, label: tier.label, color: tier.color })),
    // 宝石档位名（法文模板 `Gemme {type} commune` … `suprême`）
    gemNames: ["commune", "peu commune", "rare", "légendaire", "suprême"],
    price: gemPrice,
    fuse: { cost: gemFuse, costMega: gemFuseMega, top: gemFuseTop },
    // 每个物种的 tierIndex（0..5，5 = supreme）和它能用的宝石 key
    tiers: gemTiers,
    keys: gemKeys,
    // 蛋白石只给这些（base 是传说 / 幻兽的 mega 形态）
    supreme: supremeIds,
  },
  casino: {
    symbols: Object.fromEntries(Object.entries(casinoSymbols).map(([key, value]) => [key, {
      pay: value.pay,
      ...(value.mon ? { mon: value.mon } : {}),
      ...(value.item ? { item: value.item } : {}),
    }])),
    reels: casinoReels,
    lines: casinoLines,
    lineMult: casinoLineMult,
    mults: casinoMults,
    multCoef: casinoMultCoef,
    jackpot: casinoJackpot,
    // 老虎机 + 弹珠台共用的 4 档神秘道具权重
    mystery: casinoMystery,
    milestones: casinoMilestones,
    twoBerry: casinoTwoBerry,
    twoKoki: casinoTwoKoki,
    bet: casinoBet,
    spinMs: casinoSpinMs,
    // 各城市的老虎机（bet + 可兑换的宝可梦）
    houses: casinos.map((house) => ({
      name: house.name,
      city: house.city,
      regions: house.regions,
      after: house.after || null,
      bet: house.bet,
      prizes: (house.prizes || []).map((prize) => ({ id: prize.id, level: prize.level, price: prize.price })),
    })),
    pusher: {
      coin: pusherDef.COIN,
      sky: pusherDef.SKY,
      gemTiers: pusherDef.GEM_TIERS,
      gemTypes: pusherDef.GEM_TYPES,
      bins: pusherDef.BINS,
    },
  },
  tastes: {
    config: tastesConfig,
    order: tasteOrder,
    items: tasteItems,
    natures: tasteNatures,
    shop: { price: tasteShopPrice, region: tasteShopRegion, mysteryPrice: mysteryCandyPrice, mysteryLeague: mysteryCandyLeague },
  },
};

if (!template.includes("/*__GAME_DATA__*/")) throw new Error("template placeholder missing");

// 用函数式替换：JSON 里只要出现 $& / $' / $` 这类序列，字符串替换就会把它当成替换模式。
const output = template
  .replace("/*__GAME_DATA__*/", () => JSON.stringify(gameData));
// 上报写盘后的真实字节数（output.length 是字符数，中文会被少算三倍）
const outPath = path.join(root, "dist/pokecatch-assistant.user.js");
fs.writeFileSync(outPath, output);
const outBytes = fs.statSync(outPath).size;
console.log(`built dist/pokecatch-assistant.user.js (${outBytes.toLocaleString()} bytes)`);

// ── dist/version.json：给脚本自己查更新用的轻量清单（参考 PokeCatch-Helper 的 version.json）──
// 脚本每次查更新只取这几十行 JSON 就知道最新版本号、这一版更新了什么（CHANGELOG 的 ### 标题）
// 和最近几版记录；拿不到时才退回读脚本头部 1KB 的 @version。
function changelogHistory(limit = 6) {
  let markdown = "";
  try {
    markdown = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8");
  } catch {
    return [];
  }
  const entries = [];
  for (const block of markdown.split(/\r?\n## /).slice(1)) {
    const [header, ...rest] = block.split(/\r?\n/);
    const match = /^(\d{6}\.\d+)\s*[—–-]\s*(\S+)/.exec(header.trim());
    if (!match) continue;
    const titles = rest
      .map((line) => /^###\s+(.+)$/.exec(line.trim())?.[1])
      .filter(Boolean)
      .map((title) => title.replace(/[`*_]/g, "").trim())
      .filter(Boolean);
    entries.push({
      version: match[1],
      date: match[2],
      note: titles.slice(0, 2).join("；").slice(0, 160),
    });
    if (entries.length >= limit) break;
  }
  return entries;
}
const history = changelogHistory();
const current = history.find((entry) => entry.version === pkgVersion) || { version: pkgVersion, date: "", note: "" };
const versionInfo = {
  version: pkgVersion,
  date: current.date,
  note: current.note,
  size: outBytes,
  history,
};
const infoPath = path.join(root, "dist/version.json");
fs.writeFileSync(infoPath, `${JSON.stringify(versionInfo, null, 2)}\n`);
console.log(`wrote dist/version.json (${versionInfo.version}${versionInfo.note ? ` — ${versionInfo.note}` : ""}; ${history.length} history)`);
