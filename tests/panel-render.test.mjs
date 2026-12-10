import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 真机 261209.13 自检（跑了 3300 拍）：tick 平均 46.93 ms（等游戏 34.61 · 计算 12.31），
// 面板渲染 3396 次 · 每日清单重算 3396 次 —— 平均每拍 1.03 次。
// 面板每拍都要走一遍 renderStatus，其中十几处 textContent 赋值与 querySelectorAll，
// 值大多没变却照样碰 DOM。这一版：写入去重 + 节点缓存 + 分段计时。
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

function textHarness() {
  const sandbox = { result: null };
  vm.createContext(sandbox);
  vm.runInContext(`${block('setText')}\nresult = { setText };`, sandbox);
  return sandbox.result;
}

test('setText：值没变就不碰 DOM', () => {
  const api = textHarness();
  let writes = 0;
  const node = { _text: '旧', get textContent() { return this._text; }, set textContent(value) { writes += 1; this._text = value; } };
  api.setText(node, '新');
  assert.equal(writes, 1);
  assert.equal(node.textContent, '新');
  api.setText(node, '新');
  api.setText(node, '新');
  assert.equal(writes, 1, '同样的值不重复写');
  api.setText(node, '又变了');
  assert.equal(writes, 2);
});

test('setText：null / undefined 写成空串，节点不存在不炸', () => {
  const api = textHarness();
  const node = { textContent: 'x' };
  api.setText(node, null);
  assert.equal(node.textContent, '');
  api.setText(node, undefined);
  assert.equal(node.textContent, '');
  api.setText(node, 0);
  assert.equal(node.textContent, '0');
  assert.doesNotThrow(() => api.setText(null, 'x'));
});

function nodesHarness() {
  const sandbox = { result: null };
  vm.createContext(sandbox);
  vm.runInContext(`${block('statusNodes')}\nresult = { statusNodes };`, sandbox);
  return sandbox.result;
}

test('statusNodes：同一块面板只查一次 DOM', () => {
  const api = nodesHarness();
  let queries = 0;
  const panel = {
    querySelectorAll(selector) {
      queries += 1;
      return [{ selector }];
    },
  };
  const first = api.statusNodes(panel, '[data-status="mode"]');
  const second = api.statusNodes(panel, '[data-status="mode"]');
  assert.equal(queries, 1, '第二次走缓存');
  assert.equal(first, second, '同一个数组');
  api.statusNodes(panel, '[data-status="target"]');
  assert.equal(queries, 2, '不同选择器各查一次');
});

test('statusNodes：面板重建（换对象）后重新查询，不留过期引用', () => {
  const api = nodesHarness();
  const oldPanel = { querySelectorAll: () => [{ tag: 'old' }] };
  const newPanel = { querySelectorAll: () => [{ tag: 'new' }] };
  assert.equal(api.statusNodes(oldPanel, '[data-status="mode"]')[0].tag, 'old');
  assert.equal(api.statusNodes(newPanel, '[data-status="mode"]')[0].tag, 'new');
});

test('renderStatus 里没有裸的 querySelectorAll / textContent 赋值', () => {
  const body = block('renderStatus');
  assert.equal(/panel\.querySelectorAll\(/.test(body), false, '全部走 statusNodes');
  assert.equal(/\.textContent = /.test(body), false, '全部走 setText');
  assert.match(body, /statusNodes\(panel, /);
  assert.match(body, /setText\(/);
  assert.match(body, /perf\.statusMs \+=/);
  assert.match(body, /perf\.statusRuns \+= 1/);
});

test('waitFor 记下最长的一次等待是谁', async () => {
  const perf = { slowestWaitMs: 0, slowestWaitLabel: '' };
  const clock = { at: 0 };
  const sandbox = {
    perf,
    Date: { now: () => clock.at },
    sleep: async (ms) => { clock.at += ms; },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block('noteSlowWait')}\n${block('waitFor')}\nresult = { waitFor };`, sandbox);
  const { waitFor } = sandbox.result;

  let probes = 0;
  clock.at = 0;
  await waitFor(() => { probes += 1; return probes > 2 ? 'ok' : null; }, { label: '短等待', timeout: 1_000, interval: 10 });
  assert.equal(perf.slowestWaitLabel, '短等待');

  // 更长的一次覆盖记录
  let tries = 0;
  clock.at = 0;
  await waitFor(() => { tries += 1; return tries > 5 ? 'ok' : null; }, { label: '远征结算', timeout: 5_000, interval: 100 });
  assert.equal(perf.slowestWaitLabel, '远征结算');
  assert.ok(perf.slowestWaitMs >= 500);

  // 更短的不会覆盖
  clock.at = 0;
  await waitFor(() => 'ok', { label: '更短的', timeout: 1_000, interval: 10 });
  assert.equal(perf.slowestWaitLabel, '远征结算', '只记最长');
});

test('waitFor 超时也记一笔（超时本身就是最长的那种等待）', async () => {
  const perf = { slowestWaitMs: 0, slowestWaitLabel: '' };
  const clock = { at: 0 };
  const sandbox = {
    perf,
    Date: { now: () => clock.at },
    sleep: async (ms) => { clock.at += ms; },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block('noteSlowWait')}\n${block('waitFor')}\nresult = { waitFor };`, sandbox);
  await assert.rejects(() => sandbox.result.waitFor(() => null, { label: '等不到的东西', timeout: 400, interval: 100 }), /等不到的东西/);
  assert.equal(perf.slowestWaitLabel, '等不到的东西');
});

test('自检里能看到面板三段耗时与最长等待', () => {
  const at = source.indexOf('section("性能")');
  const body = source.slice(at, at + 2_500);
  assert.match(body, /put\("面板耗时"/);
  assert.match(body, /perf\.statusMs/);
  assert.match(body, /perf\.dailyMs/);
  assert.match(body, /perf\.weeklyMs/);
  assert.match(body, /put\("最长等待"/);
  assert.match(body, /perf\.slowestWaitLabel/);
});
