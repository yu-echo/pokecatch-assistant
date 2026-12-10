import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 日志原来只在内存里（上限 80 条），刷新一次页面现场就没了 —— 找 bug 全靠截图。
// 261209.12 起：每条带 mode / tick / seq / 版本号，默认落盘（可关），上限 200/500/1000。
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

function logHarness({ persist = true, limit = 500, stored = null, mode = 'push', ticks = 7, setItemThrows = false } = {}) {
  const store = new Map();
  if (stored !== null) store.set('pca.logs.v1', stored);
  const timers = [];
  let rendered = 0;
  const sandbox = {
    LOG_KEY: 'pca.logs.v1',
    LOG_RENDER_LINES: 200,
    LOG_FLUSH_DELAY: 8000,
    VERSION: '261209.12',
    settings: { persistLogs: persist, logLimit: limit },
    perf: { ticks },
    runtime: {
      logs: [], logSeq: 0, logDirty: false, logFlushTimer: null,
      logRenderQueued: false, logPersistFailed: false, mode,
    },
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { if (setItemThrows) throw new Error('QuotaExceededError'); store.set(key, String(value)); },
      removeItem: (key) => { store.delete(key); },
    },
    console: { log() {}, error() {} },
    performance: { now: (() => { let at = 0; return () => { at += 1; return at; }; })() },
    renderLog: () => { rendered += 1; },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`
    ${block('logLimitFrom')}
    ${block('logLimit')}
    ${block('isLogItem')}
    ${block('scheduleLogRender')}
    ${block('logsPersistable')}
    ${block('scheduleLogFlush')}
    ${block('flushLogs')}
    ${block('loadPersistedLogs')}
    ${block('logsAsText')}
    ${block('clearLogs')}
    ${block('log')}
    result = { log, flushLogs, loadPersistedLogs, logsAsText, clearLogs, logLimit };
  `, sandbox);
  return {
    api: sandbox.result, runtime: sandbox.runtime, store, timers, sandbox,
    rendered: () => rendered,
    flushTimers: () => timers.filter((timer) => timer.ms === 8000),
  };
}

test('每条日志都带模式、第几拍、序号和版本号', () => {
  const { api, runtime } = logHarness({ mode: 'combined', ticks: 42 });
  api.log('第一件事');
  api.log('出事了', 'error');
  assert.equal(runtime.logs.length, 2);
  const [second, first] = runtime.logs;
  assert.equal(first.message, '第一件事');
  assert.equal(first.level, 'info');
  assert.equal(first.mode, 'combined');
  assert.equal(first.tick, 42);
  assert.equal(first.seq, 1);
  assert.equal(first.v, '261209.12');
  assert.equal(second.level, 'error');
  assert.equal(second.seq, 2, '序号递增');
  assert.ok(first.at <= second.at);
});

test('内存里按上限截断，不会无限长', () => {
  const { api, runtime } = logHarness({ limit: 200 });
  for (let i = 0; i < 260; i += 1) api.log(`第 ${i} 条`);
  assert.equal(runtime.logs.length, 200);
  assert.equal(runtime.logs[0].message, '第 259 条', '最新的在最前');
});

test('落盘是标脏加节流：八秒后才写，同一拍里只挂一个定时器', () => {
  const { api, store, flushTimers } = logHarness();
  api.log('甲');
  api.log('乙');
  api.log('丙');
  assert.equal(store.get('pca.logs.v1'), undefined, '还没到点，不写盘');
  assert.equal(flushTimers().length, 1, '三条日志只挂一个写盘定时器');
  flushTimers()[0].fn();
  const saved = JSON.parse(store.get('pca.logs.v1'));
  assert.equal(saved.length, 3);
  assert.deepEqual(saved.map((item) => item.message), ['丙', '乙', '甲']);
});

test('刷新页面以后日志还在，顺序不乱', () => {
  const first = logHarness();
  first.api.log('推图开始');
  first.api.log('换队');
  first.flushTimers()[0].fn();

  const second = logHarness({ stored: first.store.get('pca.logs.v1') });
  const restored = second.api.loadPersistedLogs();
  assert.equal(restored, 2);
  assert.equal(second.runtime.logs.map((item) => item.message).join('|'), '换队|推图开始');
  // 接着写，新日志接在最前面
  second.api.log('刷新后的新日志');
  assert.equal(second.runtime.logs[0].message, '刷新后的新日志');
  assert.equal(second.runtime.logs.length, 3);
});

test('另一个标签页的日志不会被抹掉', () => {
  const other = JSON.stringify([
    { at: 1000, message: '别的标签页', level: 'info', seq: 9 },
    { at: 500, message: '更早的', level: 'info', seq: 8 },
  ]);
  const { api, store, flushTimers } = logHarness({ stored: other });
  api.log('本标签页');
  flushTimers()[0].fn();
  const saved = JSON.parse(store.get('pca.logs.v1'));
  const messages = saved.map((item) => item.message);
  assert.ok(messages.includes('别的标签页'), '别人的还在');
  assert.ok(messages.includes('本标签页'));
  assert.equal(saved.length, 3, '不重复');
});

test('盘上是脏数据时不炸，恢复 0 条', () => {
  for (const bad of ['{"a":1}', '[1,"x",null,{"at":"nope"}]', 'not json at all', '[]']) {
    const { api, runtime } = logHarness({ stored: bad });
    assert.equal(api.loadPersistedLogs(), 0, bad);
    assert.equal(runtime.logs.length, 0);
  }
});

test('关掉开关：不写盘、不恢复', () => {
  const { api, store, flushTimers, runtime } = logHarness({ persist: false });
  api.log('只留内存');
  assert.equal(flushTimers().length, 0, '不挂写盘定时器');
  assert.equal(store.get('pca.logs.v1'), undefined);
  assert.equal(runtime.logs.length, 1, '内存里照旧有');

  const off = logHarness({ persist: false, stored: JSON.stringify([{ at: 1, message: '旧的', level: 'info' }]) });
  assert.equal(off.api.loadPersistedLogs(), 0, '关着就不读');
});

test('清空日志：内存和盘上一起清', () => {
  const { api, runtime, store, flushTimers } = logHarness();
  api.log('一条');
  flushTimers()[0].fn();
  assert.ok(store.get('pca.logs.v1'));
  api.clearLogs();
  assert.equal(runtime.logs.length, 0);
  assert.equal(store.get('pca.logs.v1'), undefined);
});

test('导出文本带版本、模式、第几拍', () => {
  const { api } = logHarness({ mode: 'roaming', ticks: 12 });
  api.log('抓到一只');
  api.log('超时了', 'error');
  const text = api.logsAsText();
  const lines = text.split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /×/);
  assert.match(lines[0], /v261209\.12/);
  assert.match(lines[0], /roaming/);
  assert.match(lines[0], /tick 12/);
  assert.match(lines[0], /超时了/);
  assert.match(lines[1], /抓到一只/);
});

test('配额满了只降级成内存日志，不把助手搞崩', () => {
  const { api, runtime, flushTimers } = logHarness({ setItemThrows: true });
  api.log('一条');
  assert.doesNotThrow(() => flushTimers()[0].fn());
  assert.equal(runtime.logPersistFailed, true);
  assert.equal(runtime.logs.length, 1, '内存里的还在');
});

test('上限只有 200 / 500 / 1000 三个值，脏值回落 500', () => {
  const good = logHarness({ limit: 200 });
  assert.equal(good.api.logLimit(), 200);
  const weird = logHarness({ limit: 99999 });
  assert.equal(weird.api.logLimit(), 500);
  const missing = logHarness({ limit: undefined });
  assert.equal(missing.api.logLimit(), 500);
});

test('面板上有开关、上限、导出和清空；关页面时补写一次', () => {
  assert.match(source, /data-setting="persistLogs"/);
  assert.match(source, /data-select-setting="logLimit"/);
  for (const act of ['log-copy', 'log-download', 'log-clear']) {
    assert.ok(source.includes(`data-act="${act}"`), '缺按钮 ' + act);
  }
  assert.match(source, /pagehide/);
  assert.match(source, /visibilityState === "hidden"/);
  assert.match(source, /slice\(0, LOG_RENDER_LINES\)/, '面板画 200 条而不是 60 条');
  assert.match(source, /SELF_CHECK_LOG_LINES = 15/);
  for (const key of ['logArchive', 'persistLogs', 'persistLogsNote', 'logLimitLabel', 'logCopy', 'logDownload', 'logClear']) {
    assert.ok(source.split(key).length - 1 >= 2, '中英两套文案都要有 ' + key);
  }
});

test('全文件只有 pacedClick 一处调用 click()', () => {
  const calls = source.split('\n').filter((line) => /\.click\(\)/.test(line));
  assert.equal(calls.length, 1, '下载日志也必须走 dispatchEvent，全文件只留 pacedClick 一处');
  assert.match(calls[0], /element\.click\(\)/);
});
