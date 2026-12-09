import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// 真机 2026-12-09 21:26 用户问：「攻略阵容缺 花洁夫人(671)，这个可以抓到吗？」
// 671 没有任何野生来源（全表权重 0），只能 669 →Lv.19→ 670 →光之石→ 671。
// 以前只报「缺 花洁夫人(671)」，玩家不知道该去抓谁。这里锁住新的说法。
const source = fs.readFileSync(new URL('../dist/pokecatch-assistant.user.js', import.meta.url), 'utf8');

function block(name) {
  const at = source.indexOf('function ' + name + '(');
  assert.ok(at > 0, '找不到 ' + name);
  let depth = 0;
  let i = source.indexOf('{', at);
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') { depth -= 1; if (!depth) break; }
  }
  return source.slice(at, i + 1);
}

function constant(name) {
  const at = source.indexOf('const ' + name + ' = ');
  assert.ok(at > 0, '找不到常量 ' + name);
  return source.slice(at, source.indexOf('\n\n', at));
}

const dataLine = source.split('\n').find((row) => row.trimStart().startsWith('const DATA = '));
const DATA = JSON.parse(dataLine.slice(dataLine.indexOf('const DATA = ') + 'const DATA = '.length).replace(/;\s*$/, ''));

function load() {
  const sandbox = {
    DATA,
    runtime: { preEvoIndex: null },
    species: (id) => DATA.species[id],
    chapter: (index) => DATA.chapters.find((c) => c.index === Number(index)),
  };
  vm.createContext(sandbox);
  vm.runInContext([
    constant('EVO_ITEM_NAMES'), constant('HABITAT_COND_NAMES'), constant('FOSSIL_REVIVES'),
    block('evoItemName'), block('preEvoOf'), block('wildRouteOf'), block('upstreamEvoPaths'),
    block('guideFossilOf'), block('guideEvolveHint'), block('guideFossilHint'), block('guideObtainHint'),
    'this.api = { wildRouteOf, guideObtainHint, guideEvolveHint };',
  ].join('\n'), sandbox);
  return sandbox.api;
}

test('花洁夫人 has no wild source at all — every habitat bucket is zero or missing', () => {
  const api = load();
  assert.equal(api.wildRouteOf(671), null);
  assert.equal(api.wildRouteOf(670)?.bucket, 'rain', '670 只在朋友狩猎区雨天 0.2% 挂着');
  assert.equal(api.wildRouteOf(670)?.weight, 0.2);
});

test('the 671 hint walks back to 花蓓蓓 on Route 4 and names the 光之石', () => {
  const api = load();
  const text = api.guideObtainHint({ adv: { unlocked: 88 }, items: {} }, 671);
  assert.match(text, /先抓花蓓蓓\(669\)/);
  assert.match(text, /第 85 章 .*4号道路/);
  assert.match(text, /11\.1%/);
  assert.match(text, /练到 Lv\.19 变 花叶蒂\(670\)/);
  assert.match(text, /用光之石 变 花洁夫人\(671\)/);
  assert.match(text, /光之石背包里还没有/);
});

test('owning the stone drops the "go get one" tail', () => {
  const api = load();
  const text = api.guideObtainHint({ adv: { unlocked: 88 }, items: { 'shiny-stone': 1 } }, 671);
  assert.match(text, /用光之石/);
  assert.ok(!text.includes('背包里还没有'), text);
});

test('a base-rate wild Pokemon gets no evolution detour', () => {
  const api = load();
  assert.equal(api.wildRouteOf(669).bucket, 'base');
  assert.equal(api.guideObtainHint({ adv: { unlocked: 88 }, items: {} }, 669), '');
  assert.equal(api.guideObtainHint({ adv: { unlocked: 88 }, items: {} }, 66901), '');
});

test('a 0.2% rain-only source still prefers the easy baby in an earlier chapter', () => {
  const api = load();
  const text = api.guideObtainHint({ adv: { unlocked: 88 }, items: {} }, 670);
  assert.match(text, /先抓花蓓蓓\(669\)/);
  assert.ok(!text.includes('朋友狩猎'), '别让玩家去等 0.2% 的雨天');
});

test('branching lines name the right stone (伊布 → 水伊布 uses 水之石)', () => {
  const api = load();
  const water = api.guideObtainHint({ adv: { unlocked: 88 }, items: {} }, 134);
  assert.match(water, /先抓伊布\(133\)/);
  assert.match(water, /用水之石 变 水伊布\(134\)/);
  const thunder = api.guideObtainHint({ adv: { unlocked: 88 }, items: {} }, 135);
  assert.match(thunder, /用雷之石 变 雷伊布\(135\)/);
});

test('fossils keep their own wording instead of an evolution chain', () => {
  const api = load();
  const text = api.guideObtainHint({ adv: { unlocked: 88 }, items: {} }, 142);
  assert.match(text, /古代琥珀/);
  assert.ok(!text.startsWith('先抓'), text);
});

test('legendaries with no habitat and no pre-evolution stay silent', () => {
  const api = load();
  assert.equal(api.guideObtainHint({ adv: { unlocked: 102 }, items: {} }, 151), '');
  assert.equal(api.guideObtainHint({ adv: { unlocked: 102 }, items: {} }, 649), '');
});

test('this pass only talks — it never buys, clicks or evolves', () => {
  for (const name of ['guideEvolveHint', 'guideObtainHint', 'upstreamEvoPaths', 'wildRouteOf']) {
    const body = block(name);
    for (const forbidden of ['pacedClick', 'openGameScreen', 'openScreen', 'exclusive(', 'notifyUser', 'buyItem', 'shop']) {
      assert.ok(!body.includes(forbidden), `${name} 不该出现 ${forbidden}`);
    }
  }
});

test('the guide panel and the log both route missing members through the new hint', () => {
  const apply = source.slice(source.indexOf('async function applyGuideTeam'), source.indexOf('async function guidePreferredTeam'));
  assert.ok(apply.includes('guideObtainHint(save, item.id)'), '通知里的「怎么弄」要走新出口');
  const preferred = source.slice(source.indexOf('async function guidePreferredTeam'), source.indexOf('async function guideStuckFallback'));
  assert.ok(preferred.includes('guideObtainHint(save, item.id)'), '日志里的「缺谁」也要带路径');
});
