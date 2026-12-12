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
{
  const pkgVersion = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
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
const megaPusherKey = bundle.match(/Yr="([a-z-]+)",Wr=\["kings-rock"/)?.[1];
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
const megaNurse = Number(bundle.match(/fe=(\d+),oe=(\d+),le=(\d+)/)?.[2]);
const megaNurseEggs = Number(bundle.match(/fe=(\d+),oe=(\d+),le=(\d+)/)?.[3]);
const megaKangaskhan = Number(bundle.match(/fe=(\d+),oe=(\d+),le=(\d+)/)?.[1]);
const megaShinyFirst = Number(bundle.match(/C=([.\d]+),O=\[\{gem:"venusaurite"/)?.[1]);
const megaSpotRate = Number(bundle.match(/D=([.\d]+),h=(\d+),_=\[\{gem:"gengarite"/)?.[1]);
const megaSpotGap = Number(bundle.match(/D=([.\d]+),h=(\d+),_=\[\{gem:"gengarite"/)?.[2]);
if (!megaLabDefault.length || !megaLabStarter4.length || !megaLabStarter7.length) {
  throw new Error("mega lab gift items not found");
}
for (const [label, value] of [
  ["NURSE", megaNurse], ["NURSE_EGGS", megaNurseEggs], ["kangaskhan", megaKangaskhan],
  ["SHINY_FIRST", megaShinyFirst], ["SPOT_RATE", megaSpotRate], ["SPOT_GAP", megaSpotGap],
]) {
  if (!Number.isFinite(value)) throw new Error(`mega constant not found: ${label}`);
}
const megaGemIds = new Set(megaGems.map((gem) => gem.mega));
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
  },
};

if (!template.includes("/*__GAME_DATA__*/")) throw new Error("template placeholder missing");
const output = template.replace("/*__GAME_DATA__*/", JSON.stringify(gameData));
// 上报写盘后的真实字节数（output.length 是字符数，中文会被少算三倍）
const outPath = path.join(root, "dist/pokecatch-assistant.user.js");
fs.writeFileSync(outPath, output);
const outBytes = fs.statSync(outPath).size;
console.log(`built dist/pokecatch-assistant.user.js (${outBytes.toLocaleString()} bytes)`);
