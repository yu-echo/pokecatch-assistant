import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 「图鉴进度」是按地区统计的，但游戏数据里每只并没有地区字段 ——
// 只能按「第一次出现在哪一章」推断。这里把推断和计数两块抠出来直接跑，
// 顺手锁住面板接线（卡片、复制按钮、双语键、renderStatus 里的调用）。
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
  species: { 1: {}, 2: {}, 3: {}, 4: {} },
  chapters: [
    { index: 0, region: "kanto", steps: [{ species: [1, 2] }, { species: [] }] },
    // 章节数据里物种可能有对象形式，两种都要认
    { index: 1, region: "johto", steps: [{ species: [{ id: 3 }] }] },
  ],
};
const REGION_ORDER = ["kanto", "johto"];

test("图鉴地区按首次出现的章节推断，对象形式的物种也要认", () => {
  const { dexRegionMap } = loadDexModule(DATA, REGION_ORDER);
  const map = dexRegionMap();
  assert.equal(map.get(1), "kanto");
  assert.equal(map.get(2), "kanto");
  assert.equal(map.get(3), "johto", "对象形式 {id} 没被认出来");
  assert.equal(map.get(4), undefined, "没在任何章节出现的物种不该硬塞地区");
});

test("图鉴进度按地区分桶，没地区的归到 other", () => {
  const { dexProgress } = loadDexModule(DATA, REGION_ORDER);
  const save = { dex: { 1: { caught: 1 }, 2: { caught: 2 }, 3: { caught: 0 }, 4: { caught: 0 } } };
  const info = dexProgress(save);
  assert.equal(info.total, 4);
  assert.equal(info.caught, 2);
  // 跨 vm 的数组原型不同，先摊平成本地数组再比
  assert.deepEqual([...info.missing], [3, 4], "缺失编号要升序，方便复制过去直接填");
  assert.equal(info.buckets.get("kanto").caught, 2);
  assert.equal(info.buckets.get("kanto").total, 2);
  assert.equal(info.buckets.get("johto").total, 1);
  assert.equal(info.other.total, 1, "第 4 只没有章节，得进 other");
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
  const handler = source.slice(source.indexOf('} else if (action === "dexcopy")'), source.indexOf('} else if (action === "dexcopy")') + 700);
  assert.ok(handler.includes("navigator.clipboard.writeText"), "复制按钮得真的写剪贴板");
  assert.equal(handler.includes("click("), false, "全文件只允许 pacedClick 里那一处程序化点击");
});
