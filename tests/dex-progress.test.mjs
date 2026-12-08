import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 「图鉴进度」是按地区统计的，但游戏数据里每只并没有地区字段 —— 只能倒推：
// 章节地区 → area → 遭遇表 / 栖息表，再加神兽区与进化链继承。
// 这里把推断和计数两块抠出来直接跑，顺手锁住面板接线（卡片、复制按钮、双语键）。
const source = fs.readFileSync(new URL("../src/template.user.js", import.meta.url), "utf8");

function loadDexModule(DATA, REGION_ORDER) {
  const start = source.indexOf("  let dexRegionCache = null;");
  assert.ok(start > 0, "找不到图鉴进度模块");
  const end = source.indexOf("  function renderDexProgress", start);
  assert.ok(end > start, "图鉴进度模块的收尾没找到");
  const block = source.slice(start, end);
  const context = {
    DATA,
    REGION_ORDER,
    isCaught: (save, id) => Number(save.dex?.[id]?.caught || 0) > 0,
  };
  vm.runInNewContext(`${block}\nthis.dexProgress = dexProgress; this.dexRegionMap = dexRegionMap;`, context);
  return context;
}

const DATA = {
  species: { 1: {}, 2: {}, 3: {}, 4: {}, 5: {}, 6: {} },
  chapters: [
    // 章节 0：既点名了物种，也带了 area；物种有对象形式
    { index: 0, region: "kanto", steps: [{ areas: ["kanto-route-1-area"], species: [1] }, { species: [{ id: 3 }] }] },
    { index: 1, region: "johto", steps: [{ areas: ["johto-route-29-area"], species: [] }] },
  ],
  // 4 只在遭遇表里，5 只在栖息表里，6 只以进化形态出现
  encounters: { "johto-route-29-area": [[4, 2, 3, 10, "walk"]] },
  habitats: { "Route 29|johto-route-29-area": { base: { 5: 10 }, night: {} } },
  specialZones: [{ id: 2, region: "hoenn" }],
  evolutions: { 5: [{ to: 6, level: 30 }] },
};
const REGION_ORDER = ["kanto", "johto", "hoenn"];

test("图鉴地区靠四条线索倒推：章节点名 / 遭遇表 / 栖息表 / 神兽区", () => {
  const { dexRegionMap } = loadDexModule(DATA, REGION_ORDER);
  const map = dexRegionMap();
  assert.equal(map.get(1), "kanto", "章节里点名的没认出来");
  assert.equal(map.get(3), "kanto", "对象形式 {id} 没被认出来");
  assert.equal(map.get(4), "johto", "area 的遭遇表没被用上");
  assert.equal(map.get(5), "johto", "栖息表键里的 area 没被反查到地区");
  assert.equal(map.get(2), "hoenn", "神兽区自带 region 没用上");
});

test("只在进化形态出现的物种跟着亲代走", () => {
  const { dexRegionMap } = loadDexModule(DATA, REGION_ORDER);
  assert.equal(dexRegionMap().get(6), "johto", "进化链继承断了，图鉴会把进化形态丢进其他");
});

test("图鉴进度按地区分桶，推不出地区的归到 other", () => {
  const { dexProgress, dexRegionMap } = loadDexModule(DATA, REGION_ORDER);
  const save = { dex: { 1: { caught: 1 }, 2: { caught: 3 } } };
  const info = dexProgress(save);
  assert.equal(info.total, 6);
  assert.equal(info.caught, 2);
  // 跨 vm 的数组原型不同，先摊平成本地数组再比
  assert.deepEqual([...info.missing], [3, 4, 5, 6], "缺失编号要升序，方便复制过去直接填");
  assert.equal(info.buckets.get("kanto").total, 2);
  assert.equal(info.buckets.get("johto").caught, 0);
  assert.equal(info.buckets.get("hoenn").caught, 1);

  // 碰上真正推不出来的（这里 1 号先从图里摘掉），必须落进 other 而不是算成某个地区
  const orphan = { species: { 9: {} }, chapters: [], encounters: {}, habitats: {}, specialZones: [], evolutions: {} };
  const lonely = loadDexModule(orphan, REGION_ORDER).dexProgress({ dex: {} });
  assert.equal(dexRegionMap().size, 6, "第一次跑完要缓存住，不然每 tick 都要重推");
  assert.equal(lonely.other.total, 1);
  assert.equal(lonely.buckets.get("kanto").total, 0);
});

test("图鉴进度靠指纹缓存，抓了新的一只必须重算", () => {
  const { dexProgress } = loadDexModule(DATA, REGION_ORDER);
  const before = dexProgress({ dex: { 1: { caught: 1 } } });
  assert.equal(before.caught, 1);
  // 同一份 dex 再算一次，拿的是缓存
  assert.equal(dexProgress({ dex: { 1: { caught: 1 } } }), before);
  const after = dexProgress({ dex: { 1: { caught: 1 }, 2: { caught: 1 } } });
  assert.equal(after.caught, 2, "指纹变了还发旧结果，面板就会一直显示旧的");
});

test("图鉴进度卡接进了收集页，且只有只读操作", () => {
  assert.ok(source.includes('<div id="pca-dex-progress"'), "收集页没有图鉴进度卡");
  assert.ok(source.includes('data-act="dexcopy"'), "缺「复制缺失编号」按钮");
  assert.ok(source.includes("renderDexProgress(save);"), "renderStatus 没调渲染");
  // 双语键都要有，不然英文界面会漏字
  assert.ok(source.includes('dexProgress: "图鉴进度"') && source.includes('dexProgress: "Pokédex progress"'), "缺双语文案");
  assert.ok(source.includes('dexCopyMissing: "复制缺失编号"') && source.includes('dexCopyMissing: "Copy missing numbers"'));
  const at = source.indexOf('} else if (action === "dexcopy")');
  assert.ok(at > 0, "复制按钮没接上点击");
  const handler = source.slice(at, at + 700);
  assert.ok(handler.includes("navigator.clipboard.writeText"), "复制按钮得真的写剪贴板");
  assert.equal(handler.includes("click("), false, "全文件只允许 pacedClick 里那一处程序化点击");
});
