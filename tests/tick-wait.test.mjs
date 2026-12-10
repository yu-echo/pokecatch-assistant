import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 261209.12 的真机自检：tick 平均 158.82 ms、最长 1856.0 ms。
// 那是墙钟时间，含 waitFor / pacedClick 里的 sleep —— 不拆开就没法判断该不该优化。
// 261209.13 起：sleep 攒等待耗时，timedTick 记「等游戏 / 计算 / 最长那拍的等待 / 计算峰值」。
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

const sleepSource = source.match(/const sleep = \(ms\) => new Promise\([\s\S]*?\n  \}\);/)?.[0];
assert.ok(sleepSource, '找不到 sleep 定义');

function tickHarness(tickBody) {
  const perf = {
    ticks: 0, tickMsTotal: 0, tickMsLast: 0, tickMsMax: 0, tickMsMaxWait: 0,
    tickCpuMsMax: 0, waitMs: 0, tickWaitMsTotal: 0,
  };
  const clock = { at: 0 };
  const sandbox = {
    perf,
    performance: { now: () => clock.at },
    tick: async () => { tickBody(clock, perf); },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block('timedTick')}\nresult = { timedTick };`, sandbox);
  return { api: sandbox.result, perf, clock };
}

test('sleep 把等待时间攒进 perf.waitMs', async () => {
  const perf = { waitMs: 0 };
  const clock = { at: 0 };
  const sandbox = {
    perf,
    performance: { now: () => clock.at },
    setTimeout: (fn) => { clock.at += 50; fn(); },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${sleepSource}\nresult = { sleep };`, sandbox);
  await sandbox.result.sleep(50);
  await sandbox.result.sleep(50);
  assert.equal(perf.waitMs, 100, '两次各 50 ms');
});

test('一拍里既等又算：等待与计算分开记', async () => {
  const { api, perf } = tickHarness((clock, p) => { clock.at += 30; p.waitMs += 10; });
  await api.timedTick();
  assert.equal(perf.ticks, 1);
  assert.equal(perf.tickMsTotal, 30);
  assert.equal(perf.tickWaitMsTotal, 10);
  assert.equal(perf.tickCpuMsMax, 20, '计算 = 墙钟 − 等待');
});

test('等待累计超过墙钟（并发 sleep）时夹到墙钟，计算不会算出负数', async () => {
  const { api, perf } = tickHarness((clock, p) => { clock.at += 30; p.waitMs += 100; });
  await api.timedTick();
  assert.equal(perf.tickWaitMsTotal, 30);
  assert.equal(perf.tickCpuMsMax, 0);
});

test('最长那一拍连它的等待量一起记下来', async () => {
  const { api, perf } = tickHarness((clock, p) => {
    clock.at += p.ticks === 0 ? 100 : 50;
    p.waitMs += p.ticks === 0 ? 80 : 10;
  });
  await api.timedTick();
  await api.timedTick();
  assert.equal(perf.tickMsMax, 100);
  assert.equal(perf.tickMsMaxWait, 80, '最长那拍等了 80 ms —— 慢的是等待不是计算');
  assert.equal(perf.tickCpuMsMax, 40, '计算峰值取两拍里较高的那个（100−80=20 与 50−10=40）');
});

test('自检的 tick 行写清了等游戏与计算', () => {
  const at = source.indexOf('section("性能")');
  assert.ok(at > 0, '自检缺性能段');
  const body = source.slice(at, at + 900);
  assert.match(body, /等游戏/);
  assert.match(body, /perf\.tickWaitMsTotal/);
  assert.match(body, /perf\.tickMsMaxWait/);
  assert.match(body, /perf\.tickCpuMsMax/);
});

test('日志体积保留一位小数，3 条日志不再显示 0 KB', () => {
  assert.match(source, /perf\.logBytes \/ 1024\)\.toFixed\(1\)/);
});
