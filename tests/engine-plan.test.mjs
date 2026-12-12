// 实战引擎（沙盒重放）+ 每日整体规划。
// 沙盒跟 mega-panel / rank-casino 一样：把模板里那一整块抠出来跑，注入真实 DATA / TEXT。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");
const dist = fs.readFileSync(path.join(root, "dist/pokecatch-assistant.user.js"), "utf8");

const START = "  // ── 实战引擎（沙盒重放，只读）";
const END = "  function setText(node, value) {";
const start = template.indexOf(START);
const end = template.indexOf(END, start + 1);
assert.ok(start > 0 && end > start, "模板里找不到引擎块");
const BLOCK = template.slice(start, end).replace("  const ENGINE_SOURCES = /*__ENGINE_SOURCES__*/;", "");

const dataMarker = "const DATA = ";
const dataStart = dist.indexOf(dataMarker) + dataMarker.length;
const dataEnd = dist.indexOf(";", dataStart);
const DATA = JSON.parse(dist.slice(dataStart, dataEnd));

const textStart = dist.indexOf("const TEXT = ") + "const TEXT = ".length;
const textEnd = dist.lastIndexOf(";", dist.indexOf("const DEFAULT_SETTINGS", textStart));
const TEXT = new Function(`return (${dist.slice(textStart, textEnd)})`)();

const engineMarker = "const ENGINE_SOURCES = ";
const engineStart = dist.indexOf(engineMarker) + engineMarker.length;
// 注入的是一整行 JSON（JSON.stringify 不会带真换行），所以按行取，别用 indexOf(";")——源码里全是分号。
const engineLineEnd = dist.indexOf("\n", engineStart);
const ENGINE_SOURCES = JSON.parse(dist.slice(engineStart, engineLineEnd).replace(/;\s*$/, ""));

// 地下模型的几个小函数：直接照模板里的实现抄一份（沙盒里不带整份模板）。
const UG = {
  perDay: 8,
  perBought: [1, 1, 2],
  slotBuy: [150, 500, 1000],
  slots: 1,
  startFloors: [25, 50, 75, 100, 150],
  themes: [
    { key: "flooded", zh: "水淹", en: "Flooded" },
    { key: "volcanic", zh: "火山", en: "Volcanic" },
    { key: "crystal", zh: "水晶", en: "Crystal" },
    { key: "dark", zh: "幽暗", en: "Dark" },
    { key: "ancient", zh: "远古", en: "Ancient" },
    { key: "galleries", zh: "坑道", en: "Galleries" },
  ],
  geodes: [
    { zh: "普通晶洞", en: "Common geode", shortZh: "普通", shortEn: "C" },
    { zh: "少见晶洞", en: "Uncommon geode", shortZh: "少见", shortEn: "U" },
    { zh: "稀有晶洞", en: "Rare geode", shortZh: "稀有", shortEn: "R" },
    { zh: "传说晶洞", en: "Legendary geode", shortZh: "传说", shortEn: "L" },
  ],
  geodeMega: { zh: "至尊晶洞", en: "Mega geode", shortZh: "至尊", shortEn: "M" },
};

function load(save, settingsPatch = {}, languageValue = "zh") {
  const source = `
    const DATA = DATA_ARG;
    const TEXT = TEXT_ARG;
    const ENGINE_SOURCES = ENGINE_ARG;
    const UG = UG_ARG;
    const SAVE_KEY = "gachamon-save-v1";
    const location = { href: "https://pokecatch-online.app/", origin: "https://pokecatch-online.app" };
    const document = { getElementById: () => null, scripts: [] };
    const language = () => LANGUAGE_ARG;
    const t = (key) => TEXT[LANGUAGE_ARG]?.[key] || TEXT.zh[key] || key;
    const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const species = (id) => DATA.species[String(id)] || null;
    const log = () => {};
    const readSave = () => SAVE_ARG;
    const settings = Object.assign({ planGoal: "legend", planRuns: 0, planSkipAncient: true, planLootMode: "tie", planBudget: 120, planWeights: null }, SETTINGS_ARG);
    const saveSettings = () => { settings.__saved = (settings.__saved || 0) + 1; };
    const ugState = (s) => (s && s.under && typeof s.under === "object" ? s.under : null);
    const ugTheme = (key) => UG.themes.find((theme) => theme.key === key) || null;
    const ugThemeLabel = (theme) => (theme ? (LANGUAGE_ARG === "en" ? theme.en : theme.zh) : "—");
    const ugExtra = (state) => Math.max(0, Math.min(UG.slotBuy.length, Number(state && state.extra) || 0));
    const ugSlotCap = (state) => Math.max(UG.slots + ugExtra(state), (Array.isArray(state && state.slots) ? state.slots : []).length);
    const ugPerDay = (state) => UG.perBought.reduce((sum, value, index) => sum + (index < ugExtra(state) ? value : 0), UG.perDay);
    const ugSentToday = (state) => (state && state.day === TODAY_ARG ? Number(state.sent) || 0 : 0);
    const ugStartFloors = (best) => [1, ...UG.startFloors.filter((floor) => (Number(best) || 0) >= floor)];
    const ugSlotProgress = (slot) => ({ done: Date.now() >= Number(slot && slot.end || 0) || (slot && slot.recalled != null) });
    ${BLOCK}
    return {
      settings,
      planBoard, planQuota, planUsable, planSkipped, planWeights, planGeodeText, planLineText, planText,
      planPanelHtml, planResultHtml, planAction, planChange, planState,
      engineSupported, engineState, engineScriptUrl, engineFrameHtml, engineCandidates, engineBust,
    };
  `;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return new Function("DATA_ARG", "TEXT_ARG", "ENGINE_ARG", "UG_ARG", "SAVE_ARG", "SETTINGS_ARG", "LANGUAGE_ARG", "TODAY_ARG", source)(
    DATA, TEXT, ENGINE_SOURCES, UG, save, settingsPatch, languageValue, today,
  );
}

const baseSave = (under = {}) => ({ adv: { unlocked: 101, badges: [] }, mons: [], under: Object.assign({ n: 14, day: "", sent: 0, best: 109, next: {}, slots: [], gems: {} }, under) });

test("vendored 引擎原样进了产物，而且没带进第二个 .click()", () => {
  const names = ["engine-core.js", "engine.js"];
  assert.equal(ENGINE_SOURCES.length, names.length, "只带核心 + 桥接两个文件（对战 / 世界 / 任务模块不带）");
  names.forEach((name, index) => {
    const file = path.join(root, "vendor/engine", name);
    assert.ok(fs.existsSync(file), `缺少 ${file}`);
    assert.equal(ENGINE_SOURCES[index], fs.readFileSync(file, "utf8"), `${name} 与产物里内嵌的不一致`);
    assert.equal(/\.click\(\)/.test(ENGINE_SOURCES[index]), false, `${name} 不许出现 .click()`);
  });
  assert.equal((dist.match(/\.click\(\)/g) || []).length, 1, "产物里仍然只有 pacedAction 那一处点击");
  assert.ok(template.includes("const ENGINE_SOURCES = /*__ENGINE_SOURCES__*/;"), "模板里要留占位符");
});

test("vendored 引擎在 Node 里能加载，桥接页认得 underPlan", () => {
  const engine = require(path.join(root, "vendor/engine/engine-core.js"));
  for (const key of ["boot", "extract", "createEngine", "hash"]) assert.equal(typeof engine[key], "function", `engine-core 缺 ${key}`);
  const bridge = fs.readFileSync(path.join(root, "vendor/engine/engine.js"), "utf8");
  assert.ok(bridge.includes("underPlan(a, job, progress)"), "桥接页要有 underPlan 指令");
  assert.ok(bridge.includes("exactPlan"), "underPlan 要走引擎的 exactPlan");
  assert.ok(bridge.includes("type !== 'pcc-port'"), "握手协议不能变");
  assert.ok(bridge.includes("self.__PCC_TOKEN"), "握手要校验 token");
});

test("引擎客户端只读：不去点、不写存档、不用 GM 接口", () => {
  const client = BLOCK.slice(0, BLOCK.indexOf("  // ── 每日整体规划（只读）"));
  assert.equal(/\.click\(\)/.test(client), false, "引擎客户端不许出现程序化点击");
  assert.equal(/localStorage\.setItem/.test(client), false, "只读存档：客户端不许写 localStorage");
  assert.equal(/GM_/.test(client), false, "客户端只用页面自己的 fetch");
  assert.ok(client.includes('iframe.setAttribute("sandbox", "allow-scripts")'), "沙盒 iframe 必须是不透明源");
  assert.ok(client.includes("default-src 'none'"), "沙盒策略不许联网");
  assert.ok(client.includes('engineCall("load", { save: raw })'), "只把存档原文交给引擎");
});

test("坑洞板：只列看得见的洞，队伍还在洞里的标成探险中", () => {
  const api = load(baseSave({
    extra: 1,
    next: { 0: "volcanic", 1: "ancient" },
    slots: [{ bay: 0, start: Date.now(), end: Date.now() + 60_000 }],
  }));
  const board = api.planBoard(baseSave({
    extra: 1,
    next: { 0: "volcanic", 1: "ancient" },
    slots: [{ bay: 0, start: Date.now(), end: Date.now() + 60_000 }],
  }));
  assert.deepEqual(board, [{ bay: 0, theme: "volcanic", away: true }, { bay: 1, theme: "ancient", away: false }]);
  // 默认跳过远古 / 幽暗 → 只有空闲且没被跳过的洞可用
  assert.deepEqual(api.planUsable(board), []);
  const all = load(baseSave({ extra: 1, next: { 0: "volcanic", 1: "ancient" } }), { planSkipAncient: false });
  assert.deepEqual(all.planUsable(all.planBoard(baseSave({ extra: 1, next: { 0: "volcanic", 1: "ancient" } }))).map((bay) => bay.theme), ["volcanic", "ancient"]);
  // 没有 next 的洞根本不列
  assert.deepEqual(api.planBoard(baseSave({ next: {} })), []);
});

test("配额：跨天把 sent 归零，起点跟着最深纪录走", () => {
  const api = load(baseSave({}));
  const quota = api.planQuota(baseSave({ sent: 8, best: 109 }));
  assert.equal(quota.perDay, 8);
  assert.equal(quota.sent, 0, "存档里的 day 不是今天 → 已派次数按 0 算");
  assert.equal(quota.left, 8);
  assert.deepEqual(quota.starts, [1, 25, 50, 75, 100], "109 层只解锁到 100 层起点");
  assert.deepEqual(api.planQuota(baseSave({ best: 160 })).starts, [1, 25, 50, 75, 100, 150]);
});

test("权重：没自定义就用目标预设，填了的那几项按填的来", () => {
  assert.deepEqual(load(baseSave()).planWeights(), [1, 6, 60, 600, 0, 0]);
  assert.deepEqual(load(baseSave(), { planGoal: "rare" }).planWeights(), [1, 10, 500, 100, 0, 0]);
  assert.deepEqual(load(baseSave(), { planGoal: "candy" }).planWeights(), [1, 6, 60, 600, 500, 0]);
  assert.deepEqual(load(baseSave(), { planWeights: [null, null, null, null, null, 3] }).planWeights(), [1, 6, 60, 600, 0, 3]);
  assert.deepEqual(load(baseSave(), { planWeights: ["", 9, null, null, null, null] }).planWeights(), [1, 9, 60, 600, 0, 0]);
});

test("晶洞文案：只写有货的档位，从高到低", () => {
  const api = load(baseSave());
  assert.equal(api.planGeodeText([1, 8, 3, 0, 0]), "稀有 ×3 · 少见 ×8 · 普通 ×1");
  assert.equal(api.planGeodeText([0, 0, 0, 0, 2]), "至尊 ×2");
  assert.equal(api.planGeodeText([0, 0, 0, 0, 0]), "—");
});

test("方案渲染：趟次、洞号、出发层、队伍、糖果都在", () => {
  const api = load(baseSave({ next: { 0: "crystal" } }));
  const out = {
    ok: true, runs: 2, used: 33, goal: "legend", starts: [1, 25], themes: ["crystal"],
    total: { geodes: [1, 8, 3, 0, 0], score: 229.3, shards: 40, money: 232890, candy: 6 },
    base: { score: 200 },
    slots: [
      { idx: 0, bay: 0, theme: "crystal", from: 1, floors: 112, geodes: [0, 5, 2, 0, 0], candy: 3, team: [{ uid: "a", id: 3, level: 100, rank: 0 }] },
      { idx: 1, bay: null, theme: "flooded", from: 25, floors: 99, geodes: [1, 3, 1, 0, 0], candy: 0, team: [{ uid: "b", id: 6, level: 100, rank: 2 }] },
    ],
  };
  const html = api.planResultHtml(out);
  assert.ok(html.includes("第 1 趟") && html.includes("第 1 洞"), "趟次和洞号都要写");
  assert.ok(html.includes("第 1 层出发 → 打到 112 层"), "出发层和到达层");
  assert.ok(html.includes("稀有 ×2") && html.includes("少见 ×5"), "晶洞明细");
  assert.ok(html.includes("糖果 ×3"), "糖果单独标");
  assert.ok(html.includes("Lv100") && html.includes("★2"), "队伍带等级和星级");
  assert.ok(html.includes("+14.7%"), "和「逐趟各挑最强」的对比");
  const text = api.planText(out);
  assert.ok(text.includes("今日地下通道方案（2 趟"), "纯文本方案带表头");
  assert.ok(text.includes("第1趟") && text.includes("第2趟"), "纯文本逐趟列出");
  assert.equal(api.planResultHtml({ ok: false, why: "没有可派出的宝可梦" }).includes("没有可派出的宝可梦"), true);
});

test("面板：控件、双语、默认设置、页签接线", () => {
  const api = load(baseSave({ extra: 1, next: { 0: "volcanic", 1: "dark" } }));
  const html = api.planPanelHtml(baseSave({ extra: 1, next: { 0: "volcanic", 1: "dark" } }));
  for (const needle of ['data-act="plan-run"', 'data-plan="runs"', 'data-plan="budget"', 'data-plan="lootMode"', 'data-plan="skipAncient"', 'data-plan="weight"', 'data-act="plan-goal"']) {
    assert.ok(html.includes(needle), `面板缺 ${needle}`);
  }
  assert.ok(html.includes("火山") && html.includes("幽暗"), "当前坑洞要列出来");
  assert.equal(api.planPanelHtml(null).includes("读不到存档"), true);

  const en = load(baseSave({ next: { 0: "volcanic" } }), {}, "en");
  assert.ok(en.planPanelHtml(baseSave({ next: { 0: "volcanic" } })).includes("Whole-day underground plan"), "英文界面要有英文标题");

  // 双语键齐全
  const keys = ["planTab", "planTitle", "planIntro", "planStarts", "planLeft", "planFreeBays", "planLocked", "planBaysNote",
    "planBayFree", "planBayAway", "planBaySkipped", "planGoal", "planRuns", "planRunsAll", "planSkip", "planLoot",
    "planLootTie", "planLootValue", "planLootOff", "planBudget", "planBudgetFast", "planBudgetStandard", "planBudgetFine",
    "planBudgetNote", "planWeightsTitle", "planWeightsNote", "planWeightPreset", "planWeightReset", "planRun", "planCancel",
    "planClear", "planCopy", "planCopied", "planCopyFailed", "planPreparing", "planNoSave", "planNoEngine", "planEngineDown",
    "planEngineGiveUp", "planEngineRetryIn", "planEngineNoBundle", "planNoUsableBay", "planNoResult", "planNoRuns",
    "planResultTitle", "planTotal", "planCandy", "planShards", "planCompare", "planResultNote", "planOrderNote", "planPlainText"];
  for (const key of keys) {
    assert.ok(TEXT.zh[key], `中文缺 ${key}`);
    assert.ok(TEXT.en[key], `英文缺 ${key}`);
  }

  // 接线
  assert.ok(template.includes('["plan",t("planTab")]'), "页签按钮");
  assert.ok(template.includes('data-tabpanel="plan"'), "页签面板");
  assert.ok(template.includes('"underground", "plan", "mega", "casino", "raid", "diagnostics"'), "页签白名单");
  assert.ok(template.includes('if (tab === "plan") renderPlanPanel();'), "切页签要渲染");
  assert.ok(template.includes('if (settings.activeTab === "plan") renderPlanPanel();'), "刷状态要渲染");
  assert.ok(template.includes('} else if (action.startsWith("plan-")) planAction(action, event.target);'), "动作分发");
  assert.ok(template.includes("if (event.target.dataset.plan) { planChange(event.target); return; }"), "change 事件");
  assert.ok(template.includes('<div id="pca-plan-body"></div>'), "面板挂载点");

  // 默认设置
  assert.ok(template.includes('planGoal: "legend"') && template.includes("planRuns: 0") && template.includes("planSkipAncient: true"));
  assert.ok(template.includes('planLootMode: "tie"') && template.includes("planBudget: 120") && template.includes("planWeights: null"));
});

test("面板控件改动会落进设置", () => {
  const api = load(baseSave({}));
  api.planChange({ dataset: { plan: "runs" }, value: "3" });
  assert.equal(api.settings.planRuns, 3);
  api.planChange({ dataset: { plan: "budget" }, value: "420" });
  assert.equal(api.settings.planBudget, 420);
  api.planChange({ dataset: { plan: "lootMode" }, value: "off" });
  assert.equal(api.settings.planLootMode, "off");
  api.planChange({ dataset: { plan: "skipAncient" }, checked: false });
  assert.equal(api.settings.planSkipAncient, false);
  api.planChange({ dataset: { plan: "weight", i: "4" }, value: "500" });
  assert.deepEqual(api.settings.planWeights, [null, null, null, null, 500, null]);
  api.planChange({ dataset: { plan: "weight", i: "4" }, value: "" });
  assert.deepEqual(api.settings.planWeights, [null, null, null, null, null, null], "清空即恢复默认");
  assert.ok(api.settings.__saved >= 6, "每次改动都要存设置");
});

test("引擎握手：沙盒页面带 token、只带我们给的两份源码", () => {
  const api = load(baseSave());
  const html = api.engineFrameHtml("deadbeef");
  assert.ok(html.includes("self.__PCC_TOKEN=\"deadbeef\""), "token 要写进沙盒页");
  assert.ok(html.includes("default-src 'none'"), "沙盒策略不许联网");
  assert.equal(html.split("</scr" + "ipt>").length - 1, 1 + ENGINE_SOURCES.length, "一段 token + 两份引擎源码，各收一次尾");
  assert.ok(html.includes(ENGINE_SOURCES[0].slice(0, 60)), "引擎核心要整段带进去");
  assert.ok(html.includes(ENGINE_SOURCES[1].slice(0, 60)), "桥接页也要整段带进去");
});

test("下载候选：先原地址，再破缓存，最后回退官方镜像", () => {
  const api = load(baseSave());
  const list = api.engineCandidates("https://pokecatch-online.app/bundle/app.abc.js");
  assert.equal(list.length, 4, "原地址 + 破缓存 + 两个镜像");
  assert.equal(list[0].noStore, false);
  assert.ok(list[1].url.includes("pcc="), "第二个要带时间戳破缓存");
  assert.ok(list.slice(2).every((item) => item.noStore && item.url.startsWith("https://pokecatch-online.")), "镜像也要 no-store");
});
