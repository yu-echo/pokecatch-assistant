import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../dist/pokecatch-assistant.user.js', import.meta.url), 'utf8');
const template = fs.readFileSync(new URL('../src/template.user.js', import.meta.url), 'utf8');

function loadAssistant() {
  const actions = [];
  const save = {
    lastTick: new Date(2026, 10, 18, 12).getTime(),
    adv: { chapter: 65, unlocked: 65, badges: ['Maître Sinnoh'], nodes: [], node: 0, gifts: {} },
    mons: [], dex: { 479: { caught: 1 } }, team: [], items: {}, roam: { at: {} },
  };
  const localSettings = { language: 'zh', regionScope: 'custom', customRegions: ['sinnoh'], manualTargets: [] };
  const map = { open: false, region: 'johto', row: null, view: 'teams', leagueView: 'elite', locked: false, sealed: false, closed: false };
  const button = (id, click = () => {}, props = {}) => ({ id, click, ...props });
  const document = {
    querySelector(selector) {
      if (selector === '#side-chapter') return button('map', () => { map.open = true; });
      if (!map.open) return null;
      if (selector === '#screen-map.active' || selector === '#screen-map.active #map-root') return {};
      if (selector === '#map-root .rg.open[data-rg="sinnoh"]') {
        return button('sinnoh', () => { map.region = 'sinnoh'; map.row = null; });
      }
      const region = selector.match(/^\.rg\.open\[data-rg="([^"]+)"\]$/)?.[1];
      if (region) return button(region, () => { map.region = region; map.row = null; });
      if (selector === '.mp-row[data-ch="L"]') return button('L', () => { map.row = 'L'; });
      if (selector === '[data-lg-view="league"]:not(.on)' && map.row === 'L' && map.leagueView === 'elite') {
        return button('ordinary', () => { map.leagueView = 'league'; });
      }
      if (selector === '.mp-go[data-go="L"]' && map.row === 'L' && map.leagueView === 'league') {
        return button('go-league', () => {
          const group = api.DATA.chapters.filter((entry) => entry.region === map.region && entry.league);
          Object.assign(save.adv, { chapter: group[0].index, node: 0 });
        });
      }
      if (selector === '#map-root .mp-row[data-ch="Z480"]' && map.region === 'sinnoh' && !map.locked) {
        return button('Z480', () => { map.row = 'Z480'; }, { classList: { contains: (name) => name === 'lz-seal' && map.sealed } });
      }
      if (selector === '#map-root [data-lz-view="zone"]:not(.on)' && map.view === 'teams') {
        return button('zone', () => { map.view = 'zone'; });
      }
      if (selector === '#map-root .mp-go[data-zone="480"]:not([data-tier])' && map.row === 'Z480' && map.view === 'zone') {
        return button('enter:480', () => { save.adv.zone = { id: 480, foe: 480 }; }, { disabled: map.closed, textContent: '等待开放' });
      }
      return null;
    },
  };
  let api;
  const store = {};
  const context = {
    window: {}, document, structuredClone, console: { log() {}, error() {} },
    localStorage: {
      getItem(key) {
        if (key in store) return store[key];
        return JSON.stringify(key === 'gachamon-save-v1' ? save : localSettings);
      },
      setItem(key, value) { store[key] = String(value); },
    },
    fixture: { actions, map, weather: 'sun', logs: [] },
  };
  const marker = '  if (document.readyState === "loading")';
  assert.ok(source.includes(marker));
  const probe = `
  globalThis.p = { DATA, settings, runtime, enterSpecialZone, specialTargetStatus, specialPlansForSpecies,
    activeRoamers, normalTransitChapter, actualStoryChapter, plansForSpecies, collectTick, specialMoonAt,
    switchChapter, orbFarmPlan, fixedSelectedUids, observeFixedFight, recommendFixedTeam,
    independentConditionPlan, roadPrerequisiteZones, specialCollectionTick, bestSpecialLineup,
    simulateSpecialLineup, specialForecast, specialForecastCache, specialSkipBlocked, markSpecialSkipped, specialRosterSig,
    noteFixedLoss, collectionPlansForSpecies, buildCollectionQueue,
    setAutomaticFixedTeam: (fn) => { automaticFixedTeam = fn; } };
  openScreen = async () => { fixture.map.open = false; };
  runtime.mode = 'roaming';
  pacedClick = async (element, _label, _pacing, allowed = () => true) => {
    if (!allowed()) return false;
    fixture.actions.push(element.id);
    element.click();
    return true;
  };
  waitFor = async (get, { label }) => { const value = get(); if (!value) throw Error('等待' + label + '超时'); return value; };
  log = (message) => { fixture.logs.push(String(message)); };
  exclusive = async (_, action) => { await action(); return true; };
  applyRecommendedTeam = async () => {};
  recommendRoamingTeam = () => ({ mons: [] });
  currentWeatherForRoute = () => fixture.weather;
  return;
  `;
  vm.runInNewContext(source.replace(marker, probe + marker), context, { timeout: 3000 });
  api = context.p;
  return { p: context.p, save, actions, map, fixture: context.fixture };
}

const uxie = { speciesId: 480, zone: '睿智洞窟' };

test('generated data preserves native roaming groups and Sinnoh location gates', () => {
  const { p } = loadAssistant();
  const zones = p.DATA.specialZones;
  const find = (id) => zones.find((zone) => zone.id === id);
  assert.deepEqual(Array.from(p.DATA.roamingGroups.flatMap(({ ids }) => ids)), [243, 244, 245, 380, 381, 481, 641, 642]);
  assert.equal(zones.filter(({ region }) => region === 'sinnoh').length, 12);
  assert.equal(find(480).anchor, 55);
  assert.equal(find(483).when, 'day');
  assert.equal(find(484).when, 'night');
  assert.equal(find(488).moon, 'full');
  assert.equal(find(491).moon, 'new');
  assert.deepEqual(Array.from(find(386).forms), [386, 38601, 38602, 38603]);
  const normalized = source
    .replace(/(  const DATA = )[\s\S]*?(;\r?\n  const SAVE_KEY)/, '$1/*__GAME_DATA__*/$2');
  assert.equal(normalized.replaceAll('\r\n', '\n'), template.replaceAll('\r\n', '\n'));
});

test('the fixed encounter opens its map region, row and zone tab before clicking Fight', async () => {
  const { p, save, actions } = loadAssistant();
  assert.equal((await p.enterSpecialZone(uxie)).entered, true);
  assert.equal(save.adv.zone.id, 480);
  assert.deepEqual(actions, ['map', 'sinnoh', 'Z480', 'zone', 'enter:480']);
});

test('missing, sealed and disabled fixed entries return a reason without clicking Fight', async () => {
  for (const key of ['locked', 'sealed', 'closed']) {
    const { p, actions, map } = loadAssistant();
    map[key] = true;
    const result = await p.enterSpecialZone(uxie);
    assert.equal(result.entered, false);
    assert.ok(result.reason);
    assert.ok(!actions.includes('enter:480'));
  }
});

test('legendary-only collection selects an available fixed target and continues waiting if the game closes it', async () => {
  const { p, save, actions, map } = loadAssistant();
  const ordinarySinnoh = Object.entries(p.DATA.species).filter(([id, mon]) => id >= 387 && id <= 493 && !mon.g && !mon.m);
  for (const [id] of ordinarySinnoh.slice(0, 75)) save.dex[id] = { caught: 1 };
  for (const zone of p.DATA.specialZones.filter((zone) => zone.region === 'sinnoh' && zone.id !== 480)) {
    save.dex[zone.id] = { caught: 1 };
  }
  map.closed = true;
  const mode = { trackRoamers: true, collectMissing: false };
  await p.collectTick(save, mode);
  assert.match(p.specialTargetStatus(save, 480).reason, /等待开放/);
  assert.equal(p.runtime.paused, false);
  await p.collectTick(save, mode);
  assert.equal(actions.filter((id) => id === 'Z480').length, 1);
  assert.equal(p.runtime.target, 'roam:waiting');
});

test('the Sinnoh roaming scout reads Mesprit and follows saved priority', () => {
  const { p, save } = loadAssistant();
  save.roam.at = { 481: { ch: 54, until: Date.now() + 60_000 }, 380: { ch: 45, until: Date.now() - 1 } };
  assert.deepEqual(Array.from(p.activeRoamers(save), (mon) => mon.id), [481]);
});

test('league navigation follows the active stage and Rotom uses a normal transit chapter', () => {
  const { p, save } = loadAssistant();
  assert.equal(p.normalTransitChapter(save, { chapter: 65 }).index, 59);
  assert.equal(p.actualStoryChapter(save, 64), 60);
  save.adv.chapter = 62;
  assert.equal(p.actualStoryChapter(save, 64), 62);
});

test('each regional league selects its row before switching away from Elite, and keeps a live stage', async () => {
  for (const region of ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova']) {
    const { p, save, actions } = loadAssistant();
    const group = p.DATA.chapters.filter((entry) => entry.region === region && entry.league);
    const first = group[0].index, requested = group.at(-1).index;
    save.adv.chapter = first - 1;
    save.adv.unlocked = requested;
    assert.equal(await p.switchChapter(requested, { settle: false }), first);
    assert.deepEqual(actions, ['map', region, 'L', 'ordinary', 'go-league']);
    save.adv.chapter = group[1].index;
    save.adv.node = 2;
    assert.equal(await p.switchChapter(requested, { settle: false }), group[1].index);
    assert.equal(save.adv.node, 2);
    assert.equal(actions.length, 5);
  }
});

test('road and Elite prerequisite sources stay distinct', () => {
  const { p, save } = loadAssistant();
  const sources = Array.from(p.DATA.roadItemSources);
  assert.deepEqual(Array.from(new Set(sources.map(({ key }) => key))).sort(),
    ['adamant-orb', 'dark-stone', 'gracidea', 'light-stone', 'lustrous-orb', 'reveal-glass']);
  assert.deepEqual(Array.from(p.DATA.eliteItemSources, ({ key, zone, tier }) => [key, zone, tier]), [
    ['griseous-orb', 487, 1], ['prison-bottle', 720, 1], ['burn-drive', 649, 1], ['douse-drive', 649, 2],
    ['shock-drive', 649, 3], ['chill-drive', 649, 4],
  ]);
  assert.equal(p.orbFarmPlan(save), null);
  save.mons = [480, 481, 482].map((id) => ({ id }));
  const plan = p.orbFarmPlan(save);
  assert.equal(plan.chapter, 57);
  assert.deepEqual(Array.from(plan.orbs, ({ key }) => key), ['adamant-orb', 'lustrous-orb']);
  save.items['adamant-orb'] = 1;
  assert.deepEqual(Array.from(p.orbFarmPlan(save).orbs, ({ key }) => key), ['lustrous-orb']);
});

test('Elite item rewards become native prerequisite plans instead of impossible road farms', () => {
  const { p, save } = loadAssistant();
  p.settings.customRegions = ['sinnoh', 'unova'];
  save.adv.unlocked = 83;
  save.adv.badges.push('Forêt');
  save.mons = [{ id: 487, uid: 'giratina', reg: 'sinnoh' }];
  save.dex[487] = { caught: 1 };
  save.elite = { 487: { t: 0 } };
  const zones = p.roadPrerequisiteZones(save).filter(({ id }) => id === 48701);
  const plan = p.independentConditionPlan(save, zones);
  assert.equal(plan.speciesId, 487);
  assert.equal(plan.eliteTier, 1);
  assert.equal(plan.condition.item, 'griseous-orb');
  assert.equal(p.orbFarmPlan(save), null);

  save.adv.chapter = 83;
  save.mons = [{ id: 649, uid: 'genesect', reg: 'unova' }];
  save.dex[649] = { caught: 1 };
  save.elite = { 649: { t: 2 } };
  const shockZone = p.DATA.specialZones.find(({ id }) => id === 64902);
  const shockPlan = p.independentConditionPlan(save, [shockZone]);
  assert.equal(shockPlan.speciesId, 649);
  assert.equal(shockPlan.eliteTier, 3);
  assert.equal(shockPlan.condition.item, 'shock-drive');
});

test('all outstanding Dialga prerequisites are reported together', () => {
  const { p, save } = loadAssistant();
  save.lastTick = new Date(2026, 10, 18, 23).getTime();
  save.adv.badges = [];
  const result = p.specialTargetStatus(save, 483);
  assert.equal(result.open, false);
  for (const detail of [/冠军/, /由克希/, /金刚宝珠/, /等待白天/]) assert.match(result.reason, detail);
});

test('manual zone team remains selected and changing it resets the defeat streak', () => {
  const { p, save, fixture } = loadAssistant();
  const plan = { special: true, speciesId: 483, region: 'sinnoh' };
  save.mons = [{ id: 445, uid: 'garchomp' }, { id: 448, uid: 'lucario' }];
  save.eventTeams = { 'zone:483': ['lucario'] };
  save.road = ['lucario'];
  save.adv.zone = { id: 483, foe: 483 };
  save.adv.nodes = [{ type: 'static', id: 483 }];
  assert.equal(p.observeFixedFight(save, plan).losses, 0);
  for (let round = 0; round < 2; round++) {
    save.adv.node = 0;
    p.observeFixedFight(save, plan);
    save.adv.node = 1;
    p.observeFixedFight(save, plan);
  }
  assert.equal(p.runtime.specialFight.losses, 2);
  assert.ok(fixture.logs.some((line) => /战斗失败/.test(line) && /2\/3/.test(line)), 'battle failures are written to the log');
  save.eventTeams['zone:483'] = ['garchomp'];
  assert.deepEqual(Array.from(p.fixedSelectedUids(save, plan)), ['garchomp']);
  assert.equal(p.observeFixedFight(save, plan).losses, 0);
});

test('eligible popularity picks lead the automatic recommendation while pool restrictions hold', () => {
  const { p, save } = loadAssistant();
  save.mons = [6, 445, 376].map((id) => ({ id, uid: String(id), reg: 'sinnoh', level: 100 }));
  p.settings.candidatePool = { enabled: true, minPower: 500, uids: ['6', '445'] };
  const plan = p.recommendFixedTeam(save, { region: 'sinnoh', level: 100 }, 483, new Set(), [376, 6, 445]);
  assert.deepEqual(Array.from(plan.mons, ({ id }) => id), [6, 445]);
  assert.equal(plan.usesPopularity, true);
});

test('a generated Rotom remains available until its node is passed, even after weather changes', () => {
  const { p, save, fixture } = loadAssistant();
  fixture.weather = 'rain';
  assert.equal(p.plansForSpecies(save, 47901).length, 0);
  save.adv.nodes = [{ type: 'static', id: 47901 }];
  assert.equal(p.plansForSpecies(save, 47901)[0]?.static, true);
  save.adv.node = 1;
  assert.equal(p.plansForSpecies(save, 47901).length, 0);
});

test('hopeless fixed legendary is skipped instead of fighting it again, and retried when the roster improves or after 6h', async () => {
  const { p, save, actions, fixture } = loadAssistant();
  const plan = { special: true, speciesId: 480, region: 'sinnoh', zone: '睿智洞窟', level: 100, chapter: 55 };
  // 只有一只 5 级鲤鱼王：模拟最强阵容也打不动 100 级由克希
  save.mons = [{ id: 129, uid: 'w1', reg: 'sinnoh', level: 5, rank: 0, shiny: false }];
  await p.specialCollectionTick(save, plan);
  assert.equal(actions.length, 0, 'does not enter the zone when the forecast is hopeless');
  assert.equal(p.specialSkipBlocked(save, plan), true);
  assert.equal(p.runtime.targetPlan, null);
  assert.ok(fixture.logs.some((line) => /自动阵容打不过/.test(line) && /换下一个收集目标/.test(line)));
  assert.equal(p.collectionPlansForSpecies(save, 480).some((entry) => entry.special), false);

  // 6 小时后跳过自动过期
  assert.equal(p.specialSkipBlocked(save, plan, Date.now() + 7 * 3600 * 1000), false);

  // PC 变强（多了一只 100 级）→ 跳过立即失效，重新评估
  await p.specialCollectionTick(save, plan);
  assert.equal(p.specialSkipBlocked(save, plan), true);
  save.mons.push({ id: 150, uid: 'm1', reg: 'sinnoh', level: 100, rank: 0, shiny: false });
  assert.equal(p.specialSkipBlocked(save, plan), false);
});

test('after 3 losses an unwinnable automatic lineup is not dragged in: it is reported with its best simulated damage and skipped', async () => {
  const { p, save, fixture } = loadAssistant();
  const plan = { special: true, speciesId: 480, region: 'sinnoh', zone: '睿智洞窟', level: 100, chapter: 55 };
  save.mons = [{ id: 150, uid: 'm1', reg: 'sinnoh', level: 100, rank: 0, shiny: false }];
  save.eventTeams = { 'zone:480': ['m1'] };
  save.road = ['m1'];
  save.adv.zone = { id: 480, foe: 480 };
  save.adv.nodes = [{ type: 'static', id: 480 }];
  save.adv.node = 0;
  // 先让 observeFixedFight 建好状态，再模拟「已经连败 3 场」。
  await p.specialCollectionTick(save, plan);
  p.runtime.specialFight.losses = 3;
  // 换队一律返回赢不了的最强阵容（模拟最高 98% 血）—— 不能再拖进专属队伍白打 3 场。
  let calls = 0;
  p.setAutomaticFixedTeam(async () => {
    calls += 1;
    return { exhausted: true, best: { damage: 0.98, win: false, mons: [], signature: '[]' } };
  });
  await p.specialCollectionTick(save, plan);
  assert.equal(calls, 1, 'the automatic rotation attempted once');
  assert.ok(fixture.logs.some((line) => /自动阵容打不过/.test(line) && /没有能赢的阵容，模拟最高约 98% 血/.test(line) && /累计失败 0 次/.test(line)), 'the log says the best lineup cannot win and how much it chips');
  assert.equal(p.specialSkipBlocked(save, plan), true, 'the target is skipped instead of burning more battles');
  assert.equal(p.runtime.targetPlan, null);
});

test('special forecast is cached per roster and exposes the simulated lineup with its winning flag', () => {
  const { p, save } = loadAssistant();
  save.mons = [
    { id: 150, uid: 'm1', level: 100, rank: 0, shiny: false },
    { id: 445, uid: 'm2', level: 100, rank: 0, shiny: false },
  ];
  const plan = { special: true, speciesId: 480, region: 'sinnoh', level: 100 };
  p.specialForecastCache.clear();
  const first = p.specialForecast(save, plan, 480);
  assert.equal(typeof first.win, 'boolean');
  assert.ok(first.mons.length > 0, 'forecast exposes the lineup it simulated');
  assert.ok(first.damage >= 0 && first.damage <= 1);
  assert.equal(p.specialForecast(save, plan, 480), first, 'repeated forecasts reuse the cached lineup');
});

test('special forecast searches lineups by simulated damage and respects tried lineups', () => {
  const { p, save } = loadAssistant();
  save.mons = [
    { id: 150, uid: 'm1', reg: 'sinnoh', level: 100, rank: 0, shiny: false },
    { id: 445, uid: 'm2', reg: 'sinnoh', level: 100, rank: 0, shiny: false },
    { id: 483, uid: 'm3', reg: 'sinnoh', level: 100, rank: 0, shiny: false },
    { id: 487, uid: 'm4', reg: 'sinnoh', level: 100, rank: 0, shiny: false },
    { id: 3, uid: 'm5', reg: 'sinnoh', level: 90, rank: 0, shiny: false },
    { id: 6, uid: 'm6', reg: 'sinnoh', level: 90, rank: 0, shiny: false },
    { id: 9, uid: 'm7', reg: 'sinnoh', level: 90, rank: 0, shiny: false },
  ];
  const plan = { special: true, speciesId: 480, region: 'sinnoh', level: 100 };
  const first = p.bestSpecialLineup(save, plan, 480, new Set(), []);
  assert.ok(first && first.mons.length > 0);
  assert.ok(first.damage >= 0 && first.damage <= 1);
  assert.equal(typeof first.signature, 'string');
  const second = p.bestSpecialLineup(save, plan, 480, new Set([first.signature]), []);
  assert.ok(second, 'another lineup is found when the first one was already tried');
  assert.notEqual(second.signature, first.signature);
});
