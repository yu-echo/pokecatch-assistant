import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 真机 2026-12-10 日志：同一只伙伴被连着记了两次「自动伙伴」——
//   13:28:33 / 13:28:37 摔角鹰人 Lv.33/47
//   13:35:35 / 13:36:21 花洁夫人 Lv.47/52（其间 13:35:43 还换了队）
// 根因：setBuddyThroughGame 里「按钮已经写着已设置」时既不点也不复核，直接返回成功，
// exclusive() 只看「有没有抛错」，于是 manageBuddy 照样 log 一条「自动伙伴」。
// 按钮说的不算，存档说了才算 —— 这里把三件事钉死：
//   ① 按钮已按下时不能点（会把伙伴取消），但必须复核存档；
//   ② 游戏没认这次设置 → 记一条、十分钟退避，绝不谎报成功；
//   ③ 同一只刚设成功，一分钟内不再折腾。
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

const candidate = { mon: { uid: 'u-9', id: 671, level: 47 }, cap: 52, power: 513 };

// manageBuddy 沙盒：只关心它怎么判断成功，不真的点页面。
function buddySandbox({ saveBuddyUid = 'u-1', setResult = true, afterUid = null, speciesName = '花洁夫人' } = {}) {
  const now = { at: 1_000_000 };
  const sandbox = {
    runtime: { lastBuddyCheckAt: 0, buddyStatus: '', buddyBlockUntil: 0, buddySetUid: '', buddySetAt: 0 },
    settings: { autoBuddy: true, buddyScope: 'all' },
    species: () => ({ n: speciesName }),
    bestBuddyCandidate: () => candidate,
    buddyStatusText: () => '状态',
    t: (key) => key,
    language: () => 'zh',
    readSave: () => ({ buddy: { uid: afterUid ?? saveBuddyUid } }),
    exclusive: async (_label, action) => { await action(); return setResult; },
    setBuddyThroughGame: async () => setResult,
    log: (message, level) => { sandbox.logs.push({ message, level }); },
    logs: [],
    Date: { now: () => now.at },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${block('manageBuddy')}\nresult = { manageBuddy };`,
    sandbox,
  );
  return { api: sandbox.result, runtime: sandbox.runtime, logs: sandbox.logs, now, save: { buddy: { uid: saveBuddyUid } } };
}

test('游戏认了这次设置：记一条「自动伙伴」', async () => {
  const { api, logs, runtime, save } = buddySandbox({ saveBuddyUid: 'u-1', afterUid: 'u-9' });
  assert.equal(await api.manageBuddy(save), true);
  assert.equal(logs.length, 1);
  assert.match(logs[0].message, /自动伙伴：花洁夫人/);
  assert.equal(logs[0].level, undefined);
  assert.equal(runtime.buddySetUid, 'u-9');
});

test('按钮点了、exclusive 也没抛错，但存档没换人：不谎报，十分钟退避', async () => {
  const { api, logs, runtime, save } = buddySandbox({ saveBuddyUid: 'u-1', afterUid: 'u-1' });
  assert.equal(await api.manageBuddy(save), false);
  assert.equal(logs.length, 1);
  assert.match(logs[0].message, /游戏没认这次设置（花洁夫人）/);
  assert.equal(logs[0].level, 'error');
  assert.equal(runtime.buddySetUid, '', '没成功就不记「刚设过」');
  // 退避期内再来一次：直接返回，日志不刷屏
  const before = logs.length;
  assert.equal(await api.manageBuddy(save), false);
  assert.equal(logs.length, before, '退避期内不重复尝试');
});

test('退避十分钟后才再试', async () => {
  const { api, logs, runtime, now, save } = buddySandbox({ saveBuddyUid: 'u-1', afterUid: 'u-1' });
  await api.manageBuddy(save);
  now.at += 9 * 60_000;
  await api.manageBuddy(save);
  assert.equal(logs.length, 1, '九分钟还在退避');
  now.at += 2 * 60_000;
  await api.manageBuddy(save);
  assert.equal(logs.length, 2, '十一分钟后再试一次');
});

test('同一只刚设成功、转眼被游戏换回来：五分钟内不再折腾', async () => {
  const { api, logs, runtime, now, save } = buddySandbox({ saveBuddyUid: 'u-1', afterUid: 'u-9' });
  await api.manageBuddy(save);
  assert.equal(logs.length, 1);
  // 游戏把伙伴换回 u-1，候选还是 u-9
  const again = { buddy: { uid: 'u-1' } };
  now.at += 4 * 60_000;
  assert.equal(await api.manageBuddy(again), false);
  assert.equal(logs.length, 1, '五分钟内不重复设');
  now.at += 2 * 60_000;
  await api.manageBuddy(again);
  assert.equal(logs.length, 2, '冷却过了再设一次');
});

test('存档里已经是候选那只：什么都不做', async () => {
  const { api, logs, save } = buddySandbox({ saveBuddyUid: 'u-9', afterUid: 'u-9' });
  assert.equal(await api.manageBuddy(save), false);
  assert.equal(logs.length, 0);
});

test('setBuddyThroughGame：按钮已按下时不点，但必须复核存档', async () => {
  const clicks = [];
  const sandbox = {
    revealPokemonCard: async () => ({ card: { id: 'card' }, search: null, quickPacing: {} }),
    pacedClick: async (node, label) => { clicks.push(label); },
    waitFor: async (getter, options) => {
      const value = getter();
      if (!value) throw new Error(`等待${options?.label || '页面状态'}超时`);
      return value;
    },
    readSave: () => ({ buddy: { uid: 'u-1' } }),
    species: () => ({ n: '花洁夫人' }),
    language: () => 'zh',
    document: {
      querySelectorAll: () => [{ querySelector: (selector) => (selector === '.dc-buddy' ? toggle : null) }],
    },
    log: (message) => { sandbox.logs.push(message); },
    logs: [],
    result: null,
  };
  const toggle = {
    getAttribute: (name) => (name === 'aria-pressed' ? 'true' : null),
    querySelector: () => null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block('setBuddyThroughGame')}\nresult = { setBuddyThroughGame };`, sandbox);

  // 存档里 buddy 还是别人 → 按钮写着已设置也不算数
  const kept = await sandbox.result.setBuddyThroughGame({ uid: 'u-9', id: 671 });
  assert.equal(kept, false, '按钮说的不算，存档说了才算');
  assert.ok(!clicks.some((label) => /设置伙伴/.test(label)), '按钮已按下时不能再点（会取消伙伴）');

  // 存档里确实是它 → 成功
  sandbox.readSave = () => ({ buddy: { uid: 'u-9' } });
  const ok = await sandbox.result.setBuddyThroughGame({ uid: 'u-9', id: 671 });
  assert.equal(ok, true);
});

test('setBuddyThroughGame：按钮没按下时点一下，并等存档换人', async () => {
  const clicks = [];
  const sandbox = {
    revealPokemonCard: async () => ({ card: { id: 'card' }, search: null, quickPacing: {} }),
    pacedClick: async (node, label) => { clicks.push(label); },
    waitFor: async (getter) => { const value = getter(); if (!value) throw new Error('超时'); return value; },
    readSave: () => ({ buddy: { uid: 'u-9' } }),
    species: () => ({ n: '花洁夫人' }),
    language: () => 'zh',
    document: {
      querySelectorAll: () => [{ querySelector: (selector) => (selector === '.dc-buddy' ? toggle : null) }],
    },
    result: null,
  };
  const toggle = { getAttribute: () => 'false', querySelector: () => null };
  vm.createContext(sandbox);
  vm.runInContext(`${block('setBuddyThroughGame')}\nresult = { setBuddyThroughGame };`, sandbox);
  assert.equal(await sandbox.result.setBuddyThroughGame({ uid: 'u-9', id: 671 }), true);
  assert.ok(clicks.some((label) => /设置伙伴/.test(label)), '没按下就要点');
});

test('安装页两秒内只开一次：点一次「更新」不会弹两个标签', () => {
  const opened = [];
  const sandbox = {
    UPDATE_URL: 'https://example.test/raw.user.js',
    VERSION: '261209.12',
    runtime: { remoteVersion: '261209.13' },
    GM_openInTab: (url) => { opened.push(['gm', url]); },
    window: { open: (url) => { opened.push(['win', url]); } },
    log: () => {},
    Date: { now: (() => { let at = 100_000; return () => at; })() },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `let lastUpdateOpenedAt = 0;\n${block('openUpdatePage')}\nresult = { openUpdatePage };`,
    sandbox,
  );
  sandbox.result.openUpdatePage();
  sandbox.result.openUpdatePage();
  assert.equal(opened.length, 1, '同一刻只开一个');
  assert.equal(opened[0][0], 'gm', '有 GM_openInTab 就不走 window.open 兜底');
});
