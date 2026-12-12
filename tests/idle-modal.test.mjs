import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 真机 2026-12-10 03:41：捕获结算的「大舌贝 异色」图鉴卡挡在队伍页上。
// 自动伙伴练级去点卡片，点在遮罩上，等「宝可梦详情」六秒超时 → diagnostic → 安全暂停，
// 一停五小时没人知道。图鉴卡不属于全屏过场层（tapThroughFx 不管），tick 里也没有
// 统一关弹窗的出口 —— 这就是那条缝。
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

function harness({ modal = null, closes = true, userInputAt = 0, runtime = {}, choice = false } = {}) {
  const calls = { clicks: [], logs: [], dismissed: 0 };
  const state = { modal };
  const sandbox = {
    runtime: Object.assign({ paused: false, busy: false, userInputAt }, runtime),
    USER_FX_HANDOFF_MS: 8_000,
    MODAL_RETRY_MS: 20 * 60 * 1000,
    dangerModal: () => null,
    choiceModal: () => choice,
    document: { querySelector: () => state.modal },
    pacedClick: async (node, label) => { calls.clicks.push(label); return true; },
    sleep: async () => {},
    log: (message) => { calls.logs.push(message); },
  };
  // 关成功就把弹窗抹掉，模拟游戏真的收起了它。
  sandbox.dismissGameModal = async () => {
    calls.dismissed += 1;
    if (!closes) return false;
    state.modal = null;
    return true;
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block('dismissIdleModal')}\nthis.api = { dismissIdleModal };`, sandbox);
  return { api: sandbox.api, runtime: sandbox.runtime, calls, state };
}

test('no modal means the tick carries on', async () => {
  const { api, calls } = harness();
  assert.equal(await api.dismissIdleModal(), false);
  assert.equal(calls.dismissed, 0);
});

test('a stray 图鉴卡 is closed and the tick is held', async () => {
  const { api, calls } = harness({ modal: { className: 'dexcard-modal', textContent: '大舌贝 双壳贝宝可梦 继续' } });
  assert.equal(await api.dismissIdleModal(), true);
  assert.equal(calls.dismissed, 1);
  assert.deepEqual(calls.logs, []);
});

test('a modal the user just opened is left alone', async () => {
  const { api, calls } = harness({
    modal: { className: 'dexcard-modal', textContent: '大舌贝' },
    userInputAt: Date.now() - 1_000,
  });
  assert.equal(await api.dismissIdleModal(), true, 'still holds the tick');
  assert.equal(calls.dismissed, 0, 'but does not click');
});

test('eight seconds after the user stops touching, it is fair game again', async () => {
  const { api, calls } = harness({
    modal: { className: 'dexcard-modal', textContent: '大舌贝' },
    userInputAt: Date.now() - 9_000,
  });
  await api.dismissIdleModal();
  assert.equal(calls.dismissed, 1);
});

test('a modal that will not close is reported once and then backed off', async () => {
  const modal = { className: 'oc-modal', textContent: '要不要花宝石？' };
  const { api, calls, runtime } = harness({ modal, closes: false });
  await api.dismissIdleModal();
  assert.equal(calls.dismissed, 1);
  assert.equal(calls.logs.length, 1);
  assert.match(calls.logs[0], /关不掉/);
  assert.equal(runtime.autoSkip, "有个弹窗关不掉，等你处理");

  // 二十分钟内不再点第二次，也不再刷日志。
  await api.dismissIdleModal();
  await api.dismissIdleModal();
  assert.equal(calls.dismissed, 1);
  assert.equal(calls.logs.length, 1);

  // 过了退避窗口才重试。
  runtime.modalAt = Date.now() - 21 * 60 * 1000;
  await api.dismissIdleModal();
  assert.equal(calls.dismissed, 2);
});

test('the danger confirmations are never touched', async () => {
  const { api, calls } = harness({ modal: { className: 'oc-modal', textContent: 'delete' } });
  // dangerModal 返回真时直接放走。
  const guard = block('dismissIdleModal');
  assert.ok(guard.includes('if (dangerModal()) return false;'));
  assert.equal(await api.dismissIdleModal(), true);
  assert.equal(calls.dismissed, 1);
});

test('a modal that asks you to choose is never clicked on your behalf', async () => {
  // 真机 2026-12-12 日志：「有个弹窗点了关不掉：选择一位同伴 好友 星者无疆」。
  // 那是助手自己开的盟友选择框（.raid-dlg），通用关闭逻辑一点 .dc-x 就把它关了，
  // 正在等 [data-pick] 的那段代码当场超时；兜底的裸 button 还可能落在某个选项上。
  const { api, calls, runtime } = harness({ modal: { className: 'dexcard-modal raid-dlg' }, choice: true });
  assert.equal(await api.dismissIdleModal(), true, 'the tick is held so nothing clicks through the veil');
  assert.equal(calls.dismissed, 0, 'but the dialog itself is left alone');
  assert.equal(calls.clicks.length, 0);
  assert.match(runtime.autoSkip, /不替你乱点/);
  assert.equal(calls.logs.length, 1);

  // 只说一次，别每 tick 刷日志。
  await api.dismissIdleModal();
  await api.dismissIdleModal();
  assert.equal(calls.logs.length, 1);
  assert.equal(calls.dismissed, 0);
});

test('choiceModal recognises the ally picker by class and by its option buttons', () => {
  const fn = block('choiceModal');
  const sandbox = {
    document: {},
    log: () => {},
  };
  vm.createContext(sandbox);
  vm.runInContext(`${fn}\nthis.api = { choiceModal };`, sandbox);
  const { choiceModal } = sandbox.api;
  const node = (className, hit) => ({
    classList: { contains: (name) => className.split(' ').includes(name) },
    querySelector: (selector) => (hit && selector.includes(hit) ? {} : null),
  });
  assert.equal(choiceModal(null), false);
  assert.equal(choiceModal(node('dexcard-modal', null)), false, 'a plain dex card is still closable');
  assert.equal(choiceModal(node('dexcard-modal raid-dlg', null)), true, 'the ally dialog is recognised by class');
  assert.equal(choiceModal(node('dexcard-modal', '[data-pick]')), true, 'and by its option buttons');
  assert.equal(choiceModal(node('dexcard-modal', '.raid-allies')), true);
});

test('both tick branches route stray modals through the new exit', () => {
  const tick = source.slice(source.indexOf('  async function tick()'));
  const busy = tick.slice(0, tick.indexOf('    try {'));
  const rest = tick.slice(tick.indexOf('    try {'));
  assert.ok(busy.includes('if (await dismissIdleModal())'), 'a busy tick must clear the modal that blocks it');
  assert.ok(rest.includes('if (await dismissIdleModal())'), 'and an idle tick too');
  // 必须先处理过场层，再处理普通弹窗：过场在下、弹窗在上时，顺序反了会点空。
  assert.ok(busy.indexOf('tapThroughFx({ force: true })') < busy.indexOf('dismissIdleModal()'));
  assert.ok(rest.indexOf('await tapThroughFx()') < rest.indexOf('dismissIdleModal()'));
});

test('the buddy flow clears stray modals before it starts clicking cards', () => {
  const reveal = block('revealPokemonCard');
  const guard = reveal.indexOf('dismissGameModal()');
  assert.ok(guard > 0, 'it must clear the veil first');
  assert.ok(guard < reveal.indexOf('openScreen("team")'), 'and before switching screens');
});
