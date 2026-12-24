import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 261224.5：模拟测算（最值得练 / 培养方向 / 分段模板 / 迷你条拖动记忆）。
const source = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");
const marker = "const DATA = ";
const start = source.indexOf(marker) + marker.length;
const end = source.indexOf(";", start);
const data = JSON.parse(source.slice(start, end));
const textStart = source.indexOf("const TEXT = ") + "const TEXT = ".length;
const textEnd = source.lastIndexOf(";", source.indexOf("const DEFAULT_SETTINGS", textStart));
const TEXT = vm.runInThisContext(`(${source.slice(textStart, textEnd)})`);

function block(name) {
  let at = source.indexOf("function " + name + "(");
  assert.ok(at > 0, "找不到 function " + name);
  if (source.slice(at - 6, at) === "async ") at -= 6;
  let paren = 0;
  let pi = source.indexOf("(", at);
  for (; pi < source.length; pi += 1) {
    if (source[pi] === "(") paren += 1;
    else if (source[pi] === ")") { paren -= 1; if (!paren) break; }
  }
  let depth = 0;
  let i = source.indexOf("{", pi);
  for (; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") { depth -= 1; if (!depth) break; }
  }
  return source.slice(at, i + 1);
}

function sandboxWith(names, extra = {}) {
  const sandbox = { result: null, ...extra };
  vm.createContext(sandbox);
  vm.runInContext(`${names.map(block).join("\n")}\nresult = { ${names.join(", ")} };`, sandbox);
  return { api: sandbox.result, sandbox };
}

// 固定换算：hp = s0 × 等级、其余四项 = s[i] × 等级 → 战力 = round((0.5×s0 + s1…s5) × 等级)。
const fakeStats = (mon, sid = mon.id, lv = mon.level) => {
  const s = data.species[String(sid)].s;
  return { hp: s[0] * lv, atk: s[1] * lv, def: s[2] * lv, spa: s[3] * lv, spd: s[4] * lv, spe: s[5] * lv };
};
const powerOf = (id, lv) => {
  const s = data.species[String(id)].s;
  return Math.round((s[0] * lv * 0.5) + (s[1] + s[2] + s[3] + s[4] + s[5]) * lv);
};

test("最值得练：队外候选练到上限后换下队里最弱的一只，队内候选标「已在队里」", () => {
  const { api } = sandboxWith(["monBattlePower", "monPowerAt", "growthLevelCap", "currentTeamMons", "trainingWorthReport", "trainingWorthHtml"], {
    DATA: data,
    species: (id) => data.species[String(id)] || null,
    battleStats: fakeStats,
    buddyLevelCap: () => 100,
    GROWTH_LEVEL_CAP: data.battle.maxLevel,
    availableTeamCandidates: (save) => save.mons,
    t: (key) => TEXT.zh[key] || key,
    escapeHtml: (value) => String(value),
  });
  const save = {
    team: ["1", "2"],
    mons: [
      { uid: "1", id: 1, level: 10 },
      { uid: "2", id: 25, level: 5 },
      { uid: "3", id: 1, level: 1 },
      { uid: "4", id: 2, level: 100 },
    ],
  };
  const report = api.trainingWorthReport(save);
  const p1 = powerOf(1, 10);
  const p2 = powerOf(25, 5);
  const cap1 = powerOf(1, 100);
  assert.equal(report.team.length, 2);
  assert.equal(report.weakest.uid, "2", "最弱是 Lv.5 的皮卡丘");
  assert.equal(report.weakest.power, p2);
  assert.equal(report.teamPower, p1 + p2);
  assert.equal(report.rows.some((row) => row.uid === "4"), false, "已到上限的不列");
  const outside = report.rows.find((row) => row.uid === "3");
  assert.ok(outside, "队外候选 3 要列入");
  assert.equal(outside.replaces.uid, "2", "换下队里最弱的");
  assert.equal(outside.projected, cap1);
  assert.equal(outside.gain, cap1 - p2);
  assert.equal(outside.levels, 99);
  assert.equal(outside.after, p1 + p2 - p2 + cap1);
  assert.ok(Math.abs(outside.teamGain - ((p1 + cap1) / (p1 + p2) - 1)) < 1e-12);
  assert.ok(Math.abs(outside.speed - (1 - (p1 + p2) / (p1 + cap1))) < 1e-12);
  const inside = report.rows.find((row) => row.uid === "1");
  assert.ok(inside, "队里还能练的也要列");
  assert.equal(inside.replaces, null, "队内候选不换人");
  assert.equal(inside.after, cap1 + p2);
  for (let i = 1; i < report.rows.length; i += 1) assert.ok(report.rows[i - 1].projected >= report.rows[i].projected, "按练满战力降序");

  const html = api.trainingWorthHtml(save);
  assert.ok(html.includes("换下 皮卡丘"));
  assert.ok(html.includes("已在队里"));
  assert.ok(html.includes(TEXT.zh.worthNote));
  assert.ok(html.includes("全队 +"));
  assert.ok(html.includes("平均清场约快"));
  // 空队只给提示。
  assert.ok(api.trainingWorthHtml({ team: [], mons: [] }).includes(TEXT.zh.worthEmpty));
});

test("培养方向：只升级 / 一步进化 / 进化后练满，条件与边际收益", () => {
  const ctx = {
    DATA: data,
    species: (id) => data.species[String(id)] || null,
    battleStats: fakeStats,
    buddyLevelCap: () => 20,
    GROWTH_LEVEL_CAP: data.battle.maxLevel,
    availableTeamCandidates: (save) => save.mons || [],
    evoItemName: (key) => ({ "thunder-stone": "雷之石" }[key] || key),
    t: (key) => TEXT.zh[key] || key,
    escapeHtml: (value) => String(value),
  };
  const { api } = sandboxWith(["monBattlePower", "monPowerAt", "growthLevelCap", "currentTeamMons", "growthOptionsFor", "growthDirectionReport", "growthDirectionHtml"], ctx);
  const bulbasaur = { uid: "1", id: 1, level: 10 };
  const save = { team: ["1", "2"], mons: [bulbasaur, { uid: "2", id: 25, level: 5 }], items: {} };

  const info = api.growthOptionsFor(save, bulbasaur);
  assert.equal(info.cap, 20);
  assert.equal(info.now, powerOf(1, 10));
  assert.equal(info.levelOnly, powerOf(1, 20));
  assert.equal(info.options.length, 1);
  const evo = info.options[0];
  assert.equal(evo.to, 2);
  assert.equal(evo.name, "妙蛙草");
  assert.equal(evo.evoLevel, 16, "不足进化等级时按进化等级算");
  assert.equal(evo.cond.kind, "level");
  assert.equal(evo.cond.level, 16);
  assert.equal(evo.atEvo, powerOf(2, 16));
  assert.equal(evo.maxed, powerOf(2, 20));
  assert.equal(evo.marginal, powerOf(2, 20) - powerOf(1, 20));
  assert.equal(evo.worth, true);

  const html = api.growthDirectionHtml(save);
  assert.ok(html.includes(`只升级到上限：${powerOf(1, 20)}`));
  assert.ok(html.includes("一步进化 妙蛙草 Lv.16"));
  assert.ok(html.includes("要先练到 Lv.16"));
  assert.ok(html.includes(`进化后练满 妙蛙草 Lv.20：${powerOf(2, 20)}`));
  assert.ok(html.includes(`比只升级多 +${powerOf(2, 20) - powerOf(1, 20)}`));
  assert.ok(html.includes(TEXT.zh.growthNote));

  // 缺道具：皮卡丘 → 雷之石。
  const pikachu = save.mons[1];
  const missing = api.growthOptionsFor(save, pikachu).options[0];
  assert.equal(missing.item, "thunder-stone");
  assert.equal(missing.have, 0);
  assert.equal(missing.cond.kind, "item");
  assert.equal(missing.ready, false);
  const htmlMissing = api.growthDirectionHtml(save);
  assert.ok(htmlMissing.includes("缺 雷之石（现有 0）"));
  const held = api.growthOptionsFor({ ...save, items: { "thunder-stone": 3 } }, pikachu).options[0];
  assert.equal(held.cond, null);
  assert.equal(held.ready, true);
  assert.ok(api.growthDirectionHtml({ ...save, items: { "thunder-stone": 3 } }).includes(TEXT.zh.growthCondOk));

  // 进化形态更弱（≈ 只升级）：不列为最佳，标 ≈。
  const weak = {
    ...data,
    species: { ...data.species, 26: { n: "弱形态", t: ["electric"], s: [1, 1, 1, 1, 1, 1], l: [] } },
  };
  const weakStats = (mon, sid = mon.id, lv = mon.level) => {
    const s = weak.species[String(sid)].s;
    return { hp: s[0] * lv, atk: s[1] * lv, def: s[2] * lv, spa: s[3] * lv, spd: s[4] * lv, spe: s[5] * lv };
  };
  const weakApi = sandboxWith(["monBattlePower", "monPowerAt", "growthLevelCap", "currentTeamMons", "growthOptionsFor", "growthDirectionReport", "growthDirectionHtml"], { ...ctx, DATA: weak, species: (id) => weak.species[String(id)] || null, battleStats: weakStats });
  const weakDir = weakApi.api.growthDirectionReport(save);
  const row = weakDir.rows.find((item) => item.id === 25);
  assert.equal(row.best, null, "不如只升级的不当作最佳");
  assert.equal(row.same.length, 1);
  assert.ok(weakApi.api.growthDirectionHtml(save).includes(TEXT.zh.growthSame));
});

test("分段模板：按回复点切段、保存核对、章节变化判 stale、队伍比对、清除", () => {
  const holder = { seq: [{ kind: "wild" }, { kind: "trainer" }, { kind: "heal", name: "宝可梦中心" }, { kind: "wild" }, { kind: "leader" }], team: ["1", "2"] };
  const ctx = {
    chapter: (index) => (Number(index) === 2 ? { index: 2, name: "常磐森林", region: "kanto" } : null),
    chapterBattleSequence: () => holder.seq,
    currentTeamMons: () => holder.team.map((uid) => ({ uid })),
    settings: { segmentTemplates: {} },
    saveSettings: () => { ctx.savedCount = (ctx.savedCount || 0) + 1; },
    log: () => {},
    readSave: () => ({ adv: { chapter: 2 }, team: holder.team }),
    sameUidSet: (a, b) => a.map(String).sort().join("|") === b.map(String).sort().join("|"),
    t: (key) => TEXT.zh[key] || key,
    escapeHtml: (value) => String(value),
  };
  ctx.settings = { segmentTemplates: {} };
  const { api } = sandboxWith(["chapterSegments", "segmentSignature", "segmentTemplateRecord", "segmentTemplateReport", "segmentTemplateHtml", "saveSegmentTemplate", "clearSegmentTemplate"], ctx);
  const model = api.chapterSegments({ adv: { chapter: 2 } }, 2);
  assert.equal(model.segments.length, 2);
  assert.deepEqual(
    model.segments.map((segment) => `${segment.battles}/${segment.wild}/${segment.trainers}/${segment.bosses}/${segment.heal}`).join(","),
    "2/1/1/0/宝可梦中心,2/1/0/1/",
  );
  assert.equal(model.total, 4);
  assert.equal(model.tailOpen, true);
  const sig = api.segmentSignature(model);

  const before = api.segmentTemplateReport({ adv: { chapter: 2 } }, 2);
  assert.equal(before.saved, null);
  assert.equal(before.ok, false);
  assert.equal(before.stale, false);
  assert.equal(before.rows.map((row) => row.savedBattles).join(","), ",");
  assert.ok(api.segmentTemplateHtml({ adv: { chapter: 2 } }).includes(TEXT.zh.segmentNoSaved));

  const saved = api.saveSegmentTemplate(2);
  assert.equal(saved.ok, true, "刚保存就应核对一致");
  assert.equal(saved.teamMatch, true);
  assert.ok(api.settings?.segmentTemplates?.["2"] || ctx.settings.segmentTemplates["2"], "模板写进 settings");
  const record = ctx.settings.segmentTemplates["2"];
  assert.equal(record.sig, sig);
  assert.equal(record.total, 4);
  assert.equal(record.team.join(","), "1,2");
  assert.equal(record.segments.length, 2);
  assert.ok(ctx.savedCount >= 1);

  const html = api.segmentTemplateHtml({ adv: { chapter: 2 } });
  assert.ok(html.includes("第 2 章 常磐森林 · 2 段 · 共 4 场"));
  assert.ok(html.includes("第 1 段 · 2 场（野 1 / 训 1 / 首领 0） · 之后回复：宝可梦中心 · 模板：2 场 ✓"));
  assert.ok(html.includes("第 2 段 · 2 场（野 1 / 训 0 / 首领 1） · 末尾（无回复点） · 模板：2 场 ✓"));
  assert.ok(html.includes(TEXT.zh.segmentOk));
  assert.ok(html.includes(TEXT.zh.segmentTeamOk));

  // 章节变了：第一段多一场野怪。
  holder.seq = [{ kind: "wild" }, { kind: "wild" }, { kind: "wild" }, { kind: "heal", name: "宝可梦中心" }, { kind: "wild" }, { kind: "leader" }];
  const stale = api.segmentTemplateReport({ adv: { chapter: 2 } }, 2);
  assert.equal(stale.ok, false);
  assert.equal(stale.stale, true);
  assert.equal(stale.rows[0].match, false);
  assert.equal(stale.rows[0].savedBattles, 2);
  assert.equal(stale.rows[0].battles, 3);
  const staleHtml = api.segmentTemplateHtml({ adv: { chapter: 2 } });
  assert.ok(staleHtml.includes("模板 2 场 ≠ 现在"));
  assert.ok(staleHtml.includes(TEXT.zh.segmentStale));

  // 队伍换了：模板一致但队伍不同。
  holder.seq = [{ kind: "wild" }, { kind: "trainer" }, { kind: "heal", name: "宝可梦中心" }, { kind: "wild" }, { kind: "leader" }];
  holder.team = ["1", "3"];
  const moved = api.segmentTemplateReport({ adv: { chapter: 2 } }, 2);
  assert.equal(moved.ok, true);
  assert.equal(moved.teamMatch, false);
  assert.ok(api.segmentTemplateHtml({ adv: { chapter: 2 } }).includes(TEXT.zh.segmentTeamDiff));

  assert.equal(api.clearSegmentTemplate(2), true);
  assert.equal(ctx.settings.segmentTemplates["2"], undefined);
  assert.equal(api.clearSegmentTemplate(2), false);
  assert.equal(api.chapterSegments({ adv: { chapter: 9 } }, 9), null, "没有章节数据返回 null");
});

test("迷你条位置：贴边 6px、纵向夹在视口内、重置回原位", () => {
  const makePanel = () => {
    const set = new Set();
    const props = {};
    return {
      set, props,
      classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), has: (c) => set.has(c) },
      style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } },
      querySelector: () => null,
    };
  };
  const panel = makePanel();
  const st = { miniPos: { side: "", x: 0, y: 0 } };
  const { api } = sandboxWith(["miniPositionOf", "applyMiniPosition"], {
    MINI_EDGE: 6,
    PANEL_ID: "pca-panel",
    settings: st,
    window: { innerWidth: 1000, innerHeight: 600 },
    document: { getElementById: () => panel, querySelector: () => null },
  });
  // 默认原位：不挂 floating 类、不留变量。
  api.applyMiniPosition();
  assert.equal(panel.classList.has("pca-mini-free"), false);
  assert.equal(Object.keys(panel.props).length, 0);

  st.miniPos = { side: "right", x: 0, y: 50 };
  api.applyMiniPosition();
  assert.equal(panel.classList.has("pca-mini-free"), true);
  assert.equal(panel.props["--pca-mini-x"], "574px", "1000 - 420 - 6");
  assert.equal(panel.props["--pca-mini-y"], "50px");

  st.miniPos = { side: "left", x: 0, y: 9999 };
  api.applyMiniPosition();
  assert.equal(panel.props["--pca-mini-x"], "6px");
  assert.equal(panel.props["--pca-mini-y"], "550px", "600 - 44 - 6");

  // 左贴边 + 负数 y。
  st.miniPos = { side: "left", x: 0, y: -20 };
  api.applyMiniPosition();
  assert.equal(panel.props["--pca-mini-y"], "6px");

  // 非法的 side 视为原位。
  st.miniPos = { side: "middle", x: 0, y: 10 };
  api.applyMiniPosition(panel);
  assert.equal(panel.classList.has("pca-mini-free"), false);
  assert.equal(panel.props["--pca-mini-x"], undefined);

  // 源码契约：拖动阈值 6px、松手吞 click、贴边 6px、尺寸变化跟着校正。
  const drag = block("bindMiniDrag");
  assert.ok(drag.includes("Math.hypot(dx, dy) < MINI_DRAG_THRESHOLD"));
  assert.ok(drag.includes("runtime.miniSuppressClickUntil = Date.now() + 400"));
  assert.ok(drag.includes('bar.addEventListener("pointerup", finish)'));
  assert.equal(drag.includes('addEventListener("click"'), false, "拖动绑定不碰 click");
  assert.ok(source.includes("const MINI_EDGE = 6;"));
  assert.ok(source.includes("const MINI_DRAG_THRESHOLD = 6;"));
  assert.ok(source.includes("if (Date.now() < Number(runtime.miniSuppressClickUntil || 0))"));
  assert.ok(source.includes("applyMiniPosition(panel);\n    bindMiniDrag(panel);"));
  assert.ok(source.includes("if (current) { applyDockPosition(current); applyMiniPosition(current); }"));
});

test("界面与只读契约：训练 / 推图两张卡挂进页签，双语文案齐全，只读函数不碰存档", () => {
  const keys = ["worthTitle", "worthTeam", "worthEmpty", "worthJoin", "worthReplace", "worthRow", "worthSpeed", "worthLevels", "worthNote",
    "growthTitle", "growthEmpty", "growthHead", "growthLevel", "growthStep", "growthMax", "growthCondOk", "growthCondItem", "growthCondLevel", "growthNoEvo", "growthSame", "growthNote",
    "segmentTitle", "segmentNone", "segmentHead", "segmentRow", "segmentHeal", "segmentLast", "segmentSaved", "segmentSavedDiff", "segmentUnsaved", "segmentTeamOk", "segmentTeamDiff", "segmentOk", "segmentStale", "segmentNoSaved", "segmentSave", "segmentCheck", "segmentClear", "segmentNote",
    "miniReset", "miniResetNote"];
  for (const key of keys) {
    assert.ok(TEXT.zh[key], `missing zh ${key}`);
    assert.ok(TEXT.en[key], `missing en ${key}`);
    assert.notEqual(TEXT.zh[key], TEXT.en[key], `${key} 需要英译`);
  }
  for (const needle of ['id="pca-train-worth"', 'id="pca-growth-dir"', 'id="pca-segment-out"', 'data-act="segment-save"', 'data-act="segment-check"', 'data-act="segment-clear"', 'data-act="mini-reset"',
    "renderTrainingInsights()", "renderSegmentTemplate()", "bindMiniDrag(panel)", "applyMiniPosition(panel)", ".pca-mini-free .pca-native-bar{position:fixed",
    'if (tab === "training") renderCandidatePool();', 'if (tab === "collect") renderSourcePanel();']) {
    assert.ok(source.includes(needle), `missing ${needle}`);
  }
  // 新块必须待在 weeklyRows 之前（renderWeekly / renderPanel 的切片沙盒不能被污染）。
  assert.ok(source.indexOf("261224.5：模拟测算") < source.indexOf("function weeklyRows(save, now = Date.now()) {"));
  assert.ok(block("renderCandidatePool").includes("try"));
  for (const name of ["monBattlePower", "monPowerAt", "growthLevelCap", "currentTeamMons", "trainingWorthReport", "trainingWorthHtml", "growthOptionsFor", "growthDirectionReport", "growthDirectionHtml", "renderTrainingInsights",
    "chapterSegments", "segmentSignature", "segmentTemplateRecord", "segmentTemplateReport", "segmentTemplateHtml", "renderSegmentTemplate", "miniPositionOf", "applyMiniPosition"]) {
    const body = block(name);
    assert.equal(/localStorage\.setItem|save\.\w+\s*=|pacedClick\(|\.click\(/.test(body), false, `${name} 不该碰存档或点控件`);
  }
  // 写盘只发生在 保存模板 / 清模板 / 重置 / 拖完松手 这几处，且走 saveSettings / 改 settings。
  assert.ok(block("saveSegmentTemplate").includes("saveSettings()"));
  assert.ok(block("clearSegmentTemplate").includes("saveSettings()"));
  assert.ok(block("resetMiniPosition").includes("saveSettings()"));
  assert.ok(block("bindMiniDrag").includes("saveSettings()"));
  assert.ok(source.includes('miniPos: { side: "", x: 0, y: 0 }'));
  assert.ok(source.includes("segmentTemplates: {}"));
});
