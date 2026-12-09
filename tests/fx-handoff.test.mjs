import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 真机 2026-12-10 00:13 用户：「进化的时候卡卡的」。
// 他在手动进化，脚本每隔一秒多点一次「点击继续」，两边一起点把每段动画掐成半截。
// 现在：你在这层点过一下，这一屏就归你，脚本连「跳过」都不碰；八秒没再动才收回来。
const source = fs.readFileSync(new URL('../dist/pokecatch-assistant.user.js', import.meta.url), 'utf8');

// 注意先跳过参数表：`tapThroughFx({ force = false } = {})` 里的 `{}` 会把括号计数带偏。
function block(name) {
  let at = source.indexOf('function ' + name + '(');
  assert.ok(at > 0, '找不到 ' + name);
  // async 函数要把 `async ` 一起带上，否则里面的 await 全成了非法语句。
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

function constant(name) {
  const at = source.indexOf('const ' + name + ' = ');
  assert.ok(at > 0, '找不到常量 ' + name);
  return source.slice(at, source.indexOf('\n', at));
}

function fakeLayer({ touched = false, touchedAt = null } = {}) {
  const dataset = {};
  if (touched) {
    dataset.pcaUser = '1';
    dataset.pcaUserAt = String(touchedAt ?? Date.now());
  }
  return {
    className: 'hatch-fx',
    dataset,
    classList: { contains: () => false },
    querySelector: () => null,
  };
}

function harness({ layer = fakeLayer(), busy = false } = {}) {
  const calls = { clicks: [], logs: [] };
  const runtime = { paused: false, busy, fxStep: "", fxHold: 0, fxAt: 0, fxWarned: "" };
  const sandbox = {
    settings: { autoTapFx: true },
    runtime,
    document: { querySelectorAll: () => [layer] },
    pacedClick: async (node, label) => { calls.clicks.push(label); return true; },
    sleep: async () => {},
    log: (message) => { calls.logs.push(message); },
    exclusive: async (_label, action) => { await action(); return true; },
    diagnostic: () => {},
    noteFxSkipped: () => {},
    nudgePointer: () => true,
    fxVisible: () => true,
    fxTapTarget: () => ({ className: 'hx-tap', textContent: '点击继续', matches: () => false }),
    FX_LAYERS: '.rc-fx, .hatch-fx, .lab-fx, .heal-fx, .gd-fx',
    FX_SKIP: '.fx-skip, .gd-skip',
    USER_TOUCH_KEY: 'pcaUser',
    USER_TOUCH_AT: 'pcaUserAt',
    USER_FX_HANDOFF_MS: 8_000,
    WeakSet,
    Date,
  };
  vm.createContext(sandbox);
  vm.runInContext(block('noteUserTouch') + '\n' + block('tapThroughFx')
    + '\nthis.api = { noteUserTouch, tapThroughFx };', sandbox);
  return { api: sandbox.api, runtime, calls, layer };
}

test('a layer the user touched is left alone — not even 「跳过」', async () => {
  const { api, calls } = harness({ layer: fakeLayer({ touched: true }) });
  assert.equal(await api.tapThroughFx(), true, 'still holds the tick so nothing else clicks through the veil');
  assert.deepEqual(calls.clicks, [], 'the assistant must not click at all');
  assert.deepEqual(calls.logs, ['这一屏你手动在点，助手先让开']);
});

test('the hand-off is announced once per layer, not every tick', async () => {
  const { api, calls } = harness({ layer: fakeLayer({ touched: true }) });
  await api.tapThroughFx();
  await api.tapThroughFx();
  await api.tapThroughFx();
  assert.equal(calls.logs.length, 1, calls.logs.join('|'));
  assert.deepEqual(calls.clicks, []);
});

test('eight quiet seconds hand it back so an idle overlay never stalls the run', async () => {
  const layer = fakeLayer({ touched: true, touchedAt: Date.now() - 9_000 });
  const { api, calls } = harness({ layer });
  assert.equal(await api.tapThroughFx(), true);
  assert.deepEqual(calls.clicks, ['点击继续'], 'the assistant takes it back');
  assert.equal(layer.dataset.pcaUser, undefined, 'and clears the mark');
  assert.match(calls.logs.join('|'), /八秒没动，助手接手/);
});

test('a layer nobody touched is tapped as before', async () => {
  const { api, calls } = harness();
  assert.equal(await api.tapThroughFx(), true);
  assert.deepEqual(calls.clicks, ['点击继续']);
  assert.deepEqual(calls.logs, []);
});

test('only real input marks a layer — the assistant\u2019s own synthetic clicks do not', () => {
  const layer = fakeLayer();
  const { api, runtime } = harness({ layer });
  // element.click() / 合成 PointerEvent 都是 isTrusted:false。
  api.noteUserTouch({ isTrusted: false, target: { closest: () => layer } });
  assert.equal(layer.dataset.pcaUser, undefined);
  assert.equal(runtime.userInputAt, undefined);

  api.noteUserTouch({ isTrusted: true, target: { closest: () => layer } });
  assert.equal(layer.dataset.pcaUser, '1');
  assert.ok(Number(layer.dataset.pcaUserAt) > 0);
  assert.ok(runtime.userInputAt > 0);
});

test('touching outside any cutscene layer leaves overlays to the assistant', () => {
  const layer = fakeLayer();
  const { api } = harness({ layer });
  api.noteUserTouch({ isTrusted: true, target: { closest: () => null } });
  assert.equal(layer.dataset.pcaUser, undefined, 'clicking the team screen must not freeze cutscenes');
});

test('the pointerdown listener is registered in the live page', () => {
  assert.ok(source.includes('document.addEventListener("pointerdown", (event) => {'));
  assert.ok(source.includes('noteUserTouch(event);'), 'the existing pointerdown hook must feed the marker');
  assert.ok(source.includes('document.addEventListener("keydown", noteUserTouch, true);'));
});
