import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 0.22.32：攻略阵容「凑不齐就拿前置形态顶上」。
// 这里把源码里的那几段函数原样切出来，喂真 DATA / 真 GUIDE_TEAMS / 假存档跑一遍 ——
// 光看字符串有没有出现某个关键字证明不了「495 会被认成 497 的前置、门槛取的是 36 不是 17」。
const source = fs.readFileSync(new URL("../src/template.user.js", import.meta.url), "utf8");
const built = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");

function slice(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start > 0, `${startMarker} not found`);
  const end = source.indexOf(endMarker, start + 1);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return source.slice(start, end);
}

function jsonConst(name) {
  const marker = `const ${name} = `;
  const start = built.indexOf(marker) + marker.length;
  const end = built.indexOf(";", start);
  return JSON.parse(built.slice(start, end));
}

const data = jsonConst("DATA");

function guideTeams() {
  const start = built.indexOf("const GUIDE_TEAMS = ") + "const GUIDE_TEAMS = ".length;
  const open = built.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < built.length; index += 1) {
    if (built[index] === "{") depth += 1;
    if (built[index] === "}") {
      depth -= 1;
      if (depth === 0) return vm.runInThisContext(`(${built.slice(open, index + 1)})`);
    }
  }
  throw new Error("unterminated GUIDE_TEAMS");
}

function textTable() {
  const start = built.indexOf("const TEXT = ") + "const TEXT = ".length;
  const end = built.lastIndexOf(";", built.indexOf("const DEFAULT_SETTINGS", start));
  return vm.runInThisContext(`(${built.slice(start, end)})`);
}

const guides = guideTeams();
const TEXT = textTable();

// 把需要的函数拼成一段脚本，在独立上下文里求值。依赖全部显式塞进去，
// 不 stub 掉任何一个真逻辑（preEvoOf / guideAncestorOptions 都是源码原文）。
function harness(overrides = {}) {
  const pieces = [
    slice("  function guideIdByName(name) {", "  // 从开局主角往下走到整个进化家族"),
    slice("  function guideFamily(id) {", "  // \"unova|草主\" 这样的键。"),
    slice("  function guideRouteKey(save) {", "  function guideRowFor(routeKey, chapterIndex) {"),
    slice("  function guideRowFor(routeKey, chapterIndex) {", "  // 攻略要的那一只手里没有正主时"),
    slice("  // 攻略要的那一只手里没有正主时", "  // 把攻略里的名字换成真实个体"),
    slice("  // 把攻略里的名字换成真实个体", "  function guideMissingText(missing) {"),
    slice("  function guideMissingText(missing) {", "  // ── 化石复活 ──"),
    slice("  // 谁进化成谁 —— 反查表，懒建一次。", "  // 这一只（或它的某个前置进化）能不能靠化石复活拿到。"),
    slice("  // 面板上那张「本攻略阵容 / 缺什么」的小结。", "  async function applyGuideTeam() {"),
  ].join("\n");

  const sandbox = {
    DATA: data,
    GUIDE_TEAMS: guides,
    settings: { guideRoute: "auto", ...(overrides.settings || {}) },
    runtime: {},
    t: (key) => TEXT.zh[key] ?? key,
    species: (id) => data.species[String(id)],
    chapter: (index) => data.chapters[index],
    teamIdentity: (mon) => `species:${mon.id}`,
    combinedStatValue: (mon) => Number(mon.stat || mon.level || 0),
    availableTeamCandidates: (save) => save.mons,
    regionLevelCap: () => (overrides.cap == null ? 38 : overrides.cap),
    currentRegion: () => "unova",
    guideTeamPlan: null,
  };
  sandbox.globalThis = sandbox;
  const api = vm.runInNewContext(`${pieces}\n;({ resolveGuideTeam, guideSummary, guideAncestorOptions, guideDescendantOptions, guideLineupText, guideRowFor })`, sandbox);
  return api;
}

// 合众 · 火主 ch70 那一行：攻略要始祖大鸟，正主没有，但手里有始祖小鸟（566 → 567 @37）。
const ROUTE = "unova|火主";
const row70 = harness().guideRowFor(ROUTE, 70);
assert.ok(row70, "unova · 火主 must cover ch70");

function mon(id, level, extra = {}) {
  return { uid: `u${id}-${level}`, id, level, ...extra };
}

// 按攻略行造一支「正主全有」的队伍，等级都压在本章上限内。
function fullTeam() {
  return row70.t.map((name, index) => {
    const id = Number(Object.keys(data.species).find((key) => data.species[key].n === name));
    return mon(id, Math.min(row70.lv, 38), { uid: `full${index}` });
  });
}

test("auto route picks the starter line that is furthest along", () => {
  // 三条路线只差最后那只御三家。真机 2026-12-05：队里是 Lv.38 炎武王，面板却报
  // 「缺 君主蛇」—— 因为旧的 guideRouteKey 按 草主→火主→水主 顺序取第一个「有」的，
  // 手里 Lv.22 藤藤蛇也能把火主顶掉。现在按家族最高等级比。
  const api = harness();
  const starter = (kind) => {
    const id = Number(Object.keys(data.species).find((key) => data.species[key].n === guides.unova.starter[kind]));
    return id;
  };
  const grass = starter("草主");
  const fireRow = api.guideRowFor("unova|火主", 70);
  const idOf = (name) => Number(Object.keys(data.species).find((key) => data.species[key].n === name));
  const save = {
    adv: { chapter: 70, unlocked: 70 },
    mons: [
      // 火主那行六只全在（Lv.38），外加一只拖后腿的 Lv.22 藤藤蛇。
      ...fireRow.t.map((name, index) => mon(idOf(name), 38, { uid: `fire${index}` })),
      mon(grass, 22, { uid: "snivy" }),
    ],
  };
  const summary = api.guideSummary(save, 70);
  assert.equal(summary.routeKey, "unova|火主", "the level-38 fire line must win over a level-22 grass line");
  assert.equal(summary.ok, true, "the fire row only needs the starter we already have at 38");
  assert.ok(summary.text.includes("炎武王"), "the panel line must show the starter that will actually be fielded");
});

test("a full lineup resolves with no stand-ins and no missing", () => {
  const { resolveGuideTeam } = harness();
  const resolved = resolveGuideTeam({ mons: fullTeam() }, row70);
  assert.equal(resolved.missing.length, 0);
  assert.equal(resolved.standIns.length, 0);
  assert.equal(resolved.mons.length, row70.t.length);
  assert.equal(resolved.entries.length, row70.t.length, "every guide slot must stay in entries");
  // 跨 vm 上下文的数组原型不同，deepEqual 会假失败，这里比字符串。
  assert.equal([...resolved.entries].map((entry) => entry.kind).join(","), row70.t.map(() => "owned").join(","));
});

test("a missing member whose pre-evolution is owned becomes a stand-in, not a gap", () => {
  const { resolveGuideTeam } = harness();
  // 始祖大鸟(567) 只留始祖小鸟(566)：566 在 37 级进化成 567。
  const team = fullTeam().filter((m) => m.id !== 567);
  const bird = mon(566, 36, { uid: "archen" });
  const resolved = resolveGuideTeam({ mons: [...team, bird] }, row70);
  assert.equal(resolved.missing.length, 0, "a pre-evolution means the slot is filled, not missing");
  assert.equal(resolved.standIns.length, 1);
  const stand = resolved.standIns[0];
  assert.equal(stand.id, 567);
  assert.equal(stand.from, 566);
  assert.equal(stand.need, 37, "the threshold is where the stand-in becomes the required species");
  assert.equal(stand.mon.uid, "archen");
  assert.ok(resolved.mons.includes(bird), "the stand-in must be fielded, not just reported");
});

test("a two-step chain still reports the final threshold, not the first one", () => {
  const { resolveGuideTeam } = harness();
  // 君主蛇(497) ← 青藤蛇(496)@36 ← 藤藤蛇(495)@17。手里只有 495 时，
  // 「练到 36」才是会变成 497 的那一步；写成 17 会让人以为早就该进化了。
  const target = row70.t.find((name) => name === "君主蛇");
  if (!target) {
    // 火主这条线里没有君主蛇时换一条路线验证，避免测试跟着攻略表内容飘。
    const grassRow = harness().guideRowFor("unova|草主", 70);
    assert.ok(grassRow && grassRow.t.includes("君主蛇"), "the grass route must ask for 君主蛇");
  }
  const options = harness().guideAncestorOptions(497);
  const snivy = options.find((option) => option.id === 495);
  const servine = options.find((option) => option.id === 496);
  assert.ok(snivy && servine, "both 495 and 496 must be reachable from 497");
  assert.equal(servine.need, 36);
  assert.equal(snivy.need, 36, "the grandparent inherits the final threshold, not its own 17");
  assert.equal(options.find((option) => option.id === 496) && options[0].id, 496, "the nearest ancestor is tried first");
});

test("a pre-evolution already above the threshold still counts as a stand-in", () => {
  const { resolveGuideTeam } = harness();
  const team = fullTeam().filter((m) => m.id !== 567);
  const bird = mon(566, 38, { uid: "archen-hi" });
  const resolved = resolveGuideTeam({ mons: [...team, bird] }, row70);
  assert.equal(resolved.standIns.length, 1);
  assert.equal(resolved.standIns[0].mon.uid, "archen-hi");
});

test("nothing owned and no pre-evolution left: the slot is reported as missing", () => {
  const { resolveGuideTeam } = harness();
  const team = fullTeam().filter((m) => m.id !== 567);
  const resolved = resolveGuideTeam({ mons: team }, row70);
  assert.equal(resolved.standIns.length, 0);
  assert.equal(resolved.missing.length, 1);
  assert.equal(resolved.missing[0].id, 567);
});

// 0.22.35：反过来 —— 手里养熟的是**进化型**也算有。
// 真机 2026-12-05 用户截图「这个配队怎么识别不了」：ch68 火主那行要炒炒猪(499)，
// 手里只有 Lv.43 炎武王(500)，旧逻辑只往前找前置 → 整格判成缺 → 阵容凑不齐直接不上阵。
const row68 = harness().guideRowFor("unova|火主", 68);

test("an evolved form already owned fills the slot instead of being reported missing", () => {
  assert.ok(row68, "unova · 火主 must cover ch68");
  assert.ok(row68.t.includes("炒炒猪"), "ch68 fire route must ask for 炒炒猪");
  const idOf = (name) => Number(Object.keys(data.species).find((key) => data.species[key].n === name));
  const pig = idOf("炒炒猪");
  const emboar = idOf("炎武王");
  const { resolveGuideTeam } = harness();
  // 其余五格齐全，只把炒炒猪换成它的进化型。
  const team = row68.t
    .filter((name) => name !== "炒炒猪")
    .map((name, index) => mon(idOf(name), 40, { uid: `r68-${index}` }));
  const evolved = mon(emboar, 43, { uid: "emboar" });
  const resolved = resolveGuideTeam({ mons: [...team, evolved] }, row68);
  assert.equal(resolved.missing.length, 0, "an evolved form means the slot is filled, not missing");
  assert.equal(resolved.standIns.length, 1);
  const stand = resolved.standIns[0];
  assert.equal(stand.id, pig);
  assert.equal(stand.from, emboar);
  assert.equal(stand.need, null, "an evolved form never evolves again, so there is no threshold");
  assert.equal(stand.direction, "evo", "the direction must be recorded so the wording can differ");
  assert.equal(stand.mon.uid, "emboar");
  assert.ok(resolved.mons.includes(evolved), "the evolved stand-in must be fielded, not just reported");
});

test("a pre-evolution is still preferred over an evolved form when both are owned", () => {
  // 前置形态能练成正主，进化型顶上去只是「同族凑数」。两样都有时先走能被练成的那条。
  const idOf = (name) => Number(Object.keys(data.species).find((key) => data.species[key].n === name));
  const { resolveGuideTeam, guideDescendantOptions } = harness();
  assert.ok(guideDescendantOptions(499).some((option) => option.id === 500), "499 must lead to 500");
  const team = row68.t
    .filter((name) => name !== "炒炒猪")
    .map((name, index) => mon(idOf(name), 40, { uid: `r68b-${index}` }));
  const save = { mons: [...team, mon(idOf("暖暖猪"), 18, { uid: "tepig" }), mon(idOf("炎武王"), 43, { uid: "emboar" })] };
  const resolved = resolveGuideTeam(save, row68);
  assert.equal(resolved.standIns.length, 1);
  assert.equal(resolved.standIns[0].from, idOf("暖暖猪"), "the pre-evolution must win when it is available");
  assert.equal(resolved.standIns[0].direction, "pre");
});

test("the panel line words an evolved stand-in as \"already evolved\"", () => {
  // 进化型顶替不能写成「练到 Lv.N 进化」—— 它不会再进化，那句话会让人白练。
  const api = harness();
  const idOf = (name) => Number(Object.keys(data.species).find((key) => data.species[key].n === name));
  const team = row68.t
    .filter((name) => name !== "炒炒猪")
    .map((name, index) => mon(idOf(name), 40, { uid: `r68c-${index}` }));
  const summary = api.guideSummary({ adv: { chapter: 68, unlocked: 68 }, mons: [...team, mon(idOf("炎武王"), 43, { uid: "emboar" })] }, 68);
  assert.ok(summary.text.includes("已是进化型"), "an evolved stand-in must say so");
  assert.ok(!/炒炒猪\(\d+\)（替补 .*练到 .*进化）/.test(summary.text), "it must not promise a level-up evolution");
  for (const name of row68.t) assert.ok(summary.text.includes(name), `${name} must still appear in the panel line`);
});

test("the panel line lists all six slots, marking stand-ins and gaps", () => {
  const api = harness();
  const team = fullTeam().filter((m) => m.id !== 567 && m.id !== 537);
  const save = { mons: [...team, mon(566, 36, { uid: "archen" })] };
  const summary = api.guideSummary(save, 70);
  assert.equal(summary.ok, false, "a real gap still blocks the lineup");
  // 六只全都要出现，用户才能对着攻略表逐格核对。
  for (const name of row70.t) assert.ok(summary.text.includes(name), `${name} must appear in the panel line`);
  assert.ok(summary.text.includes("（缺）"), "the gap must be marked in place");
  assert.ok(/（替补 .*Lv\.36，练到 Lv\.37 进化）/.test(summary.text), "the stand-in must spell out who it is and when it evolves");
  assert.ok(summary.text.includes("六只："), "the panel line must label the full lineup");
});

test("a stand-in that cannot reach its threshold in this region is called out", () => {
  const api = harness({ cap: 20 });
  const team = fullTeam().filter((m) => m.id !== 567);
  const save = { mons: [...team, mon(566, 18, { uid: "archen-low" })] };
  const summary = api.guideSummary(save, 70);
  assert.ok(summary.text.includes("本地区上限 Lv.20"), "a capped region must say so instead of promising a level it cannot reach");
});

test("applying a lineup with stand-ins is allowed, and the plan says why", () => {
  const apply = slice("  async function applyGuideTeam() {", "  // 推图卡关（整章模拟不通过）时的降级链");
  // 替补不等于缺人：缺人才拦，替补要上阵并在日志里说明。
  assert.ok(apply.includes("if (!summary.ok) {"), "the hard stop must key on summary.ok");
  assert.ok(apply.includes("summary.resolved.standIns"), "stand-ins must be reported after applying");
  assert.ok(apply.indexOf("await exclusive(\"应用攻略阵容\"") < apply.indexOf("summary.resolved.standIns"), "the note must be appended after applyRecommendedTeam rewrites teamStatus");
});

test("the guide plan marks stand-ins in its per-member reason", () => {
  const plan = slice("  function guideTeamPlan(resolved, chapterIndex) {", "  // 面板上那张「本攻略阵容 / 缺什么」的小结。");
  assert.ok(plan.includes("standInOf"), "the plan must know which members are stand-ins");
  assert.ok(plan.includes("替补（练到"), "the reason must spell out the level needed");
});

test("a guide lineup already on the field is not reported as \"not applied\"", () => {
  // 真机 2026-12-05 11:00：攻略阵容明明换上了（第五队 = 达摩狒狒/始祖大鸟/长毛狗/
  // 混混鳄/蟾蜍王/炎武王），面板却一直写「未应用：没有通过整章校验的阵容」——
  // 因为每个 tick 的本地重排都会把 teamStatus 覆盖掉。这句误报会让人以为阵容根本没换。
  const apply = slice("  async function applyRecommendedTeam(plan, reason) {", "  let syntheticPointerId");
  assert.ok(apply.includes("runtime.guideField = plan.guide"), "applying a guide lineup must remember it is on the field");
  const failure = apply.slice(apply.indexOf("if (plan.simulation && !plan.simulation.clear) {"), apply.indexOf("await configurePreset(4,"));
  assert.ok(failure.includes("runtime.guideField"), "the failure branch must inspect what is actually on the field");
  assert.ok(failure.includes("攻略阵容在位"), "a guide lineup on the field must say so instead of \"未应用\"");
  // 反方向：普通阵容模拟没过，还得照旧报未应用 —— 不然这条豁免会把真卡点掩盖掉。
  assert.ok(failure.includes("未应用：没有通过整章校验的阵容（${plan.simulation.completed}/${plan.simulation.total}）"), "non-guide plans must keep the original wording");
});

test("the on-field check normalises slot order before comparing", () => {
  // plan.signature 是排过序的 uid 串；fifthTeamSignature 保留槽位顺序。
  // 直接比字符串永远不等 —— 这条豁免就白写了（0.22.32 真机就踩了：日志说已应用攻略，
  // 面板还挂着一句「未应用」）。
  const apply = slice("  async function applyRecommendedTeam(plan, reason) {", "  let syntheticPointerId");
  const failure = apply.slice(apply.indexOf("if (plan.simulation && !plan.simulation.clear) {"), apply.indexOf("await configurePreset(4,"));
  assert.ok(failure.includes("const normalize ="), "the comparison needs a normaliser");
  assert.ok(failure.includes("normalize(guide.signature) === normalize(fieldSignature)"), "both sides must be normalised");
  assert.ok(!failure.includes("guide.signature === fieldSignature"), "raw string comparison must be gone");
});

test("applying a guide lineup without a push target still records the chapter", () => {
  // 「重新生成阵容」时还没有推图目标（runtime.target 为 null → pushChapter 为 null）。
  // 只记 null 的话，等推图目标建起来（pushChapter=71）再比较就永远不等，
  // 「攻略阵容在位」这条文案一次都不会出现。所以要把 chapter 兜底成当前章节。
  const apply = slice("  async function applyRecommendedTeam(plan, reason) {", "  let syntheticPointerId");
  const branch = apply.slice(apply.indexOf("runtime.guideField = plan.guide"), apply.indexOf("log(runtime.teamStatus);"));
  assert.ok(branch.includes("pushChapter ?? "), "a null push target must fall back to the save's chapter");
  assert.ok(branch.includes("readSave().adv.chapter"), "the fallback must read the real chapter");
});

// 真机 2026-12-06：「明明之前都是按照攻略阵容的」。
// 旧逻辑里攻略只在「自家模拟通不过」时才兜底（guideStuckFallback），
// 顺风推进时永远走自家启发式 —— 攻略等于摆设。
// 现在攻在最前面先试一次：凑得齐就按攻略上阵，凑不齐才安静退回自家阵容。
test("the guide lineup is tried before the assistant's own heuristic", () => {
  const push = slice("  async function pushTick(save) {", "    // 队伍等级/成员一变就重算阵容");
  const guideAt = push.indexOf("await guidePreferredTeam(save, frontier)");
  const ownAt = push.indexOf("const plan = recommendTeam(save, targetEnemiesForChapter(frontier)");
  assert.ok(guideAt > 0, "pushTick must ask for the guide lineup");
  assert.ok(ownAt > guideAt, "the guide must be tried before recommendTeam");
  assert.ok(push.includes("if (await guidePreferredTeam(save, frontier)) return;"), "and take over the tick when it applies");

  const fn = slice("  async function guidePreferredTeam(save, chapterIndex) {", "  // 推图卡关（整章模拟不通过）时的降级链");
  // 缺人不能硬上：那一格可能是化石 / 赠礼才拿得到的，硬凑会一直换队。
  assert.ok(fn.includes("if (resolved.missing.length)"), "an incomplete guide row must fall back quietly");
  assert.ok(fn.includes("runtime.guideApplied === signature"), "the same lineup must not be applied twice");
  assert.ok(fn.includes('"攻略阵容"'), "and it must say it came from the guide");
  // 进化型顶替的措辞要和卡关兜底那条一致，不能一边说「已是进化型」一边让人去练级。
  assert.ok(fn.includes('item.direction === "evo"'), "evolved stand-ins need their own wording");
});
