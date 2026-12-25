import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 261224.7：家族图鉴 · 特殊形态说明（收集页只读卡片）。
// 基础编号 / 特殊形态划分、进化家族顺序、形态说明、搜索与 HTML 拼装各测一条。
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

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch]));

function api() {
  const names = [
    "speciesBaseDexNumber", "baseSpeciesIdOf", "specialFormIdsOf", "familyDexSummary", "familyMatchQuery",
    "evolutionStepText", "familyFormNote", "familyDexReport", "familyKindLabel", "familyOverviewHtml", "familyDexHtml",
    "evolutionFamily",
  ];
  const sandbox = {
    result: null,
    DATA: data,
    species: (id) => data.species[id] || null,
    speciesDisplayNumber: (id) => data.species[id]?.d || String(id).padStart(3, "0"),
    isCaught: (save, id) => Number(save?.dex?.[id]?.caught || 0) > 0,
    language: () => "zh",
    evoItemName: (key) => ({
      "water-stone": "水之石", "thunder-stone": "雷之石", "fire-stone": "火之石", "moon-stone": "月之石",
      "sun-stone": "日之石", "leaf-stone": "叶之石", "ice-stone": "冰之石", "shiny-stone": "光之石",
      "soothe-bell": "安抚之铃", "kings-rock": "王者之证", "metal-coat": "金属膜", "dragon-scale": "龙之鳞片",
    }[key] || key),
    UG_TYPE_ZH: { normal: "一般", fire: "火", water: "水", grass: "草", electric: "电", fairy: "妖精" },
    ugTypeLabels: (types) => (types || []).join("／"),
    escapeHtml,
    t: (key) => TEXT.zh[key] || key,
    runtime: { familyQuery: "", familyAnchor: null, familyForm: null },
  };
  vm.createContext(sandbox);
  vm.runInContext(`${names.map(block).join("\n")}\nresult = { ${names.join(", ")} };`, sandbox);
  return sandbox.result;
}

test("基础物种与特殊形态：721 个基础编号 + 189 个特殊形态，编号沿用基础全国编号", () => {
  const p = api();
  assert.equal(p.speciesBaseDexNumber(6), 6);
  assert.equal(p.speciesBaseDexNumber(70061), 6, "喷火龙 (Méga X) 的 d=6-A → 归 No.6");
  assert.equal(p.speciesBaseDexNumber(20101), 201, "未知图腾 B 归 No.201");
  assert.equal(p.speciesBaseDexNumber(201), 201, "未知图腾 A 本身就是基础条目");
  assert.equal(p.baseSpeciesIdOf(70061), 6);
  assert.equal(p.baseSpeciesIdOf(20101), 201);
  assert.equal(p.baseSpeciesIdOf(25), 25);
  assert.deepEqual(Array.from(p.specialFormIdsOf(6)), [70061, 70062]);
  assert.ok(p.specialFormIdsOf(201).includes(20101));
  assert.equal(p.specialFormIdsOf(201).includes(201), false, "基础条目不算自己的形态");
  const summary = p.familyDexSummary({ dex: { 25: { caught: 1 }, 70061: { caught: 1 } } });
  assert.equal(summary.base.total, 721);
  assert.equal(summary.forms.total, 189);
  assert.equal(summary.base.caught, 1);
  assert.equal(summary.forms.caught, 1);
  assert.equal(summary.base.missing.includes(25), false);
  assert.ok(summary.base.missing.includes(1));
  // 261225.1：SPECIALS 三只（Pika'Squette / 插画家皮卡丘 / 圣诞皮卡丘）挂在 25 号家族下面。
  assert.deepEqual(Array.from(p.specialFormIdsOf(25)), [90025, 90125, 90225]);
});

test("搜索：精确编号 / 基础编号 / 全名 / 前缀排前，属性兜底；形态可精确搜到", () => {
  const p = api();
  assert.equal(p.familyMatchQuery("").length, 0);
  assert.equal(p.familyMatchQuery("25")[0].id, 25);
  assert.equal(p.familyMatchQuery("#25")[0].id, 25);
  assert.equal(p.familyMatchQuery("70061")[0].id, 70061, "输入形态 id 直接命中该形态");
  const six = p.familyMatchQuery("6");
  assert.equal(six[0].id, 6, "基础编号命中喷火龙");
  assert.equal(six.some((hit) => hit.id === 70061), false, "基础编号不把两只 mega 混进候选");
  assert.equal(p.familyMatchQuery("皮卡丘")[0].id, 25);
  assert.equal(p.familyMatchQuery("圣诞皮卡丘")[0].id, 90125, "特殊个体按名字能搜到");
  assert.equal(p.familyMatchQuery("插画家皮卡丘")[0].id, 90225);
  assert.ok(p.familyMatchQuery("皮卡").length > 0 && p.familyMatchQuery("皮卡").every((hit) => hit.name.includes("皮卡")));
  const fairy = p.familyMatchQuery("fairy");
  assert.equal(fairy.length, 10, "属性匹配封顶 10 条");
  assert.ok(fairy.every((hit) => hit.rank === 5 && (data.species[hit.id].t || []).includes("fairy")));
  assert.ok(p.familyMatchQuery("妖精").length > 0, "中文属性名也能命中（名字里带 妖精 的优先）");
  assert.equal(p.familyMatchQuery("没有这只宝可梦").length, 0);
});

test("进化家族报告：按进化顺序列出成员、进化条件与每只的特殊形态", () => {
  const p = api();
  const save = { mons: [{ id: 6, uid: "a" }, { id: 70061, uid: "b" }], dex: { 6: { caught: 1, shiny: 1 }, 70061: { caught: 1, shiny: 1 } } };
  const report = p.familyDexReport(save, 6);
  assert.deepEqual(Array.from(report.nodes, (node) => node.id), [4, 5, 6], "喷火龙家族从根到终态");
  assert.equal(report.base.caught, 1, "只有 6 算已捕获");
  assert.equal(report.nodes[0].caught, false);
  const charizard = report.nodes[2];
  assert.equal(charizard.shiny, true);
  assert.equal(charizard.owned, 1, "mons 里只有一只普通喷火龙");
  assert.ok(charizard.evolutions.length === 0);
  assert.ok(report.nodes[0].evolutions[0].condition.includes("Lv."), "4→5 是等级进化");
  assert.ok(report.nodes[1].evolutions[0].condition.includes("Lv.36"), "5→6 标出等级");
  assert.deepEqual(Array.from(charizard.forms, (form) => form.id), [70061, 70062]);
  assert.equal(charizard.forms[0].caught, true);
  assert.equal(charizard.forms[0].shiny, true);
  assert.equal(charizard.forms[0].owned, 1);
  assert.equal(charizard.forms[1].caught, false);
  assert.ok(report.forms.total >= 2, "家族里所有形态都计入特殊形态统计");
  assert.ok(report.nodes.every((node) => node.forms.every((form) => typeof form.note === "string" && form.note.length > 10)));

  // 锚定形态：anchorForm 指向它，基础编号仍是 6。
  const formReport = p.familyDexReport({ dex: {} }, 70061);
  assert.equal(formReport.baseId, 6);
  assert.equal(formReport.anchorForm.id, 70061);
  assert.equal(formReport.anchorForm.kind, "mega");
  const baseReport = p.familyDexReport({ dex: {} }, 25);
  assert.equal(baseReport.anchorForm, null);
  assert.equal(baseReport.base.total, 3, "皮丘 → 皮卡丘 → 雷丘");
  const pikaNode = baseReport.nodes.find((node) => node.id === 25);
  assert.deepEqual(Array.from(pikaNode.forms, (form) => form.id), [90025, 90125, 90225], "25 号家族的特殊个体挂在皮卡丘下面");
  // 分支进化：伊布 8 个分支都在同一家族，条件带道具名。
  const eevee = p.familyDexReport({ dex: {} }, 133);
  assert.equal(eevee.nodes.length, 9);
  const eeveeNode = eevee.nodes.find((node) => node.id === 133);
  assert.equal(eeveeNode.evolutions.length, 8);
  assert.ok(eeveeNode.evolutions.some((step) => step.condition.includes("水之石")));
  assert.ok(p.familyDexReport({ dex: {} }, 99999) === null, "不存在的物种返回 null");
});

test("特殊形态说明：mega 带进化石、独占形态规则、已知家族补游戏内提示", () => {
  const p = api();
  const charizardite = data.mega.gems.find((gem) => gem.mega === 70061);
  const megaNote = p.familyFormNote(70061);
  assert.ok(megaNote.includes("喷火龙"), "写明基础物种");
  assert.ok(megaNote.includes(charizardite.name), "写出对应进化石中文名");
  assert.ok(megaNote.includes("一队最多一只超级进化"));
  const unownNote = p.familyFormNote(20101);
  assert.ok(unownNote.includes("未知图腾") && unownNote.includes("独立") && unownNote.includes("28 种"));
  const deoxysNote = p.familyFormNote(38601);
  assert.ok(deoxysNote.includes("独占形态") && deoxysNote.includes("诞生之岛"));
  const castformNote = p.familyFormNote(35101);
  assert.ok(castformNote.includes("飘浮泡泡") && castformNote.includes("天气"));
  const rotomNote = p.familyFormNote(47901);
  assert.ok(rotomNote.includes("洛托姆") && rotomNote.includes("固定事件"), "洛托姆电器形态提示固定事件");
  assert.equal(typeof p.familyFormNote(998877), "string");
  assert.equal(p.familyFormNote(998877), "");
});

test("界面拼装：家族节点、形态标签、选中说明与总览缺项都可渲染，且只读", () => {
  const p = api();
  const save = { mons: [{ id: 70061, uid: "x" }], dex: { 6: { caught: 1 }, 70061: { caught: 1, shiny: 1 } } };
  const report = p.familyDexReport(save, 6);
  const html = p.familyDexHtml(report, 70061);
  assert.ok(html.includes("pca-fd-node"));
  assert.ok(html.includes("喷火龙"));
  assert.ok(html.includes('data-family-form="70061"'));
  assert.ok(html.includes('class="pca-fd-form caught on"'), "选中且已捕获的形态要高亮");
  assert.ok(html.includes("超级进化"), "说明里带形态类别");
  assert.ok(html.includes("独立图鉴记录"));
  assert.ok(html.includes("#004"));
  assert.ok(html.includes("进化为"));
  const noSelect = p.familyDexHtml(report, null);
  assert.ok(noSelect.includes("普通形态：特殊形态在图鉴里单独记录"));
  const summary = p.familyDexSummary(save);
  const overview = p.familyOverviewHtml(summary, 5);
  assert.ok(overview.includes("基础物种：已捕获"));
  assert.ok((overview.match(/data-family-pick=/g) || []).length === 5);
});

test("界面接线与契约：卡片、搜索、点击、双语文案都在，渲染函数不写存档不点控件", () => {
  for (const key of ["familyTitle", "familyPlaceholder", "familyClear", "familyHint", "familyNoMatch", "familyPick",
    "familyStatBase", "familyStatForms", "familyStatShiny", "familyOverviewBase", "familyOverviewForms", "familyMissing",
    "familyAllCaught", "familyOwned", "familyShiny", "familyEvolvesTo", "familyKindMega", "familyKindSingle",
    "familyKindForm", "familyBaseNote", "familyNote"]) {
    assert.ok(TEXT.zh[key], `missing zh key ${key}`);
    assert.ok(TEXT.en[key], `missing en key ${key}`);
    assert.notEqual(TEXT.zh[key], TEXT.en[key], `key ${key} must be translated`);
  }
  assert.ok(source.includes('id="pca-family-search"'));
  assert.ok(source.includes('id="pca-family-out"'));
  assert.ok(source.includes('data-family-pick="${id}"'));
  assert.ok(source.includes('data-family-pick="${hit.id}"'));
  assert.ok(source.includes('data-family-form="${form.id}"'));
  assert.ok(source.includes('data-act="family-clear"'));
  assert.ok(source.includes('if (event.target.id === "pca-family-search")'));
  assert.ok(source.includes('runtime.familyForm = Number(familyForm.dataset.familyForm) || null;'));
  assert.ok(block("renderSourcePanel").includes("renderFamilyPanel();"), "切到收集页 / 重绘情报卡时要带上家族图鉴");
  assert.ok(source.includes('class="pca-card"><h4>${t("familyTitle")}</h4>'));
  for (const name of ["renderFamilyPanel", "familyDexReport", "familyDexSummary", "familyDexHtml", "familyFormNote", "familyOverviewHtml"]) {
    const body = block(name);
    assert.equal(/localStorage\.setItem|save\.\w+\s*=|pacedClick\(|\.click\(/.test(body), false, `${name} 必须保持只读`);
  }
});
