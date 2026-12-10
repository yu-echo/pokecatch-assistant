import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 真机 2026-12-10：异色团体战在 `adv.event.raid` 里跑了很久，助手只会干等 + 二十分钟
// 报一次「还没收尾」；同一时段「自动远征：等待远征结算超时」直接把整条自动化暂停。
// 用户原话：
//   「这个为啥超时了，异色就是打的比较慢，只要左上角这个进度有变化就行」。
// 所以这里盯两件事：
//   ① 团体战判的是「进度有没有在动」（存档里的 loops / 保底 n / tries / clears），
//      不是「打了几分钟」；
//   ② 远征结算层没弹出来是软失败 —— 记一条、退避十分钟，绝不允许抛异常去按暂停。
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

// ── ① 进度签名 ────────────────────────────────────────────────────────
function raidSandbox() {
  const sandbox = {
    runtime: {
      raidProgress: null,
      raidProgressKey: '',
      raidProgressAt: 0,
      raidStuckLogged: '',
    },
    language: () => 'zh',
    log: (message, level) => { sandbox.logs.push({ message, level }); },
    logs: [],
  };
  vm.createContext(sandbox);
  vm.runInContext(
    [block('raidProgressOf'), block('raidProgressKey'), block('raidProgressText'), block('noteRaidProgress')].join('\n')
    + '\nthis.api = { raidProgressOf, raidProgressKey, raidProgressText, noteRaidProgress };',
    sandbox,
  );
  return { api: sandbox.api, runtime: sandbox.runtime, logs: sandbox.logs };
}

const raidSave = (over = {}) => ({
  adv: { event: { raid: { id: 327, reg: 'sinnoh', date: '2026-12-10', loops: 11, ...over.raid } } },
  raids: {
    tries: 42,
    clears: 7,
    pity: { sinnoh: { n: 75, date: '2026-12-10', ...over.pity } },
  },
});

test('no raid running means no progress to watch', () => {
  const { api } = raidSandbox();
  assert.equal(api.raidProgressOf({ adv: {} }), null);
  assert.equal(api.raidProgressKey(null), '');
  assert.equal(api.raidProgressText(null), '');
});

test('the gauge number and the try counter come straight out of the save', () => {
  const { api } = raidSandbox();
  const progress = api.raidProgressOf(raidSave());
  assert.equal(progress.region, 'sinnoh');
  assert.equal(progress.id, 327);
  assert.equal(progress.pity, 75);
  assert.equal(progress.pityMax, 150);
  assert.equal(progress.loops, 11);
  assert.equal(api.raidProgressText(progress), '75/150 · 第 12 次');
});

// 保底表是按地区按天记的：昨天的 149 不该被当成今天已经快满。
test('a gauge stamped with another day is not today’s progress', () => {
  const { api } = raidSandbox();
  assert.equal(api.raidProgressOf(raidSave({ pity: { n: 149, date: '2026-12-09' } })).pity, 0);
});

test('any of the four counters moving changes the signature', () => {
  const { api } = raidSandbox();
  const base = api.raidProgressKey(api.raidProgressOf(raidSave()));
  assert.equal(base, api.raidProgressKey(api.raidProgressOf(raidSave())));
  assert.notEqual(base, api.raidProgressKey(api.raidProgressOf(raidSave({ raid: { loops: 12 } }))));
  assert.notEqual(base, api.raidProgressKey(api.raidProgressOf(raidSave({ pity: { id: 327, n: 76 } }))));
  assert.notEqual(base, api.raidProgressKey(api.raidProgressOf(raidSave({ pity: { n: 75, date: '2026-12-11' } }))));
});

test('the first sample just starts the clock', () => {
  const { api, runtime, logs } = raidSandbox();
  api.noteRaidProgress(raidSave(), 1_000);
  assert.equal(runtime.raidProgressAt, 1_000);
  assert.equal(runtime.raidStuckLogged, '');
  assert.deepEqual(logs, []);
});

test('a slow raid that is still moving is never called stuck', () => {
  const { api, runtime, logs } = raidSandbox();
  // 异色打得慢是常态：十分钟里只多了两次尝试，照样算活着。
  api.noteRaidProgress(raidSave({ raid: { loops: 10 } }), 0);
  api.noteRaidProgress(raidSave({ raid: { loops: 11 } }), 9 * 60_000);
  api.noteRaidProgress(raidSave({ raid: { loops: 12 } }), 18 * 60_000);
  assert.equal(runtime.raidProgressAt, 18 * 60_000);
  assert.deepEqual(logs, [], 'no complaint while the counter moves');
});

test('ten flat minutes logs once, not every tick', () => {
  const { api, runtime, logs } = raidSandbox();
  api.noteRaidProgress(raidSave(), 0);
  api.noteRaidProgress(raidSave(), 5 * 60_000);
  assert.deepEqual(logs, [], 'five minutes is still normal');
  api.noteRaidProgress(raidSave(), 11 * 60_000);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].level, 'error');
  assert.match(logs[0].message, /十分钟没有推进/);
  assert.match(logs[0].message, /75\/150/);
  const key = runtime.raidStuckLogged;
  assert.ok(key);
  api.noteRaidProgress(raidSave(), 12 * 60_000);
  api.noteRaidProgress(raidSave(), 40 * 60_000);
  assert.equal(logs.length, 1, 'the same signature only complains once');
});

test('progress after a stall arms the watchdog again', () => {
  const { api, runtime, logs } = raidSandbox();
  api.noteRaidProgress(raidSave(), 0);
  api.noteRaidProgress(raidSave(), 11 * 60_000);
  assert.equal(logs.length, 1);
  api.noteRaidProgress(raidSave({ raid: { loops: 12 } }), 12 * 60_000);
  assert.equal(runtime.raidStuckLogged, '');
  assert.equal(runtime.raidProgressAt, 12 * 60_000);
  // 又平了十分钟 → 允许再报一条（换了一段停滞，不是同一条复读）。
  api.noteRaidProgress(raidSave({ raid: { loops: 12 } }), 23 * 60_000);
  assert.equal(logs.length, 2);
});

// ── ② 线路：tick / 时间阀 / 面板都接上了 ──────────────────────────────
test('the tick branch feeds the watchdog before it returns', () => {
  const at = source.indexOf('if (save.adv?.event?.raid) {');
  assert.ok(at > 0);
  const body = source.slice(at, at + 700);
  assert.match(body, /noteRaidProgress\(save, Date\.now\(\), raidCardGauge\(\)\)/);
  assert.match(body, /return;/);
});

test('the candy / bloc valve waits on progress, not on a fixed twenty minutes', () => {
  const at = source.indexOf('if (save?.adv?.event?.raid) {\n      runtime.dailyRaidScreenAt ||= now;');
  assert.ok(at > 0, '找不到团体战时间阀');
  const body = source.slice(at, at + 900);
  assert.match(body, /noteRaidProgress\(save, now, raidCardGauge\(\)\)/);
  assert.match(body, /runtime\.raidProgressAt/);
  assert.match(body, /20 \* 60_000/);
  assert.match(body, /没有推进/);
});

test('the panel shows the raid gauge instead of a flat zero', () => {
  assert.match(source, /if \(raidEvent\) \{\n      const raidProgress = raidProgressOf\(save, raidCardGauge\(\)\);/);
  assert.match(source, /attemptText = raidProgressText\(raidProgress\)/);
});

// ── ②b 左上角那张卡才是准的 ───────────────────────────────────────────
// 真机 2026-12-10 12:35：卡片上 `102 / 150`，面板却写 `0/150 · 第 1 次`。
// 存档里的 `raids.pity` 没对上（字段/日期口径），所以以卡片为准。
function gaugeSandbox(cardHtml) {
  const sandbox = {
    document: {
      querySelector: (selector) => {
        if (selector !== '#chapter-btn') return null;
        if (cardHtml == null) return null;
        const card = {
          querySelector: (inner) => (inner === '.ac-pity b' || inner === '.ac-lvl' ? { textContent: cardHtml } : null),
        };
        return card;
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block('raidCardGauge')}\nthis.api = { raidCardGauge };`, sandbox);
  return sandbox.api;
}

test('the left-top card is read as the gauge the player sees', () => {
  // 跨 vm 上下文的对象原型不同，只比字段。
  const { n, max } = gaugeSandbox('102 / 150').raidCardGauge();
  assert.equal(n, 102);
  assert.equal(max, 150);
  const spaced = gaugeSandbox(' 12 /150 ').raidCardGauge();
  assert.equal(spaced.n, 12);
  assert.equal(spaced.max, 150);
});

test('a full gauge shows its own words, so it counts as full', () => {
  const full = gaugeSandbox('Prête !').raidCardGauge();
  assert.equal(full.n, 150);
  assert.equal(full.max, 150);
});

test('a chapter card (Niv. 100) or a missing card is not a gauge', () => {
  assert.equal(gaugeSandbox('Niv. 100').raidCardGauge(), null);
  assert.equal(gaugeSandbox(null).raidCardGauge(), null);
  assert.equal(gaugeSandbox('').raidCardGauge(), null);
});

test('the card overrides a save that disagrees', () => {
  const { api } = raidSandbox();
  const progress = api.raidProgressOf(raidSave(), { n: 102, max: 150 });
  assert.equal(progress.pity, 102);
  assert.equal(progress.pityMax, 150);
  assert.equal(api.raidProgressText(progress), '102/150 · 第 12 次');
});

test('the try counter is left out when the save does not carry one', () => {
  const { api } = raidSandbox();
  const progress = api.raidProgressOf(raidSave({ raid: { loops: undefined } }), { n: 102, max: 150 });
  assert.equal(progress.loops, 0);
  assert.equal(api.raidProgressText(progress), '102/150');
});

test('a gauge that ticks over counts as progress for the watchdog', () => {
  const { api, runtime, logs } = raidSandbox();
  api.noteRaidProgress(raidSave(), 0, { n: 100, max: 150 });
  api.noteRaidProgress(raidSave(), 9 * 60_000, { n: 101, max: 150 });
  assert.equal(runtime.raidProgressAt, 9 * 60_000);
  assert.deepEqual(logs, []);
  // 卡片不动了十分钟才允许说一句。
  api.noteRaidProgress(raidSave(), 20 * 60_000, { n: 101, max: 150 });
  assert.equal(logs.length, 1);
  assert.match(logs[0].message, /101\/150/);
});

// ── ②c 打完把具体计数打出来（用户 12:38：「打完之后要把具体的计数输出来」）──
function summaryText(save, gauge = null) {
  const sandbox = {
    language: () => 'zh',
    t: (key) => ({ sinnoh: '神奥' }[key] || key),
    species: (id) => ({ 327: { n: '钳尾蝎' } }[id] || null),
  };
  vm.createContext(sandbox);
  vm.runInContext(
    [block('raidProgressOf'), block('raidSummaryText')].join('\n')
    + '\nthis.api = { raidProgressOf, raidSummaryText };',
    sandbox,
  );
  return sandbox.api.raidSummaryText(sandbox.api.raidProgressOf(save, gauge));
}

test('the closing line carries the real counts', () => {
  assert.equal(
    summaryText(raidSave(), { n: 102, max: 150 }),
    '神奥 · 钳尾蝎 | 保底 102/150 | 今日第 12 次 | 累计 42 局 · 抓到 7',
  );
});

test('no try count is invented when the save has none', () => {
  assert.equal(
    summaryText(raidSave({ raid: { loops: undefined } }), { n: 102, max: 150 }),
    '神奥 · 钳尾蝎 | 保底 102/150 | 累计 42 局 · 抓到 7',
  );
  assert.equal(summaryText(null), '');
});

test('the tick logs that summary when the raid screen goes away', () => {
  const at = source.indexOf('if (runtime.raidProgress) {\n        log(`异色团体战结束：');
  assert.ok(at > 0, '找不到收尾那句');
  const tail = source.slice(at, at + 420);
  assert.match(tail, /raidSummaryText\(runtime\.raidProgress\)/);
  assert.match(tail, /runtime\.raidProgress = null;/);
});

function collectHarness({ settleAfter = Infinity, takeStays = true } = {}) {
  const calls = { clicks: [], logs: [], dismissed: 0, waits: [] };
  let clicks = 0;
  let modal = null;
  const take = { name: 'take' };
  const bay = { querySelector: () => (takeStays || clicks === 0 ? take : null) };
  const sandbox = {
    runtime: { ugCollectBlockUntil: 0 },
    document: {
      querySelector: (selector) => {
        if (selector === '.oc-modal.ug-back') return modal;
        if (selector.startsWith('.ug-bay')) return bay;
        return null;
      },
    },
    UG_BAY: '.ug-bay[data-bay]',
    pacedClick: async (node, label) => {
      calls.clicks.push(label);
      clicks += 1;
      if (clicks >= settleAfter) modal = { name: 'settle' };
      return true;
    },
    // 真 waitFor 会等到真超时；测试里拿不到就当场抛，抛出来的文案和语义一样。
    waitFor: async (getter, { label = '状态', timeout = 0 } = {}) => {
      calls.waits.push({ label, timeout });
      const value = getter();
      if (value) return value;
      throw new Error(`等待${label}超时`);
    },
    sleep: async () => {},
    log: (message, level = 'info') => { calls.logs.push({ message, level }); },
    dismissGameModal: async () => { calls.dismissed += 1; modal = null; return true; },
    ugBayTake: null,
  };
  sandbox.ugBayTake = (root) => root?.querySelector('.ug-veil-in [data-ug-take]') || null;
  vm.createContext(sandbox);
  vm.runInContext(`${block('ugCollectBay')}\nthis.api = { ugCollectBay };`, sandbox);
  return { api: sandbox.api, runtime: sandbox.runtime, calls };
}

test('a settlement that shows up is dismissed as before', async () => {
  const { api, calls } = collectHarness({ settleAfter: 1 });
  assert.equal(await api.ugCollectBay('0'), true);
  assert.equal(calls.clicks.length, 1);
  assert.equal(calls.dismissed, 1);
  assert.deepEqual(calls.logs, []);
});

test('a slow settlement gets a second click and a longer wait', async () => {
  const { api, calls } = collectHarness({ settleAfter: 2 });
  assert.equal(await api.ugCollectBay('1'), true);
  assert.equal(calls.clicks.length, 2);
  assert.equal(calls.dismissed, 1);
  assert.deepEqual(calls.waits.filter((item) => item.label === '远征结算').map((item) => item.timeout), [8_000, 12_000]);
  assert.equal(calls.logs.length, 1, 'the first miss is logged so the user can see it');
});

test('never showing up is a soft failure: one log, ten-minute backoff, no throw', async () => {
  const { api, calls, runtime } = collectHarness({ settleAfter: Infinity });
  const started = Date.now();
  assert.equal(await api.ugCollectBay('2'), false);
  assert.equal(calls.clicks.length, 2, 'it did not give up after one click');
  assert.equal(calls.dismissed, 0);
  assert.ok(runtime.ugCollectBlockUntil >= started + 9 * 60_000, 'backed off for ten minutes');
  const last = calls.logs.at(-1);
  assert.equal(last.level, 'error');
  assert.match(last.message, /没领到/);
  assert.match(last.message, /十分钟后再试/);
});

// 按钮被游戏重绘掉了 = 其实已经收下，只是结算层没弹。这一趟不能漏记。
test('a vanished take button counts as collected, even without the layer', async () => {
  const { api, calls, runtime } = collectHarness({ settleAfter: Infinity, takeStays: false });
  assert.equal(await api.ugCollectBay('3'), true);
  assert.equal(runtime.ugCollectBlockUntil, 0, 'no backoff for a collect that worked');
  assert.match(calls.logs.at(-1).message, /已收下/);
});

test('the collect loop stops on the first soft failure instead of retrying every bay', () => {
  const at = source.indexOf('for (let guard = 0; guard < 6; guard += 1) {');
  assert.ok(at > 0);
  const body = source.slice(at, at + 420);
  assert.match(body, /ugCollectBlockUntil/);
  assert.match(body, /const done = await ugCollectBay\(bay\.dataset\.bay\)/);
  assert.match(body, /if \(!done\) break;/);
});
