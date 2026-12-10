import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 「优化 100 倍」先量后改：readSave() 全文件一百多处调用，一轮 tick 里十几二十次，
// 每次都把整份存档 JSON.parse 一遍。基准（.cache/bench-save.mjs）：
//   111 KB ≈ 0.65 ms/次 · 272 KB ≈ 1.65 ms/次 · 702 KB ≈ 3.56 ms/次
// 缓存按**原始字符串**命中：游戏一存盘 raw 就变，下一次读自然拿到新对象，语义不变。
const source = fs.readFileSync(new URL('../dist/pokecatch-assistant.user.js', import.meta.url), 'utf8');

function block(name) {
  let at = source.indexOf('function ' + name + '(');
  assert.ok(at > 0, '找不到 ' + name);
  if (source.slice(at - 6, at) === 'async ') at -= 6;
  let paren = 0;
  let pi = source.indexOf('(', at);
  for (; pi < source.length; pi += 1) {
    if (source[pi] === '(') paren += 1;
    else if (source[pi] === ')') { paren -= 1; if (!paren) break; }
  }
  let depth = 0;
  let i = source.indexOf('{', pi);
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') { depth -= 1; if (!depth) break; }
  }
  return source.slice(at, i + 1);
}

const goodSave = (chapter = 87) => JSON.stringify({
  adv: { chapter, unlocked: chapter + 1 },
  mons: [{ uid: 'a', id: 1, level: 5 }],
  dex: { 1: { caught: 1 } },
  team: ['a'],
  teamSets: { list: [['a']] },
});

function saveHarness(initial) {
  const store = { raw: initial, reads: 0 };
  const sandbox = {
    SAVE_KEY: 'gachamon-save-v1',
    perf: { readSaveCalls: 0, saveParses: 0, saveBytes: 0 },
    localStorage: { getItem: () => { store.reads += 1; return store.raw; } },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`
    let saveCacheRaw = null;
    let saveCacheValue = null;
    let saveRevision = 0;
    ${block('readSave')}
    ${block('saveRev')}
    result = { readSave, saveRev };
  `, sandbox);
  return { api: sandbox.result, perf: sandbox.perf, store };
}

test('同一份存档读二十次，只解析一次', () => {
  const { api, perf, store } = saveHarness(goodSave());
  const first = api.readSave();
  for (let i = 0; i < 19; i += 1) assert.equal(api.readSave(), first, '同一个对象');
  assert.equal(perf.saveParses, 1);
  assert.equal(perf.readSaveCalls, 20);
  assert.equal(api.saveRev(), 1);
  assert.equal(store.reads, 20, 'getItem 每次照旧调 —— 新鲜度不靠缓存');
});

test('两个上下文各读各的，互不串缓存', () => {
  const { api, perf } = saveHarness(goodSave(87));
  const other = saveHarness(goodSave(88));
  const first = api.readSave();
  const third = other.api.readSave();
  assert.equal(first.adv.chapter, 87);
  assert.equal(third.adv.chapter, 88);
  assert.equal(perf.saveParses, 1);
  assert.equal(other.perf.saveParses, 1);
});

test('存档变了以后同一个上下文里也是新对象', () => {
  const { api, perf, store } = saveHarness(goodSave(87));
  const first = api.readSave();
  store.raw = goodSave(88);
  const second = api.readSave();
  assert.notEqual(second, first);
  assert.equal(second.adv.chapter, 88);
  assert.equal(perf.saveParses, 2);
  assert.equal(api.saveRev(), 2);
});

test('缓存不改变内容：和直接 parse 一模一样', () => {
  const raw = goodSave(50);
  const { api } = saveHarness(raw);
  assert.deepEqual(JSON.parse(JSON.stringify(api.readSave())), JSON.parse(raw));
});

test('结构不兼容照旧报错，而且不污染缓存', () => {
  const { api, perf, store } = saveHarness(JSON.stringify({ adv: {}, mons: [], dex: {}, team: {} }));
  assert.throws(() => api.readSave(), /游戏存档结构不兼容/);
  assert.throws(() => api.readSave(), /游戏存档结构不兼容/, '坏存档不缓存，每次都重新判');
  assert.equal(perf.saveParses, 0, '没通过校验的不进缓存');
  store.raw = goodSave();
  const ok = api.readSave();
  assert.equal(ok.adv.chapter, 87);
  assert.equal(perf.saveParses, 1);
});

test('没有存档照旧报找不到游戏存档', () => {
  const { api } = saveHarness(null);
  assert.throws(() => api.readSave(), /找不到游戏存档/);
});

// 缓存出来的对象是共享的：谁往 save 上写，别的调用点就跟着错。
// 全文件扫一遍，抓到赋值 / 原地改数组 / delete 就红。
test('全文件没有任何一处往存档对象上写', () => {
  const lines = source.split('\n');
  const writes = [];
  lines.forEach((line, index) => {
    const code = line.replace(/\/\/.*$/, '');
    if (/\bsave(\.[A-Za-z_$][\w$]*|\[[^\]]+\])+\s*(=[^=>]|\+\+|--)/.test(code)) writes.push(`${index + 1}: ${line.trim()}`);
    if (/\bsave(\.[A-Za-z_$][\w$]*)*\.(push|pop|splice|sort|reverse|shift|unshift|fill)\s*\(/.test(code)) writes.push(`${index + 1}: ${line.trim()}`);
    if (/\bdelete\s+save[.[]/.test(code) || /Object\.assign\(\s*save\b/.test(code)) writes.push(`${index + 1}: ${line.trim()}`);
  });
  assert.deepEqual(writes, [], '存档必须只读 —— 缓存共享同一个对象');
});

// 计时包在 tick 外面，不动 tick 本体（测试都按 `async function tick()` 定位它的分支）。
test('timedTick 给每一拍计时', async () => {
  const perf = { ticks: 0, tickMsTotal: 0, tickMsMax: 0, tickMsLast: 0 };
  let ticksRun = 0;
  const sandbox = {
    perf,
    performance: { now: (() => { let at = 0; return () => { at += 5; return at; }; })() },
    tick: async () => { ticksRun += 1; },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block('timedTick')}\nresult = { timedTick };`, sandbox);
  await sandbox.result.timedTick();
  await sandbox.result.timedTick();
  assert.equal(ticksRun, 2);
  assert.equal(perf.ticks, 2);
  assert.equal(perf.tickMsLast, 5);
  assert.equal(perf.tickMsMax, 5);
  assert.equal(perf.tickMsTotal, 10);
});

test('tick 抛错也照样记一拍', async () => {
  const perf = { ticks: 0, tickMsTotal: 0, tickMsMax: 0, tickMsLast: 0 };
  const sandbox = {
    perf,
    performance: { now: () => 0 },
    tick: async () => { throw new Error('boom'); },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block('timedTick')}\nresult = { timedTick };`, sandbox);
  await assert.rejects(() => sandbox.result.timedTick(), /boom/);
  assert.equal(perf.ticks, 1);
});

test('自检里有一把尺子：tick 耗时 + 调用次数 vs 解析次数', () => {
  const at = source.indexOf('section("性能")');
  assert.ok(at > 0, '自检缺性能段');
  const body = source.slice(at, at + 700);
  assert.match(body, /perf\.ticks/);
  assert.match(body, /perf\.readSaveCalls/);
  assert.match(body, /perf\.saveParses/);
});
