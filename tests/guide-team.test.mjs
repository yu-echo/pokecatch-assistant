import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../src/template.user.js", import.meta.url), "utf8");
const built = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");

function sliceBetween(text, startMarker, endMarker) {
  const start = text.indexOf(startMarker);
  assert.ok(start > 0, `${startMarker} not found`);
  const end = text.indexOf(endMarker, start + 1);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return text.slice(start, end);
}

// 从构建产物里取 DATA 与 GUIDE_TEAMS —— 攻略表是中文名写的，名字对不上就等于那条路线
// 静默失效（resolveGuideTeam 只会把它算成"缺这一只"）。所以这里直接拿真数据对一遍。
function builtData() {
  const marker = "const DATA = ";
  const start = built.indexOf(marker) + marker.length;
  const end = built.indexOf(";", start);
  return JSON.parse(built.slice(start, end));
}

function builtGuideTeams() {
  const marker = "const GUIDE_TEAMS = ";
  const start = built.indexOf(marker) + marker.length;
  const open = built.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < built.length; index += 1) {
    if (built[index] === "{") depth += 1;
    if (built[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        // 键是中文字面量（草主 / 火主 / 水主），不是 JSON，只能按 JS 求值。
        return vm.runInThisContext(`(${built.slice(open, index + 1)})`);
      }
    }
  }
  throw new Error("unterminated GUIDE_TEAMS");
}

const data = builtData();
const guides = builtGuideTeams();
const ROUTE_KINDS = ["草主", "火主", "水主"];

// ── 数据 ────────────────────────────────────────────────────────────────

test("the guide covers six regions and sixteen routes", () => {
  // 卡洛斯（2026-12-08 新地区）目前只有一条「火主」路线：用户给的攻略原文只写了
  // 「✨ 请选火主」，没有草主 / 水主版本，缺的那两条不是漏写。
  assert.deepEqual(Object.keys(guides), ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"]);
  let routes = 0;
  let rows = 0;
  const short = [];
  for (const [region, table] of Object.entries(guides)) {
    assert.ok(table.starter && typeof table.starter === "object", `${region} must name its starters`);
    for (const kind of ROUTE_KINDS) {
      if (!table[kind] && region === "kalos") continue;
      assert.ok(Array.isArray(table[kind]), `${region} · ${kind} missing`);
      assert.ok(table.starter[kind], `${region} · ${kind} starter name missing`);
      routes += 1;
      for (const row of table[kind]) {
        rows += 1;
        assert.ok(row.t.length > 0 && row.t.length <= 6, `${region} · ${kind} ${row.c.join("-")} must list 1..6 members`);
        if (row.t.length < 6) short.push(`${region} · ${kind} ${row.c.join("-")}: ${row.t.length}`);
        assert.ok(row.c[0] <= row.c[1], `${region} · ${kind} has an inverted chapter range`);
      }
    }
  }
  assert.equal(routes, 16);
  // 攻略覆盖 Ch.0–82（神奥 65 之后接合众 66，番外与精英联盟不在表内）+ 卡洛斯 84–101。
  assert.equal(rows, 123);
  // 只有合众开局那三行是 5 只 —— 攻略原文就这么写的（开局还没解锁第六只）。
  // 少一只也不影响上阵：resolved.missing 只统计"表里有、手里没有"的，缺位不会被当成缺人。
  assert.deepEqual(short, [
    "unova · 草主 66-66: 5",
    "unova · 火主 66-66: 5",
    "unova · 水主 66-66: 5",
    "kalos · 火主 84-86: 5",
  ]);
});

test("every guide name resolves to a species in the shipped data", () => {
  // 反查是纯字符串匹配（guideIdByName），所以一个错字就等于一只永远"缺"的宝可梦。
  const names = new Set(Object.values(data.species).map((meta) => meta.n));
  const missing = [];
  const dupInRow = [];
  for (const [region, table] of Object.entries(guides)) {
    for (const kind of ROUTE_KINDS) {
      for (const row of table[kind] || []) {
        if (new Set(row.t).size !== row.t.length) dupInRow.push(`${region} · ${kind} ${row.c.join("-")}`);
        for (const name of row.t) {
          if (!names.has(name)) missing.push(`${region} · ${kind}: ${name}`);
        }
      }
    }
  }
  assert.deepEqual(missing, [], "guide names must all exist in DATA.species");
  assert.deepEqual(dupInRow, [], "a row must not ask for the same species twice");
});

test("no guide row asks for a level above that chapter's badge cap", () => {
  // 攻略的基准是"等级不超过本章 levelCap"；玩家手里超过上限的个体会被游戏压回上限，
  // 所以参考等级一旦写超，面板上那个 Lv. 就是在骗人。
  const over = [];
  for (const [region, table] of Object.entries(guides)) {
    for (const kind of ROUTE_KINDS) {
      for (const row of table[kind] || []) {
        let cap = 0;
        for (let index = row.c[0]; index <= row.c[1]; index += 1) {
          cap = Math.max(cap, Number(data.chapters[index]?.levelCap || 0));
        }
        if (row.lv > cap) over.push(`${region} · ${kind} ${row.c.join("-")}: Lv.${row.lv} > cap ${cap}`);
      }
    }
  }
  assert.deepEqual(over, []);
});

test("the chapter ranges stay inside their own region", () => {
  // guideRouteKey 是按"当前地区"挑路线的：某条路线的章节段要是漏进隔壁地区，
  // 玩家在合众会被套上神奥的阵容。
  const wrong = [];
  for (const [region, table] of Object.entries(guides)) {
    for (const kind of ROUTE_KINDS) {
      for (const row of table[kind] || []) {
        for (let index = row.c[0]; index <= row.c[1]; index += 1) {
          if (data.chapters[index]?.region !== region) wrong.push(`${region} · ${kind} @ ${index}`);
        }
      }
    }
  }
  assert.deepEqual(wrong, []);
});

// ── 行为约定 ────────────────────────────────────────────────────────────

test("the regenerate button goes straight to the guide team when the switch is on", () => {
  const body = sliceBetween(source, "  async function regenerateTeam() {", "  function applyManualTargets() {");
  const guideBranch = body.indexOf("if (settings.guideTeam) {");
  const localRecommend = body.indexOf("recommendTeam(save, enemyIds,");
  assert.ok(guideBranch > 0, "regenerateTeam must branch on the guide switch");
  assert.ok(localRecommend > guideBranch, "the guide branch must run before the local recommender");
  assert.ok(
    /if \(settings\.guideTeam\) \{\n\s+await applyGuideTeam\(\);\n\s+return;\n\s+\}/.test(body),
    "the branch must return, not fall through to the local recommender",
  );
});

test("a guide lineup bypasses the simulated-clear rule but a local one still obeys it", () => {
  const apply = sliceBetween(source, "  async function applyRecommendedTeam(plan, reason) {", "  let syntheticPointerId");
  // 上游铁律：整章模拟不过就不换队。攻略阵容是机器跑过整章的，必须显式放行；
  // 但只要漏掉 `!plan.guide`，这个功能就等于没做（旧账本会把攻略阵容顶掉）。
  assert.ok(apply.includes("if (pushChapter != null && !plan.guide) {\n      const incumbent = replayPushBest(pushChapter);"), "guide plans must skip the incumbent replay");
  assert.ok(apply.includes("if (pushChapter != null && !plan.guide) rememberPushBest(pushChapter, plan);"), "a guide lineup must not be recorded as a locally verified one");
  // 反方向：默认路径不能被顺手放开。
  assert.ok(!apply.includes("if (pushChapter != null && !plan.guide && !plan.reused)"), "the exemption must stay limited to guide plans");
});

test("the plan marks itself as a guide plan so the guards can see it", () => {
  const plan = sliceBetween(source, "  function guideTeamPlan(resolved, chapterIndex) {", "  function guideSummary(save, chapterIndex) {");
  assert.ok(plan.includes("guide: true"), "guide plans must carry the marker");
  // 攻略阵容没有本地模拟结果；留个假的 simulation 会让上面的守卫以为它过了整章。
  assert.ok(plan.includes("simulation: null"), "guide plans must not pretend to have simulation output");
});

test("a missing member is reported instead of silently fielding a short team", () => {
  const body = sliceBetween(source, "  async function applyGuideTeam() {", "  // 推图卡关（整章模拟不通过）时的降级链");
  const missingBranch = body.slice(body.indexOf("if (!summary.ok) {"), body.indexOf("runtime.userTeamOverride = false"));
  assert.ok(missingBranch.length > 0, "applyGuideTeam must handle the missing-member case");
  assert.ok(!missingBranch.includes("applyRecommendedTeam("), "a short team must never be applied");
  assert.ok(missingBranch.includes("notifyUser("), "the player has to be told which members are missing");
  assert.ok(missingBranch.includes("return summary;"), "the missing branch must stop there");
});

test("stuck on a story chapter degrades guide team -> dex collection", () => {
  const fallback = sliceBetween(source, "  async function guideStuckFallback(save, frontier) {", "  async function regenerateTeam() {");
  assert.ok(fallback.includes("if (!settings.guideTeam) return false;"), "the chain only runs when the switch is on");
  // 同一章十分钟只试一次，免得反复切模式把图鉴收集搅成碎片。
  assert.ok(fallback.includes("if (Date.now() < Number(runtime.guideRetryAt || 0)) return false;"), "the chain must be rate limited");
  assert.ok(fallback.includes("runtime.guideRetryAt = Date.now() + GUIDE_RETRY_MS;"), "the rate limit must be armed");
  const missing = fallback.slice(fallback.indexOf("if (resolved.missing.length) {"), fallback.indexOf("  log(`${name}：整章模拟没过"));
  assert.ok(missing.includes('startMode("collect")'), "a short guide team must fall back to dex collection");
  assert.ok(missing.includes("return true;"), "the fallback must stop the push tick for this round");
  // 反方向：人齐了就走攻略阵容，不许顺手切模式。
  assert.ok(!missing.includes('startMode("push")'), "the ready branch must not restart the push mode");
  assert.ok(fallback.includes('applyRecommendedTeam(guideTeamPlan(resolved, frontier), "攻略阵容（卡关自动切换）")'), "a ready guide team must actually be applied");
});

test("the push tick calls the degradation chain where the simulation gives up", () => {
  const tick = sliceBetween(source, "  async function pushTick(save) {", "  async function collectionUnlockTick(save, plan) {");
  const deadEnd = tick.indexOf('String(runtime.teamStatus || "").startsWith("未应用")');
  assert.ok(deadEnd > 0, "pushTick must keep the dead-end branch");
  const call = tick.indexOf("if (await guideStuckFallback(save, frontier)) return;");
  assert.ok(call > deadEnd, "the chain must run inside the dead-end branch");
  // 放在 deadEnd 记账外面：deadEnd 管日志不刷屏，降级是要真动手，两者节奏不同。
  const record = tick.indexOf("runtime.deadEnd = `dead:${frontier}`;");
  assert.ok(call > record, "the chain must not be gated by the once-per-dead-end log guard");
});

test("the route select only accepts auto or a route that really exists", () => {
  const handler = sliceBetween(source, 'if (selectSetting === "guideRoute") {', 'if (selectSetting === "buddyScope") {');
  // 存进设置里的脏值会让 guideRouteKey 静默退回自动，玩家挑了半天等于没挑。
  assert.ok(handler.includes("GUIDE_TEAMS[routeRegion]?.[routeKind]"), "the stored value must be validated against the table");
  assert.ok(handler.includes("runtime.guideRetryAt = 0;"), "switching routes must clear the retry clock");
  assert.ok(handler.includes("saveSettings();"), "the choice must persist");
});

test("toggling the switch clears the retry clock too", () => {
  const handler = sliceBetween(source, "      if (setting) {", "      const berry = event.target.dataset.berry;");
  const guide = handler.slice(handler.indexOf('if (setting === "guideTeam") {'));
  assert.ok(guide.includes("runtime.guideRetryAt = 0;"), "turning the switch on must not wait for the old ten-minute clock");
  assert.ok(guide.includes("renderStatus();"), "the hint line must refresh immediately");
});

test("the panel hint says which route is in use and what is missing", () => {
  assert.ok(source.includes('data-guide-hint="team"'), "the team tab needs a hint slot");
  assert.ok(source.includes('node.textContent = settings.guideTeam && save ? guideSummary(save, Number(save.adv?.chapter)).text : "";'), "the hint must be filled from guideSummary");
  const summary = sliceBetween(source, "  function guideSummary(save, chapterIndex) {", "  async function applyGuideTeam() {");
  assert.ok(summary.includes('t("guideNoRow")'), "an uncovered chapter must say so instead of looking empty");
  assert.ok(summary.includes("guideMissingText(resolved.missing)"), "the hint must name the missing members");
  assert.ok(source.includes("function guideMissingText(missing) {"), "missing members need one shared formatter");
  const formatter = sliceBetween(source, "  function guideMissingText(missing) {", "  // 15 条路线的下拉");
  assert.ok(formatter.includes("(${item.id})"), "the missing list must show the dex number as well as the name");
});
