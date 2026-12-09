import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 真机 2026-12-09 21:00「规划缺失图鉴：等待进入章节87超时」：
// 地图上点了「进入」，游戏没切章，脚本干等十秒后报错；下一轮又算出同一个目标，十秒后再撞一次。
// 这里把地图做成可失效的：`failGo` 次点击不生效，用来验证「重选 → 再点」和十分钟退避。
const source = fs.readFileSync(new URL('../dist/pokecatch-assistant.user.js', import.meta.url), 'utf8');

function loadAssistant({ chapterIndex = 87, unlocked = 88, failGo = 0 } = {}) {
  const actions = [];
  const logs = [];
  const map = { failGo, rows: 0, goClicks: 0 };
  const save = {
    lastTick: new Date(2026, 11, 9, 21).getTime(),
    adv: { chapter: chapterIndex - 1, unlocked, badges: [], nodes: [], node: 0, gifts: {} },
    mons: [], dex: {}, team: [], items: {}, roam: { at: {} },
  };
  const settings = { language: 'zh', regionScope: 'all', customRegions: [], manualTargets: [] };

  const enter = () => {
    map.goClicks += 1;
    if (map.failGo > 0) { map.failGo -= 1; return; } // 点了没反应：地图重绘瞬间 onclick 还没挂上
    save.adv.chapter = chapterIndex;
  };
  // 刚点过的那一行里的按钮（新帧），和文档级的同名按钮（可能是上一帧的残影）分开记 id。
  const rowButton = { id: 'go-row', disabled: false, click: enter };
  const docButton = { id: 'go-doc', disabled: false, click: enter };
  const row = { id: 'row', click() { map.rows += 1; }, querySelector: () => rowButton };

  const document = {
    querySelector(selector) {
      if (selector === '#screen-map.active' || selector === '#screen-map.active #map-root') return {};
      if (selector === `#side-chapter`) return { id: 'side-chapter', click() {} };
      if (selector === `.rg.open[data-rg="kalos"]`) return { id: 'region', click() {} };
      if (selector === `.mp-row[data-ch="${chapterIndex}"]`) return row;
      if (selector === `.mp-go[data-go="${chapterIndex}"]`) return docButton;
      return null;
    },
  };

  const context = {
    window: {}, document, structuredClone, setTimeout, clearTimeout,
    console: { log() {}, error() {} },
    localStorage: { getItem: (key) => JSON.stringify(key === 'gachamon-save-v1' ? save : settings) },
  };
  const marker = '  if (document.readyState === "loading")';
  assert.ok(source.includes(marker));
  const probe = `
  globalThis.p = { runtime, chapter, availableChapters, chapterSwitchBlocked, noteChapterSwitchBlocked, switchChapter };
  openScreen = async () => {};
  openChapterMap = async () => {};
  pacedClick = async (element, _label, _pacing, allowed = () => true) => {
    if (!allowed()) return false;
    if (element.disabled) return false;
    globalThis.__actions.push(element.id);
    element.click();
    return true;
  };
  waitFor = async (get, { label } = {}) => {
    const value = get();
    if (!value) throw Error('等待' + label + '超时');
    return value;
  };
  log = (message, level = 'info') => { globalThis.__logs.push({ message, level }); };
  return;
  `;
  context.__actions = actions;
  context.__logs = logs;
  vm.runInNewContext(source.replace(marker, probe + marker), context, { timeout: 3000 });
  return { p: context.p, save, actions, logs, map, settings };
}

test('a dead 进入 click is retried once instead of waiting ten seconds for the timeout', async () => {
  const { p, save, actions, map, logs } = loadAssistant({ failGo: 1 });
  assert.equal(await p.switchChapter(87, { settle: false }), 87);
  assert.equal(save.adv.chapter, 87);
  // 第一次进入点的是行内按钮（不是文档级残影），重试那次走文档级。
  assert.deepEqual(actions, ['row', 'go-row', 'row', 'go-doc']);
  assert.match(logs.map((item) => item.message).join('\n'), /点了「进入」但没切过去，重选一次再点/);
});

test('two dead clicks throw the original 等待进入章节 message and stop retrying', async () => {
  const { p, actions, map } = loadAssistant({ failGo: 99 });
  await assert.rejects(() => p.switchChapter(87, { settle: false }), /等待进入章节87超时/);
  // 一次原始 + 两次重试，不再无脑重撞。
  assert.equal(map.goClicks, 3);
  assert.deepEqual(actions.filter((id) => id.startsWith('go')).length, 3);
});

test('nothing is retried when the game already accepted the click', async () => {
  const { p, actions } = loadAssistant({ failGo: 0 });
  assert.equal(await p.switchChapter(87, { settle: false }), 87);
  assert.deepEqual(actions, ['row', 'go-row']);
});

test('a failed chapter is excluded from planning for ten minutes, then comes back', () => {
  const { p, save } = loadAssistant();
  const before = p.availableChapters(save).length;
  assert.ok(p.availableChapters(save).some((item) => item.index === 87));
  p.noteChapterSwitchBlocked(87);
  const after = p.availableChapters(save);
  assert.equal(after.length, before - 1);
  assert.ok(!after.some((item) => item.index === 87), '撞过的章节十分钟内不该再被当成目标');
  // 只有被撞的那一章进黑名单，别的章不受影响。
  assert.ok(after.some((item) => item.index === 86));
  const at = p.runtime.chapterSwitchBlocked.at;
  assert.equal(p.chapterSwitchBlocked(87, at + 9 * 60 * 1000), true);
  assert.equal(p.chapterSwitchBlocked(87, at + 10 * 60 * 1000 + 1), false);
  assert.equal(p.chapterSwitchBlocked(86, at), false);
  // 十分钟过去（把记录时间挪回过去模拟），这一章必须重新回到候选里。
  p.runtime.chapterSwitchBlocked.at = Date.now() - 11 * 60 * 1000;
  assert.equal(p.availableChapters(save).length, before, '过期后必须重新可选');
});

test('blocking the same chapter twice only logs once', () => {
  const { p, logs } = loadAssistant();
  p.noteChapterSwitchBlocked(87);
  p.noteChapterSwitchBlocked(87);
  assert.equal(logs.filter((item) => /十分钟内不再把目标指到/.test(item.message)).length, 1);
  assert.equal(logs[0].level, 'error');
});

test('planning still works when runtime is missing (pure-function sandboxes)', () => {
  // availableChapters 会被单测/诊断页当纯函数抽出去跑，那里没有 runtime，必须当作没被拦住。
  const body = source.slice(
    source.indexOf('function chapterSwitchBlocked'),
    source.indexOf('function availableChapters'),
  );
  assert.ok(body.includes('typeof runtime === "undefined"'));
  assert.ok(!body.includes('CHAPTER_SWITCH_BLOCK_MS'), '窗口长度写成字面量，抽函数时不会丢常量');
});
