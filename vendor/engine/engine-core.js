/* PokeCatch小助手 —— 离线引擎核心。
 *
 * 把游戏自己的 bundle 放进一个与真实页面完全隔离的环境里运行（DOM、存储、网络全部是空壳），
 * 这样就能用游戏的真实代码做两件事：
 *   1. extract()：读出预测要用的规则与图鉴数据（游戏更新后自动重新同步，不靠手工维护的表）；
 *   2. createEngine()：用真实战斗引擎模拟地下通道探险、按游戏「一键优化」的算法选队。
 *
 * 这里跑的是一份独立副本：读不到、也改不了正在玩的那个游戏页面，更不会联网。
 * 同一个文件在两处使用：扩展的沙盒页（sandbox/engine.html）和 tools/ 下的 Node 脚本。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PCCEngine = factory(); root.PCCEngineFactory = factory; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NULL_PROPS = new Set(['nextSibling', 'previousSibling', 'parentNode', 'parentElement', 'firstChild', 'lastChild',
    'firstElementChild', 'lastElementChild', 'nextElementSibling', 'previousElementSibling', 'offsetParent']);
  const NULL_CALLS = new Set(['nextNode', 'previousNode', 'closest']);

  /* 万能空壳：任何属性都能读、任何方法都能调，遍历类的调用返回 null 以免死循环。 */
  function makeStub() {
    const nil = () => null;
    const stub = new Proxy(function () {}, {
      get(t, k) {
        if (k === Symbol.toPrimitive) return () => '';
        if (k === 'then' || k === 'catch' || k === 'finally') return undefined;
        if (k === Symbol.iterator) return function* () {};
        if (k === 'length' || k === 'size') return 0;
        if (k === 'hidden') return true;
        if (k === 'matches') return false;
        if (k === 'toString' || k === 'valueOf') return () => '';
        if (NULL_PROPS.has(k)) return null;
        if (NULL_CALLS.has(k)) return nil;
        return stub;
      },
      apply() { return stub; },
      construct() { return stub; },
      set() { return true; },
      has() { return true; },
      deleteProperty() { return true; },
    });
    return stub;
  }

  const BUILTINS = ['Object', 'Function', 'Array', 'Number', 'Boolean', 'String', 'Symbol', 'Date', 'Promise', 'RegExp', 'Error',
    'TypeError', 'RangeError', 'SyntaxError', 'EvalError', 'ReferenceError', 'URIError', 'JSON', 'Math', 'Intl', 'ArrayBuffer',
    'Uint8Array', 'Uint8ClampedArray', 'Int8Array', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float32Array',
    'Float64Array', 'BigInt', 'DataView', 'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'Proxy', 'Reflect', 'parseInt',
    'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI', 'escape',
    'unescape', 'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder', 'AbortController', 'AbortSignal', 'Blob',
    'MessageChannel', 'EventTarget', 'structuredClone', 'atob', 'btoa', 'crypto', 'Infinity', 'NaN'];

  function makeEnv(real, lang) {
    const stub = makeStub();
    const store = new Map();
    const state = { timers: false };
    const noop = () => 0;
    const ctor = function () { return stub; };
    const localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
      clear: () => store.clear(),
      key: (i) => [...store.keys()][i] ?? null,
      get length() { return store.size; },
    };
    const g = {};
    for (const k of BUILTINS) if (real[k] !== undefined) g[k] = real[k];
    // 副本自己的 Math：random 问一个可以临时换掉的来源（对战重放用带种子的随机数）。
    // 游戏启动时会 Object.freeze(Math)，冻住的是这一份，页面上真正的 Math 不受影响。
    const rng = { fn: null };
    g.Math = Object.create(real.Math, { random: { value: () => (rng.fn ? rng.fn() : real.Math.random()) } });
    Object.assign(g, {
      console: { log: noop, info: noop, debug: noop, warn: noop, error: noop, table: noop, group: noop, groupEnd: noop, trace: noop },
      document: stub, localStorage, sessionStorage: localStorage,
      navigator: { language: 'zh-CN', languages: ['zh-CN'], userAgent: 'PCCEngine', onLine: false, maxTouchPoints: 0, clipboard: stub },
      location: { origin: 'https://pokecatch-online.app', href: 'https://pokecatch-online.app/', protocol: 'https:',
        host: 'pokecatch-online.app', hostname: 'pokecatch-online.app', pathname: '/', hash: '', search: '',
        reload: noop, replace: noop, assign: noop },
      history: stub, screen: { width: 1280, height: 800, orientation: stub }, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
      // 只在模拟期间放行 0 延时的定时器（引擎靠它在长模拟里分段），而且改用微任务：
      // 隐藏的 iframe 里真实定时器会被浏览器降到每秒一次，模拟会慢上百倍。其余定时器一律不执行。
      setTimeout: (fn, ms, ...a) => { if (state.timers && !(ms > 0)) Promise.resolve().then(() => { try { fn(...a); } catch (e) { /* 空壳界面里的错误无关紧要 */ } }); return 0; },
      clearTimeout: noop, setInterval: noop, clearInterval: noop, requestAnimationFrame: noop, cancelAnimationFrame: noop,
      requestIdleCallback: noop, cancelIdleCallback: noop,
      queueMicrotask: (fn) => Promise.resolve().then(fn),
      performance: { now: () => real.performance.now(), mark: noop, measure: noop, getEntriesByType: () => [] },
      matchMedia: () => ({ matches: false, media: '', addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop }),
      addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, postMessage: noop,
      fetch: () => new Promise(() => {}), XMLHttpRequest: ctor, WebSocket: ctor, EventSource: ctor, BroadcastChannel: ctor,
      Worker: undefined, SharedWorker: undefined, indexedDB: undefined, caches: undefined, Notification: undefined,
      visualViewport: undefined, alert: noop, confirm: () => false, prompt: () => null, open: noop, close: noop, focus: noop,
      blur: noop, scrollTo: noop, scroll: noop, scrollBy: noop, print: noop, getComputedStyle: () => stub, getSelection: () => stub,
      Image: ctor, Audio: ctor, AudioContext: undefined, webkitAudioContext: undefined, OffscreenCanvas: undefined, Path2D: ctor,
      ResizeObserver: ctor, MutationObserver: ctor, IntersectionObserver: ctor, PerformanceObserver: ctor, FileReader: ctor,
      DOMParser: ctor, XMLSerializer: ctor, FontFace: ctor,
      Node: function Node() {}, Element: function Element() {}, HTMLElement: function HTMLElement() {},
      HTMLImageElement: function HTMLImageElement() {}, HTMLCanvasElement: function HTMLCanvasElement() {},
      SVGElement: function SVGElement() {}, Event: function Event() {}, CustomEvent: function CustomEvent() {},
      KeyboardEvent: function KeyboardEvent() {}, PointerEvent: function PointerEvent() {}, File: function File() {},
      NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 }, CSS: { escape: (s) => String(s), supports: () => false },
      supabase: stub, onbeforeunload: null, isSecureContext: true,
      LANG_PICK: { pref: lang, lang, LANGS: ['fr', 'en', 'es', 'de', 'zh-Hans', 'zh-Hant', 'ko', 'ja'] },
      LANG_FILES: {}, ADMIN_FILES: [], I18N_DATA: {}, CDN: 'https://pokecatch-online.app/', BUILD: 'sandbox',
      ONLINE: 0, SPREAD: 0, LEAVE: 0, SW_REG: undefined, BOOT_FAIL: noop, GAME_INTRO: '',
      Theme: { PREFS: ['dark', 'light', 'auto'], pref: 'dark', resolved: () => 'dark', set: noop },
    });
    g.window = g.self = g.top = g.parent = g.frames = g.globalThis = g;
    return { g, store, state, stub, setRandom: (fn) => { rng.fn = fn || null; } };
  }

  function run(env, code, extra) {
    const names = Object.keys(env.g);
    const fn = new Function(...names, '__pccEnv', code); // eslint-disable-line no-new-func
    return fn(...names.map((k) => env.g[k]), extra);
  }

  /* 启动一份游戏副本。src：游戏 bundle 的文本；langSrc：语言包文本（可空）。 */
  function boot(src, langSrc, opts) {
    opts = opts || {};
    const real = opts.real || (typeof globalThis !== 'undefined' ? globalThis : self);
    const lang = opts.lang || 'zh-Hans';
    const env = makeEnv(real, lang);
    const slot = { ns: null };
    // 双重挂钩拿到模块表（不依赖模块表的第一个属性名或混淆变量名，游戏新增按字母靠前的模块如 Advent 也不会失效）：
    // 1) 主挂钩：拦截 __seal，直接用 this 捕获模块表并跳过封存（算未开放区域时需临时放开时段限制）；
    // 2) 提前捕获备份：从 get Adventure(){ / get Game(){ 往前找模块表变量名，在 =globalThis 处提前写入，防止初始化中途抛错导致 __seal 未执行。
    let code = src;
    let sealedHook = 0;
    code = code.replace(/__seal\s*:\s*function\s*\(\s*\)\s*\{/, () => { sealedHook++; return '__seal:function(){__pccEnv.ns=this;return;'; });
    let earlyHook = 0;
    const anchor = code.indexOf('get Adventure(){') >= 0 ? code.indexOf('get Adventure(){') : code.indexOf('get Game(){');
    if (anchor >= 0) {
      const head = code.slice(Math.max(0, anchor - 16384), anchor);
      let nsName = null, m;
      const re = /([A-Za-z_$][\w$]*)=\{get [A-Za-z_$][\w$]*\(\)\{/g;
      while ((m = re.exec(head))) nsName = m[1];
      if (nsName) {
        const tail = code.slice(anchor, anchor + 32768);
        const gt = /,([A-Za-z_$][\w$]*)=globalThis,/.exec(tail);
        if (gt) {
          const pos = anchor + gt.index;
          code = code.slice(0, pos) + ',' + gt[1] + '=(__pccEnv.ns=' + nsName + ',globalThis),' + code.slice(pos + gt[0].length);
          earlyHook = 1;
        }
      }
    }
    if (!sealedHook && !earlyHook) throw new Error('这个版本的游戏结构变了：找不到模块表入口');
    if (langSrc) { try { run(env, langSrc, slot); } catch (e) { /* 没有语言包时退回法语原文 */ } }
    let error = null;
    try { run(env, code, slot); } catch (e) { error = e; }
    const ns = slot.ns;
    if (!ns || !ns.Game || !ns.Underground || !ns.Adventure || !ns.CONFIG || !ns.STORY) {
      throw new Error('游戏副本没能启动' + (error ? '：' + (error.message || error) : ''));
    }
    return { ns, env, error, src };
  }

  /* 与游戏相同的固定随机数（存档里的训练师标识 + 场景 + 序号 → [0,1)）。 */
  function hash(text, seeds) {
    let a = 1779033703 ^ (seeds[0] << 16 | seeds[1]);
    let b = 3144134277 ^ (seeds[2] << 16 | seeds[3]);
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      a = Math.imul(a ^ ch, 2654435761);
      b = Math.imul(b ^ ch, 1597334677);
    }
    a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909);
    b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)) / 9007199254740992;
  }

  const DEFAULT_SEEDS = [24348, 41597, 15337, 49222];

  /* 从 bundle 里找出随机数种子，并用游戏自己的 fixedRoll 核对；核对不过说明算法变了。 */
  function findSeeds(ns, src) {
    const G = ns.Game;
    const trainer = { since: 1700000000123, id: '04217', name: 'T', sprite: 'red', tag: '0001' };
    const probes = [['egg', 7, 0], ['egg', 7, 1], ['geode2', 3, 9], ['fossil:lz9x1ab', 55, 1]];
    let realRolls = null;
    try {
      const st = G.freshState();
      st.trainer = trainer;
      realRolls = G.sandbox(st, () => probes.map((p) => G.fixedRoll(p[0], p[1], p[2])));
    } catch (e) { return { seeds: DEFAULT_SEEDS, ok: false }; }
    const key = (p) => trainer.since + ':' + trainer.id + '|' + p[0] + '|' + p[1] + '|' + p[2];
    const fits = (seeds) => probes.every((p, i) => hash(key(p), seeds) === realRolls[i]);
    const cands = [DEFAULT_SEEDS];
    const m = /\[(\d{1,6}),(\d{1,6}),(\d{1,6}),(\d{1,6})\];function [\w$]+\([\w$]+\)\{let [\w$]+=1779033703/.exec(src || '');
    if (m) cands.unshift([+m[1], +m[2], +m[3], +m[4]]);
    for (const seeds of cands) if (fits(seeds)) return { seeds, ok: true };
    return { seeds: cands[0], ok: false };
  }

  /* 异色是否只有最初形态能交换。游戏在 v0.5.141 加了这条限制、v0.5.142 又撤回，
   * 并说之后还会调整，所以不看版本号，直接拿一只进化后的异色问游戏的 tradeBlock。 */
  function probeTradeBaseOnly(ns) {
    const G = ns.Game;
    try {
      const quest = (ns.CONFIG.ONLINE_TRADE && ns.CONFIG.ONLINE_TRADE.QUEST) || [];
      const evolved = ns.POKEDEX.find((m) => m.id <= 649 && !m.legendary && !m.mythical && !m.unique && !quest.includes(m.id) && !G.shinyTradeBase(m.id));
      if (!evolved) return false;
      const mk = (id, shiny) => ({ uid: 'pcc-probe-' + id, id, level: 50, xp: 0, caughtAt: 1, shiny, reg: 'kanto' });
      const target = mk(evolved.id, true), team = [mk(16, false), mk(19, false)];
      const st = G.freshState();
      st.mons = [target].concat(team);
      st.team = team.map((m) => m.uid);
      return G.sandbox(st, () => {
        const asShiny = !!G.tradeBlock(target);
        target.shiny = false;
        return asShiny && !G.tradeBlock(target);
      });
    } catch (e) { return false; }
  }

  /* 读出预测所需的全部规则与数据。必须在载入玩家存档之前调用（地区的开放状态此时还是出厂值）。 */
  function extract(booted, info) {
    const ns = booted.ns, G = ns.Game, C = ns.CONFIG, S = ns.STORY, F = ns.FORMS, P = C.PENSION, U = C.UNDERGROUND;
    const t = typeof ns._t === 'function' ? ns._t : (x) => x;
    const typeKeys = Object.keys(ns.TYPES);
    const sum = (o) => Object.values(o || {}).reduce((s, n) => s + n, 0);

    const species = {};
    const kids = {};
    for (const m of ns.POKEDEX) {
      const prev = G.PREVO[m.id];
      const flags = (m.legendary ? 1 : 0) | (m.mythical ? 2 : 0) | (m.baby ? 4 : 0) | (m.unique ? 8 : 0) | (prev && prev.family ? 16 : 0);
      species[m.id] = [m.name, m.types.map((x) => typeKeys.indexOf(x)), G.tierIndex(m.id), flags, prev ? prev.from : 0, m.num || 0, sum(m.stats)];
      const k = G.familyKids(m.id);
      if (k.length) kids[m.id] = k;
    }

    const forms = { base: {}, single: [], egg: {}, plate: {}, weather: [] };
    for (const f of F.LIST) {
      forms.base[f.id] = f.base;
      if (f.single && !forms.single.includes(f.base)) forms.single.push(f.base);
      if (f.egg != null) forms.egg[f.id] = f.egg;
      if (f.plate) forms.plate[f.plate] = f.id;
      if (f.weather && !forms.weather.includes(f.base)) forms.weather.push(f.base);
    }

    const lastChapter = S.CHAPTERS.length - 1;
    const regions = S.REGIONS.filter((r) => r.key).map((r) => {
      const all = S.chaptersOf(r.key);
      const league = all.filter((i) => S.CHAPTERS[i].league);
      const list = league.length ? league : all;
      const top = list.length ? Math.max(...list) : -1;
      const champ = list.length ? S.CHAPTERS[list[list.length - 1]].steps.find((s) => s.kind === 'gym' && s.champion) : null;
      const gyms = top === lastChapter ? S.CHAPTERS[top].steps.filter((s) => s.kind === 'gym') : [];
      const lastGym = gyms[gyms.length - 1];
      return {
        key: r.key, name: t(r.name), dex: r.dex || null, open: !!r.open, follows: !!r.follows,
        first: S.firstChapterOf(r.key), doneAfter: top, badge: champ ? champ.badge : null,
        leader: lastGym && lastGym.leader ? top + ':' + lastGym.leader : null,
      };
    });
    const regionKeys = regions.map((r) => r.key);
    const chapters = S.CHAPTERS.map((c, i) => regionKeys.indexOf((S.regionOf(i) || {}).key));
    const eggPlaces = {};
    S.CHAPTERS.forEach((c, i) => {
      for (const s of c.steps) {
        if (s.name && (s.kind === 'egg' || Object.keys(s.loot || {}).some((k) => k.startsWith('egg:'))) && !(s.name in eggPlaces)) {
          eggPlaces[s.name] = (S.regionOf(i) || {}).key || null;
        }
      }
    });

    const questKeys = {};
    for (const h of Object.values(ns.HABITATS || {})) {
      for (const [k, v] of Object.entries(h || {})) {
        if (k.startsWith('quest:')) for (const id of Object.keys(v || {})) questKeys[id] = k.slice(6);
      }
    }

    const loot = U.LOOT;
    const seeds = findSeeds(ns, booted.src);
    const data = {
      v: 7,
      build: Object.assign({ bundle: '', version: String(C.VERSION || '?') }, info || {}),
      seeds: seeds.seeds, seedsOk: seeds.ok,
      saveKey: C.SAVE_KEY, shinyRate: C.SHINY_RATE, maxLevel: C.MAX_LEVEL, ditto: G.DITTO,
      questKeys,
      pension: {
        lays: P.LAYS || {}, berries: Object.fromEntries(Object.entries(P.BERRIES).map(([k, v]) => [k, v.minutes])),
        slots: P.SLOTS, incubator: P.INCUBATOR, eggMin: P.EGG_MIN, hatchMin: P.HATCH_MIN, eggLevel: P.EGG_LEVEL,
        shinyRate: P.SHINY_RATE, parentRate: P.SHINY_PARENT_RATE, parentRateOld: P.SHINY_PARENT_RATE_OLD,
        shinyBerry: P.SHINY_BERRY, berryMult: P.SHINY_BERRY_MULT, berryMax: P.SHINY_BERRY_MAX || 1,
        noEgg: P.NO_EGG || [], questEgg: P.QUEST_EGG || [],
      },
      under: {
        team: U.TEAM, perDay: U.PER_DAY, perBought: U.PER_BOUGHT, slots: U.SLOTS, slotBuy: U.SLOT_BUY, lv0: U.LV0, step: U.STEP,
        over: U.OVER, deepFrom: U.DEEP_FROM || 0, deepOver: U.DEEP_OVER != null ? U.DEEP_OVER : U.OVER, floors: U.FLOORS, camp: U.CAMP, guardEvery: U.GUARD_EVERY, guardMult: U.GUARD_MULT, guardPool: U.GUARD_POOL, stepMs: U.STEP_MS,
        floorExtra: U.FLOOR_EXTRA, wallMs: U.WALL_MS, wallFrom: U.WALL_FROM || {}, wallSlow: U.WALL_SLOW, starts: U.START_FLOORS || [], startBonus: U.START_BONUS || {}, openBadge: U.OPEN_BADGE,
        place: U.PLACE, themes: U.THEMES.map((x) => ({ key: x.key, name: t(x.name), types: x.types })),
        geodeUp: U.GEODE_UP, gemPrice: U.GEM_PRICE || [100, 170, 340, 1000], gemFuse: U.GEM_FUSE, gemFuseTop: U.GEM_FUSE_TOP, rankMax: U.RANK_MAX, rankStat: U.RANK_STAT,
        milestones: (U.MILESTONES || []).map((m) => ({ floor: m.floor, geode: m.geode == null ? null : m.geode })),
        bands: loot.BANDS, plates: Object.keys(loot.PLATES), fossils: loot.FOSSILS, fossilAfter: loot.FOSSIL_AFTER || [],
        loot: {
          money: loot.MONEY || [], fight: loot.FIGHT || [], shards: loot.SHARDS || [], guardShards: loot.GUARD_SHARDS || [],
          guardMult: loot.GUARD_MULT || 3, wallRolls: loot.WALL_ROLLS || 2, guardRolls: loot.GUARD_ROLLS || 2, plateTheme: loot.PLATE_THEME || 4,
          items: (loot.ITEMS || []).map((x) => ({ id: x.id, kind: x.kind, guard: !!x.guard, tier: x.tier == null ? null : x.tier, of: x.of || null, w: x.w })),
          itemRegs: (() => {
            const out = {}, evos = Object.values(ns.EVOLUTIONS || {}).reduce((a, l) => a.concat(l || []), []);
            const ids = new Set();
            (loot.ITEMS || []).forEach((x) => { if (x.kind === 'item') (x.of || [x.id]).forEach((id) => ids.add(id)); });
            ids.forEach((id) => {
              if (id.endsWith('-stone') && !/^(fire|water|thunder|leaf|moon)-/.test(id)) {
                out[id] = [id === 'sun-stone' ? 'johto' : 'sinnoh'];
              } else {
                const regs = Array.from(new Set(evos.filter((e) => e.item === id).map((e) => G.regionOfDex(e.to)).filter(Boolean)));
                if (regs.length) out[id] = regs;
              }
            });
            return out;
          })(),
        },
      },
      trade: {
        days: C.ONLINE_TRADE.DAYS, quest: C.ONLINE_TRADE.QUEST || [], noShiny: C.ONLINE_TRADE.NO_SHINY || [],
        questShiny: !!C.ONLINE_TRADE.QUEST_SHINY, baseOnly: probeTradeBaseOnly(ns), adventPlace: (ns.Advent && ns.Advent.PLACE) || '',
      },
      advent: C.ADVENT ? {
        on: !!C.ADVENT.ON, from: C.ADVENT.FROM || '', to: C.ADVENT.TO || '', days: C.ADVENT.DAYS || 24,
      } : null,
      teamApart: C.TEAM_APART || [],
      typeKeys,
      typeNames: typeKeys.map((k) => ns.TYPES[k].fr),
      typeColors: typeKeys.map((k) => ns.TYPES[k].color),
      chart: typeKeys.map((a) => typeKeys.map((d) => (ns.TYPE_CHART[a] && ns.TYPE_CHART[a][d] != null ? ns.TYPE_CHART[a][d] : 1))),
      tierNames: C.TIERS.map((x) => t(x.label)),
      geodeNames: loot.GEODES.map((x) => t(x)),
      gemNames: [0, 1, 2, 3, 4].map((i) => ns.Underground.gemName('{type}:' + i)),
      plateNames: Object.fromEntries(Object.entries(loot.PLATES).map(([k, v]) => [k, t(v)])),
      items: Object.assign({}, ns.ITEM_NAMES),
      regions, chapters, eggPlaces, species, kids, forms,
      // 章节名、各地区的联盟章节、增益树果：首页和「自动化」不启动引擎也要用
      chapterNames: S.CHAPTERS.map((c) => t(c.name)),
      leagues: Object.fromEntries(regionKeys.map((k) => [k, S.chaptersOf(k).filter((i) => S.CHAPTERS[i].league)])),
      buffs: {
        min: C.BUFF_MIN, stack: C.BUFF_STACK,
        berries: Object.fromEntries(Object.entries(C.BUFF_BERRIES || {}).map(([k, v]) => [k, { family: v.family, mult: v.mult, rank: v.rank || 0 }])),
      },
      // 昼夜（游戏 DAYTIME）：各时段从几点开始；标了 day 的章节在还没通过之前一直是白天。面板的「自动」主题跟着它
      daytime: {
        phases: (ns.DAYTIME && ns.DAYTIME.PHASES ? ns.DAYTIME.PHASES : []).map((p) => [p.key, p.from]),
        dayChapters: S.CHAPTERS.map((c, i) => (c.day ? i : -1)).filter((i) => i >= 0),
      },
      dexTotal: ns.POKEDEX.filter((m) => !(m.num && m.num !== m.id)).length,
      // 训练家卡片上的徽章：各地区道馆徽章的名字（游戏 STORY.BADGE_IMG*，只数这些，联盟冠军之类的标记不算）
      badgeSets: [['kanto', S.BADGE_IMG], ['johto', S.BADGE_IMG_JOHTO], ['hoenn', S.BADGE_IMG_HOENN], ['sinnoh', S.BADGE_IMG_SINNOH], ['unova', S.BADGE_IMG_UNOVA]]
        .map(([key, img]) => [key, Object.keys(img || {})]).filter((x) => x[1].length),
    };
    return data;
  }

  /* 载入玩家存档后可用的引擎接口：选队与实战模拟。 */
  function createEngine(booted) {
    const ns = booted.ns, env = booted.env, G = ns.Game, A = ns.Adventure, UG = ns.Underground, C = ns.CONFIG;
    const U = C.UNDERGROUND;
    let loaded = false;
    // 游戏载入存档时会把去过的地区标成开放，而且不会再改回去；换存档前先恢复出厂值
    const openAtBoot = ns.STORY.REGIONS.map((r) => r.open);

    /* 游戏时钟的偏移：页面那边校准好的「游戏时间 − 本机时间」。副本里游戏的 Clock 连不上服务器，
     * 只会用本机时间；这里让它和页面上的游戏时钟一致（天气、昼夜、开放时段都读它）。 */
    let clockOffset = 0;
    const realNow = () => Date.now();
    function setClock(offset) {
      clockOffset = Math.round(+offset || 0);
      const clock = ns.Clock;
      if (clock && typeof clock.now === 'function') { try { clock.now = () => realNow() + clockOffset; } catch (e) { /* 被封存了：保持原样 */ } }
      return clockOffset;
    }
    const loadHooks = [];
    let saveSnap = null;
    const lootCache = new Map();
    const itemValCache = new Map();
    const themeScoreCache = new Map();
    const shopById = new Map((C.SHOP || []).map((x) => [x.id, x]));
    const evosAll = [];
    for (const l of Object.values(ns.EVOLUTIONS || {})) if (Array.isArray(l)) for (const e of l) evosAll.push(e);
    const getSnap = () => (saveSnap || (saveSnap = JSON.stringify(G.S)));
    booted.getSnap = getSnap;
    function loadSave(json) {
      ns.STORY.REGIONS.forEach((r, i) => { if (openAtBoot[i] === undefined) delete r.open; else r.open = openAtBoot[i]; });
      env.store.clear();
      env.store.set(C.SAVE_KEY, typeof json === 'string' ? json : JSON.stringify(json));
      G.load();
      loaded = true;
      saveSnap = JSON.stringify(G.S);
      lootCache.clear();
      itemValCache.clear();
      themeScoreCache.clear();
      loadHooks.forEach((fn) => fn(saveSnap));
      return { mons: G.allMons().length, best: UG.best(), starts: UG.starts(), unlocked: UG.unlocked() };
    }
    const need = () => { if (!loaded) throw new Error('还没有载入存档'); };
    const brief = (m) => ({ uid: m.uid, id: m.id, level: m.level, rank: G.rankOf(m), shiny: !!m.shiny });

    /* 实际当前等级的能力值总和（避免 G.statTotal 把刚升阶回 5 级的宝可梦误当成满级主力） */
    function realStat(m) {
      try {
        if (typeof G.stats === 'function') {
          const st = G.stats(m);
          if (st && st.hp) return (st.hp || 0) + (st.atk || 0) + (st.def || 0) + (st.spa || 0) + (st.spd || 0) + (st.spe || 0);
        }
        return G.statTotal(m) * Math.pow(Math.max(1, m.level || 1) / 100, 1.5);
      } catch (e) { return 0; }
    }
    /* 单怪克制值截顶（上限 2.5 倍中位数），避免幽灵/钢系对个别招式免疫时把分母压到 1 导致总分虚高 */
    function capVals(arr) {
      if (!arr.length) return arr;
      const s = arr.slice().sort((a, b) => a - b);
      const hi = Math.max(1, (s[Math.floor(s.length / 2)] || 1) * 2.5);
      return arr.map((v) => Math.min(v, hi));
    }
    const gmean = (arr) => (arr.length ? Math.exp(arr.reduce((s, v) => s + Math.log(Math.max(0.05, v)), 0) / arr.length) : 1);
    function wildSample(theme) {
      const th = UG.themeOf(theme), types = (th && th.types) || [];
      const wildAll = Object.keys(G.DEX).map(Number).filter((id) => { const d = G.DEX[id]; return d && (d.types || []).some((t) => types.indexOf(t) >= 0) && !G.isLegend(id); });
      const step = Math.max(1, Math.floor(wildAll.length / 30));
      return wildAll.filter((x, i) => i % step === 0);
    }
    /* 团队短板校验（检查每个守卫上队内前两名的抗压均值，防止全队被同一个守卫克死） */
    function guardSafetyOf(t, exp) {
      const nG = t.length && t[0].gv ? t[0].gv.length : 0;
      if (!nG) return 1;
      let worst = Infinity, sum = 0;
      for (let i = 0; i < nG; i++) {
        const vs = t.map((x) => x.gv[i] || 0).sort((a, b) => b - a);
        const top2 = vs.length >= 2 ? 0.6 * vs[0] + 0.4 * vs[1] : (vs[0] || 0);
        if (top2 < worst) worst = top2;
        sum += top2 / nG;
      }
      return Math.pow(Math.min(1, Math.max(0.1, worst / Math.max(0.1, sum))), exp || 0.35);
    }

    /* 单只宝可梦对某主题的守卫/野生克制评分按存档缓存，避免 advise 与 priorOf 重复计算数万次 counterParts */
    function monScoreFor(themeKey, guards, wild, m) {
      let byMon = themeScoreCache.get(themeKey);
      if (!byMon) themeScoreCache.set(themeKey, byMon = new Map());
      let hit = byMon.get(m.uid);
      if (hit) return hit;
      const gv = capVals(guards.map((id) => A.counterParts(m, { id, level: 100, boss: false }).value));
      const wv = capVals(wild.map((id) => A.counterParts(m, { id, level: 100, boss: false }).value));
      const g = gmean(gv), w = gmean(wv), p = realStat(m);
      const v = p * Math.pow(Math.max(0.05, g), 0.55) * Math.pow(Math.max(0.05, w), 0.45);
      hit = { gv, g, w, p, v };
      byMon.set(m.uid, hit);
      return hit;
    }

    /* 综合当前等级能力值 × 守卫克制^0.55 × 野生克制^0.45（截顶防免疫虚高），并在前排候选中结合团队守卫短板校验选出最佳三人组。 */
    /* prefer：玩家给这个主题预设的队员（能派的排在前面，不够的位置用综合分最高的补）。
     * pool：玩家给这个主题的预选（最多 10 只）：没有预设队伍时，先只在预选里按同样的算法挑，凑不满再从全部里补 */
    function advise(themeKey, exclude, prefer, pool) {
      need();
      const skip = new Set(exclude || []);
      const guards = UG.guardsOf(themeKey), wild = wildSample(themeKey);
      const blocked = { used: 0, away: 0, picked: 0 };
      let cands = [];
      for (const m of G.allMons()) {
        if (skip.has(m.uid)) { blocked.picked++; continue; }
        if (UG.why(m)) { if (UG.today().used[m.uid]) blocked.used++; else blocked.away++; continue; }
        const sc = monScoreFor(themeKey, guards, wild, m);
        cands.push({ m, v: sc.v, gv: sc.gv, g: sc.g, w: sc.w, p: sc.p });
      }
      cands.sort((a, b) => b.v - a.v);
      const seen = new Set();
      cands = cands.filter((c) => { const k = G.beingOf(c.m); return !k || (!seen.has(k) && !!seen.add(k)); });
      const ranked = cands.slice(0, 12).map((c) => Object.assign(brief(c.m), { value: c.v }));
      const pref = (prefer || []).map((u) => G.getMon(u)).filter((m) => m && !skip.has(m.uid) && !UG.why(m)).slice(0, U.TEAM);
      if (pref.length) {
        const keys = new Set(pref.map((m) => G.beingOf(m)));
        const picked = pref.map((m) => m.uid);
        for (const c of cands) {
          if (picked.length >= U.TEAM) break;
          if (picked.includes(c.m.uid) || keys.has(G.beingOf(c.m)) || picked.some((u) => G.teamApart(G.getMon(u), c.m))) continue;
          keys.add(G.beingOf(c.m));
          picked.push(c.m.uid);
        }
        return { theme: themeKey, guards, team: picked, ranked, candidates: cands.length, blocked, preset: pref.length };
      }
      const okTrio = (t) => new Set(t.map((x) => G.beingOf(x.m) || x.m.uid)).size === t.length && !t.some((x, i) => t.some((y, j) => j > i && G.teamApart(x.m, y.m)));
      const pickBest3 = (list) => {
        const top = list.slice(0, 14);
        if (top.length < U.TEAM) return top.map((x) => x.m.uid);
        let best = null, bestSc = -1;
        for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) for (let k = j + 1; k < top.length; k++) {
          const t = [top[i], top[j], top[k]];
          if (!okTrio(t)) continue;
          const sc = t.reduce((s, x) => s + x.v, 0) * guardSafetyOf(t, 0.35);
          if (sc > bestSc) { bestSc = sc; best = t; }
        }
        return best ? best.map((x) => x.m.uid) : [];
      };
      const inPool = new Set(pool || []);
      if (inPool.size) {
        const picked = pickBest3(cands.filter((c) => inPool.has(c.m.uid)));
        if (picked.length) {
          const keys = new Set(picked.map((u) => G.beingOf(G.getMon(u))));
          for (const c of cands) {
            if (picked.length >= U.TEAM) break;
            if (picked.includes(c.m.uid) || keys.has(G.beingOf(c.m)) || picked.some((u) => G.teamApart(G.getMon(u), c.m))) continue;
            keys.add(G.beingOf(c.m));
            picked.push(c.m.uid);
          }
          return { theme: themeKey, guards, team: picked, ranked, candidates: cands.length, blocked, fromPool: picked.filter((u) => inPool.has(u)).length };
        }
      }
      let team = pickBest3(cands);
      if (team.length < U.TEAM) {
        const keys = new Set(team.map((u) => G.beingOf(G.getMon(u))));
        for (const c of cands) {
          if (team.length >= U.TEAM) break;
          if (team.includes(c.m.uid) || keys.has(G.beingOf(c.m)) || team.some((u) => G.teamApart(G.getMon(u), c.m))) continue;
          keys.add(G.beingOf(c.m));
          team.push(c.m.uid);
        }
      }
      return { theme: themeKey, guards, team, ranked, candidates: cands.length, blocked };
    }

    /* 第 k 次重放的种子：同一主题、同一个 k 永远是同一个种子，两支队伍的第 k 次运气相同（配对比较）。
     * salt 换一组完全不同的种子（复核、重复实验用）。 */
    function seedOf(themeKey, k, salt) {
      let h = (2166136261 ^ (salt >>> 0)) >>> 0;
      for (const c of String(themeKey) + ':' + k) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      return h >>> 0;
    }
    function seeded(seed) {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    booted.seeded = seeded;
    // 探险战利品精确期望估值（按游戏 Underground.pe + Da 解析计算，零掉落方差）：
    // 金币照算，道具按商店/回收价，碎片按 1,000 ₽/个（与奇异糖果 20,000 ₽ = 20 碎片一致），晶洞按含升档期望的半颗柜台宝石价折算。
    const SHARD_PRICE = 1000;
    function itemValue(k) {
      if (itemValCache.has(k)) return itemValCache.get(k);
      let res = 0;
      const it = shopById.get(k);
      if (it) { try { res = G.shopPrice(it); } catch (e) { res = it.price || 0; } }
      else {
        const v = C.SELL && C.SELL.VALUE && C.SELL.VALUE[k];
        if (v) res = v;
        else { try { res = G.sellPrice(k) / ((C.SELL && C.SELL.RATE) || 1) || 0; } catch (e) { res = 0; } }
      }
      itemValCache.set(k, res);
      return res;
    }
    function geodeTierCount() {
      const names = Array.isArray(U.GEM_NAMES) ? U.GEM_NAMES.length : 4;
      const items = (U.LOOT && U.LOOT.ITEMS) || [];
      const tiers = items.reduce((m, x) => (x && x.kind === 'geode' && Number.isFinite(x.tier) ? Math.max(m, x.tier + 1) : m), 1);
      return Math.max(1, names, tiers);
    }
    function geodeShardVals() {
      const n = geodeTierCount();
      const prices = Array.isArray(U.GEM_PRICE) && U.GEM_PRICE.length >= 4 ? U.GEM_PRICE : [100, 170, 340, 1000];
      const ups = Array.isArray(U.GEODE_UP) ? U.GEODE_UP : [0.1, 0.06, 0.03];
      const out = Array(n).fill(0);
      for (let t = n - 1; t >= 0; t--) {
        const up = t < ups.length ? (+ups[t] || 0) : 0;
        const base = (prices[t] || (t >= prices.length ? (prices[prices.length - 1] || 1000) * 3 : 0)) * 0.5;
        out[t] = (1 - up) * base + up * (t < ups.length ? out[t + 1] : base);
      }
      return out;
    }
    function expectedLootOf(from, to) {
      const L = U.LOOT || {};
      const f0 = Math.max(1, Math.floor(+from || 1));
      const f1 = Math.max(0, Math.min(U.FLOORS || 300, Math.floor(+to || 0)));
      if (f1 < f0 || !Array.isArray(L.ITEMS)) return { money: 0, items: 0, shards: 0, geodes: Array(geodeTierCount()).fill(0), fossils: 0, candy: 0, value: 0 };
      const cacheKey = f0 + ':' + f1;
      const cached = lootCache.get(cacheKey);
      if (cached) return cached;
      const bonus = +(U.START_BONUS && U.START_BONUS[f0]) || 1;
      const regOpen = (k) => !!ns.STORY.regionUnlocked(k, G.S.adv);
      const itemOk = (id) => {
        if (id.endsWith('-stone') && !/^(fire|water|thunder|leaf|moon)-/.test(id)) return regOpen(id === 'sun-stone' ? 'johto' : 'sinnoh');
        const list = evosAll.filter((e) => e.item === id);
        return !list.length || list.some((e) => regOpen(G.regionOfDex(e.to)));
      };
      const dexMap = G.S.dex || {};
      const fossilAfter = Array.isArray(L.FOSSIL_AFTER) ? L.FOSSIL_AFTER : [];
      const fossilPool = [];
      Object.entries(L.FOSSILS || {}).forEach(([reg, list]) => {
        if (!regOpen(reg)) return;
        (list || []).forEach(([id, lv]) => {
          if (fossilAfter.indexOf(reg) >= 0 && !(G.famIds ? G.famIds(id) : [id]).some((x) => dexMap[x])) return;
          fossilPool.push({ id, lv, reg });
        });
      });
      const wb = ns.WorldBoss, wbState = wb && typeof wb.state === 'function' ? wb.state() : null;
      const plateOn = !!(wb && typeof wb.open === 'function' && wb.open() &&
        (!!(G.S.wb && G.S.wb.live) || (wbState && wbState.phase !== 'soon' && !(wbState.phase === 'calm' && !wbState.n)) || !!(G.S.seen && G.S.seen[493]) || !!dexMap[493]));
      const pool = L.ITEMS.map((x) => {
        if (x.kind === 'item') return Object.assign({}, x, { of: (x.of || [x.id]).filter(itemOk) });
        if (x.kind === 'fossil') return Object.assign({}, x, { of: fossilPool });
        return x;
      }).filter((x) => (!x.of || x.of.length) && (x.kind !== 'plate' || plateOn));
      const bandOf = (fl) => { let n = 0; (L.BANDS || [1]).forEach((x, i) => { if (fl >= x) n = i; }); return n; };
      let money = 0, items = 0, shards = 0, fossils = 0, candy = 0;
      const GTC = geodeTierCount(), geodes = Array(GTC).fill(0);
      const addRoll = (b, isGuard, rolls) => {
        const active = pool.filter((x) => (x.w[b] || 0) > 0 && (!isGuard || x.guard));
        const sumW = active.reduce((a, x) => a + (x.w[b] || 0), 0);
        if (!(sumW > 0)) return;
        const gMult = isGuard ? (L.GUARD_MULT || 3) : 1;
        for (const x of active) {
          const p = rolls * (x.w[b] / sumW);
          if (x.kind === 'money') money += p * (L.MONEY[b] || 0) * gMult;
          else if (x.kind === 'shards') shards += p * (L.SHARDS[b] || 0) * gMult;
          else if (x.kind === 'geode' && x.tier >= 0 && x.tier < GTC) geodes[x.tier] += p;
          else if (x.kind === 'fossil') fossils += p;
          else if (x.kind === 'item' && x.of && x.of.length) {
            const avg = x.of.reduce((a, id) => a + itemValue(id), 0) / x.of.length;
            items += p * avg;
            if (x.id === 'rare-candy' || x.of.indexOf('rare-candy') >= 0) candy += p / x.of.length;
          }
        }
      };
      const wallRolls = (L.WALL_ROLLS || 2) * bonus;
      const guardRolls = (L.GUARD_ROLLS || 2) * bonus;
      for (let f = f0; f <= f1; f++) {
        const b = bandOf(f);
        money += (L.FIGHT[b] || 0) * bonus;
        addRoll(b, false, wallRolls);
        if (U.GUARD_EVERY && f % U.GUARD_EVERY === 0) {
          shards += (L.GUARD_SHARDS[b] || 0) * bonus;
          addRoll(b, true, guardRolls);
        }
      }
      const gVals = geodeShardVals();
      const geodeVal = geodes.reduce((a, n, t) => a + n * gVals[t] * SHARD_PRICE, 0);
      const res = { money, items, shards, geodes, fossils, candy, value: money + items + shards * SHARD_PRICE + geodeVal };
      lootCache.set(cacheKey, res);
      return res;
    }

    /* 用游戏真实的探险模拟跑一趟。结果带随机性，所以要多跑几趟看分布。
     * seed：这一趟用的种子（游戏的随机全部来自副本自己的 Math.random；模拟只跑微任务，中途不会插进别的指令） */
    // 正在别的探险队里的宝可梦（等它回来再派）：模拟时按 uid 从探险队里取出来用，不改存档
    let awayMons = new Map();
    function awayList() {
      const today = UG.today(), out = [];
      for (const slot of ((G.S.under || {}).slots || [])) for (const m of slot.mons || []) out.push({ m, bay: slot.bay == null ? 0 : slot.bay, end: slot.end, used: !!(today.used || {})[m.uid] });
      return out;
    }
    async function simulate(uids, themeKey, from, seed) {
      need();
      const fallbackAway = awayMons.size ? awayMons : new Map(awayList().map((x) => [x.m.uid, x.m]));
      const mons = uids.map((u) => G.getMon(u) || fallbackAway.get(u)).filter(Boolean);
      if (mons.length !== U.TEAM) throw new Error('队伍必须是 ' + U.TEAM + ' 只可用的宝可梦');
      env.state.timers = true;
      if (seed != null) env.setRandom(seeded(seed));
      try {
        const r = await UG.simulate(mons, UG.themeOf(themeKey), from || 1);
        const steps = Math.max(r.end || 0, r.at.length ? r.at[r.at.length - 1] : r.steps);
        const exp = expectedLootOf(from || 1, r.floors);
        return { floors: r.floors, lost: r.lost || null, guards: r.guards, ms: (steps + 1) * U.STEP_MS, from: from || 1,
          money: exp.money, shards: exp.shards, geodes: exp.geodes, fossils: exp.fossils, candy: exp.candy, value: exp.value };
      } finally { env.state.timers = false; if (seed != null) env.setRandom(null); }
    }

    /* 地下洞窟 100% 精确推演：使用游戏真实探险序号 runN（默认存档 s.under.n）运行 Underground.simulate，
     * 路线、守卫、营地、战斗过程与战利品全部走游戏的 awayDice / fixedRoll，与游戏里点击出发后的真实结果完全一致。 */
    async function exactSimulate(uids, themeKey, from, runN) {
      need();
      const fallbackAway = awayMons.size ? awayMons : new Map(awayList().map((x) => [x.m.uid, x.m]));
      const mons = uids.map((u) => G.getMon(u) || fallbackAway.get(u)).filter(Boolean);
      if (mons.length !== U.TEAM) throw new Error('队伍必须是 ' + U.TEAM + ' 只可用的宝可梦');
      const curN = Number.isInteger(G.S.under && G.S.under.n) && G.S.under.n >= 0 ? G.S.under.n : 0;
      const n = Number.isInteger(runN) && runN >= 0 ? runN : curN;
      const f0 = Math.max(1, Math.floor(+from || 1));
      env.state.timers = true;
      try {
        const r = await UG.simulate(mons, UG.themeOf(themeKey), f0, n);
        const steps = Math.max(r.end || 0, r.at.length ? r.at[r.at.length - 1] : r.steps);
        const sum = UG.lootSum({ res: r }, r.floors, r.loot);
        const lostFoe = r.lost === 'guard'
          ? (r.gfoes && r.gfoes[r.floors + 1]) || null
          : r.lost === 'wild'
            ? (Array.isArray(r.foes) ? r.foes[r.floors] || null : null)
            : null;
        const fossils = [], plates = [], geodeFloors = [];
        let candy = 0;
        for (let i = 0; i < r.floors && i < (r.loot || []).length; i++) {
          for (const e of (r.loot[i] || [])) {
            if (!e || typeof e !== 'object') continue;
            if (e.k === 'fossil') fossils.push({ floor: i + 1, id: e.id, lv: e.lv, reg: e.reg, guard: !!e.guard });
            else if (e.k === 'plate') plates.push({ floor: i + 1, type: e.type, t: e.t, guard: !!e.guard });
            else if (e.k === 'geode') geodeFloors.push({ floor: i + 1, t: e.t, guard: !!e.guard });
            else if (e.k === 'item' && e.id === 'rare-candy') candy++;
          }
        }
        const xp = {};
        for (const m of mons) {
          const arrXp = r.xp && r.xp[m.uid];
          xp[m.uid] = r.floors && Array.isArray(arrXp) ? (arrXp[r.floors - 1] || 0) : 0;
        }
        return {
          runN: n, theme: themeKey, from: f0, floors: r.floors, lost: r.lost || null, lostFoe,
          guards: r.guards, ms: (steps + 1) * U.STEP_MS, cleared: r.floors >= U.FLOORS,
          loot: Object.assign({}, sum, { candy }), fossils, plates, geodeFloors, xp,
          gfoes: r.gfoes || {}, camps: Array.isArray(r.camps) ? r.camps : [],
        };
      } finally { env.state.timers = false; }
    }

    /* 计算单次 exactSimulate 结果的精确战利品评分（与 underground.js › scoreExact 保持一致） */
    function evalExactReward(res, fossilBase, ownedShinySet) {
      const gVals = geodeShardVals();
      const geodes = (res && res.loot && Array.isArray(res.loot.geodes)) ? res.loot.geodes : [0, 0, 0, 0];
      const shards = (res && res.loot && res.loot.shards) || 0;
      const geodeShards = geodes.reduce((a, c, t) => a + (c || 0) * gVals[t], 0);
      const shardEq = shards + geodeShards;
      let shinyCount = 0, freshShiny = 0;
      const gotFresh = new Set();
      const hasTrainer = !!(G.S && G.S.trainer);
      if (hasTrainer && res && Array.isArray(res.fossils)) {
        const base = Number.isInteger(fossilBase) ? fossilBase : (Number.isFinite(G.S.fossilN) ? G.S.fossilN : 0);
        for (let i = 0; i < res.fossils.length; i++) {
          const f = res.fossils[i];
          const rate = G.shinyRate(f.reg);
          if (G.fixedRoll('fossil', base + i) < rate) {
            shinyCount++;
            if (!ownedShinySet.has(f.id) && !gotFresh.has(f.id)) {
              freshShiny++;
              gotFresh.add(f.id);
            }
          }
        }
      }
      const plateCount = (res && Array.isArray(res.plates)) ? res.plates.length : 0;
      const rewardScore = freshShiny * 1e7 + shinyCount * 1e6 + plateCount * 5e5 +
        (geodes[4] || 0) * 5e4 + (geodes[3] || 0) * 2e4 + (geodes[2] || 0) * 3e3 + shardEq;
      return { freshShiny, shinyCount, plateCount, superGeodes: geodes[4] || 0, legendGeodes: geodes[3] || 0, rareGeodes: geodes[2] || 0, shardEq, rewardScore };
    }

    function cmpExactResult(a, b, goal) {
      if (!a) return -1;
      if (!b) return 1;
      if (goal === 'reward') {
        if (a.rewardScore !== b.rewardScore) return a.rewardScore - b.rewardScore;
        if (a.floors !== b.floors) return a.floors - b.floors;
        return b.ms - a.ms;
      }
      if (a.floors !== b.floors) return a.floors - b.floors;
      if (a.rewardScore !== b.rewardScore) return a.rewardScore - b.rewardScore;
      return b.ms - a.ms;
    }

    /* ---------- 地下洞窟：基于真实序号 s.under.n 的 100% 精确搜队与选起点 ----------
     * 每支候选三人组只需调用 1 次 exactSimulate，即可获得 100% 精确的层数、耗时、卡关怪与战利品。
     * goal：'floors' = 精确层数最高优先（平层看收益 → 耗时）；'reward' = 精确综合收益最高优先（同收益看层数 → 耗时）。
     * fixedTeam：若传入完整预设队，则不换人，仅精确测算该队结果（用于跨空闲槽位比较）。 */
    async function underExactSearch(a, io) {
      need();
      io = io || {};
      const theme = a.theme;
      const curN = Number.isInteger(G.S.under && G.S.under.n) && G.S.under.n >= 0 ? G.S.under.n : 0;
      const runN = Number.isInteger(a.runN) && a.runN >= 0 ? a.runN : curN;
      const goal = a.goal === 'reward' ? 'reward' : 'floors';
      const baseFrom = Math.max(1, Math.floor(+a.from || 1));
      const startsRaw = Array.isArray(a.starts) && a.starts.length ? a.starts.map((x) => Math.max(1, Math.floor(+x || 1))) : [baseFrom];
      const starts = Array.from(new Set(startsRaw)).sort((x, y) => x - y);
      const skip = new Set(a.exclude || []);
      const budget = Math.max(4, Math.min(48, Math.round(a.budget || 20)));
      const ownedShinySet = new Set(Array.isArray(a.ownedShinyIds) ? a.ownedShinyIds : G.allMons().filter((m) => m.shiny).map((m) => m.id));
      const fossilBase = Number.isInteger(a.fossilBase) ? a.fossilBase : null;
      const stop = () => !!(io.cancelled && io.cancelled());

      let used = 0;
      const evalOne = async (team, from) => {
        used++;
        const r = await exactSimulate(team, theme, from, runN);
        const rw = evalExactReward(r, fossilBase, ownedShinySet);
        const item = Object.assign({ team: team.slice() }, r, rw);
        if (io.progress) io.progress({ used, budget, theme, bestFloors: item.floors });
        if (io.pause && used % 2 === 0) await io.pause();
        return item;
      };

      // 1. 固定预设队模式：不换人，仅精确测算
      if (Array.isArray(a.fixedTeam) && a.fixedTeam.length === U.TEAM) {
        const res = await evalOne(a.fixedTeam, baseFrom);
        return {
          theme, runN, goal, used, cancelled: stop(), fixed: true,
          team: res.team, from: res.from, best: res, starts: [res], tested: 1,
        };
      }

      // 2. 确定基准队（incumbent）：优先使用传入的，否则用 advise 算一支
      const adv = (Array.isArray(a.incumbent) && a.incumbent.length === U.TEAM)
        ? { team: a.incumbent.slice() }
        : advise(theme, a.exclude, a.prefer, a.pool);
      const inc = adv.team || [];
      if (inc.length < U.TEAM) {
        return { theme, runN, goal, used: 0, cancelled: false, team: [], from: baseFrom, best: null, starts: [], tested: 0, why: '可派出的宝可梦不足 ' + U.TEAM + ' 只' };
      }

      // 3. 若需要多起点比较，先用基准队精确测遍各起点，锁定本目标下的最佳起点作为搜队基准层
      let searchFrom = baseFrom;
      let best = null;
      const incByStart = new Map();
      if (starts.length > 1) {
        for (const s0 of starts) {
          if (stop()) break;
          const res = await evalOne(inc, s0);
          incByStart.set(s0, res);
          if (!best || cmpExactResult(res, best, goal) > 0) best = res;
        }
        if (best) searchFrom = best.from;
      } else {
        best = await evalOne(inc, baseFrom);
        incByStart.set(baseFrom, best);
      }
      if (stop() || !best) {
        return { theme, runN, goal, used, cancelled: stop(), team: best ? best.team : inc, from: best ? best.from : baseFrom, best, starts: Array.from(incByStart.values()), tested: used };
      }

      // 4. 构建候选宝可梦与候选三人组（基于本趟实际出现的真实守卫加权先验 + 卡关怪特化对策宠）
      const pool = G.allMons().filter((m) => !skip.has(m.uid) && !UG.why(m));
      const baseSig = priorOf(theme, pool);
      const baseRes = incByStart.get(searchFrom) || best;
      const actualGuards = [];
      if (baseRes && baseRes.gfoes) {
        const gFloors = Object.keys(baseRes.gfoes).map(Number).filter((f) => f >= searchFrom && isFinite(f)).sort((x, y) => x - y);
        // 聚焦中后程（最近 8 个守卫），按本趟真实出场频次保留，避免为本趟未出现的守卫浪费名额
        const tail = gFloors.slice(Math.max(0, gFloors.length - 8));
        for (const f of tail) {
          const gid = baseRes.gfoes[f];
          if (gid) actualGuards.push(gid);
        }
      }
      if (baseRes && baseRes.lost === 'guard' && baseRes.lostFoe) {
        actualGuards.push(baseRes.lostFoe);
      }
      const sig = actualGuards.length
        ? baseSig.map((x) => {
          const gv = capVals(actualGuards.map((id) => A.counterParts(x.m, { id, level: 100, boss: false }).value));
          return { m: x.m, g: gmean(gv), gv, w: x.w, p: x.p, r: x.r };
        })
        : baseSig;
      const score = PRIORS.pgw;
      const top = (key, n) => sig.slice().sort((x, y) => y[key] - x[key]).slice(0, n);
      const pw1 = (x) => x.p * Math.sqrt(Math.max(0.01, x.g * x.w));
      const cand = new Map();
      [
        top('g', 6),
        top('w', 6),
        top('p', 6),
        sig.slice().sort((x, y) => pw1(y) - pw1(x)).slice(0, 8),
        sig.filter((x) => x.r > 0).sort((x, y) => pw1(y) - pw1(x)).slice(0, 3),
        sig.filter((x) => inc.indexOf(x.m.uid) >= 0),
        sig.filter((x) => (a.pool || []).indexOf(x.m.uid) >= 0),
      ].forEach((l) => l.forEach((x) => cand.set(x.m.uid, x)));
      // 如果基准队倒在某只具体守卫/野生怪面前，把专门克制它的前 4 只也拉进候选
      if (baseRes && baseRes.lostFoe) {
        const foe = { id: baseRes.lostFoe, level: 100, boss: false };
        sig.slice()
          .sort((x, y) => (y.p * A.counterParts(y.m, foe).value) - (x.p * A.counterParts(x.m, foe).value))
          .slice(0, 4)
          .forEach((x) => cand.set(x.m.uid, x));
      }

      const cl = Array.from(cand.values());
      const beings = cl.map((x) => G.beingOf(x.m) || x.m.uid);
      const keyOf = (uids) => uids.slice().sort().join(',');
      const incKey = keyOf(inc);
      const trios = [];
      for (let i = 0; i < cl.length; i++) {
        const xi = cl[i], bi = beings[i];
        for (let j = i + 1; j < cl.length; j++) {
          const xj = cl[j], bj = beings[j];
          if (bi === bj || G.teamApart(xi.m, xj.m)) continue;
          for (let k = j + 1; k < cl.length; k++) {
            const xk = cl[k], bk = beings[k];
            if (bk === bi || bk === bj || G.teamApart(xi.m, xk.m) || G.teamApart(xj.m, xk.m)) continue;
            const uids = [xi.m.uid, xj.m.uid, xk.m.uid];
            if (keyOf(uids) === incKey) continue;
            trios.push({ team: uids, score: score([xi, xj, xk]), rank: xi.r + xj.r + xk.r });
          }
        }
      }
      trios.sort((x, y) => (y.score - x.score) || (y.rank - x.rank));

      // 5. 在 searchFrom 上逐一精确推演前 budget 支候选队
      let tested = 1;
      const limit = Math.min(trios.length, budget);
      for (let i = 0; i < limit && !stop(); i++) {
        const res = await evalOne(trios[i].team, searchFrom);
        tested++;
        if (cmpExactResult(res, best, goal) > 0) best = res;
      }

      // 6. 若最优队换成了新队伍且开启了多起点，再把新队伍在其余起点各精确测 1 次
      const bestStarts = [best];
      if (!stop() && starts.length > 1 && keyOf(best.team) !== incKey) {
        const winTeam = best.team.slice();
        for (const s0 of starts) {
          if (s0 === searchFrom || stop()) continue;
          const res = await evalOne(winTeam, s0);
          bestStarts.push(res);
          if (cmpExactResult(res, best, goal) > 0) best = res;
        }
      }

      return {
        theme, runN, goal, used, cancelled: stop(), fixed: false,
        team: best.team, from: best.from, best,
        incumbent: incByStart.get(searchFrom) || null,
        starts: bestStarts, tested,
      };
    }

    /* ---------- 地下洞窟：在固定的重放预算里找更好的三人组 ----------
     * a = { theme, from, starts, exclude, incumbent: { team, runs: [{ k, floors, ms, … }] }, budget, salt, left, slots, minutesLeft, prior }
     * 预算 budget = 这次搜索新跑的重放总数，一次不多一次不少。现队伍是平常「每支队伍模拟 N 次」跑过的（种子 0..N-1），这里直接拿来配对，不另算。
     *   先验：不模拟，给候选三人组排名（prior：'pgw' = 每只「满级能力值 × √(对守卫的克制值 × 对这个主题野生宝可梦的克制值)」之和，默认。
     *         在测试存档上和 220 个三人组各 16 次重放的结果比，它排第一的那组离真正最好的不到 0.5 层；只看守卫的 'pg' 有时差 2–3 层）；
     *   复赛：先验前 M 组（最多 3 组；测试存档上真正最好的一组都在先验前 2）各跑种子 0..s2-1，和现队伍同种子配对，
     *         按「比现队伍平均多几层」排（并列看等阶总和）；
     *   决赛：复赛第一名在挑选时没用过的种子上（现队伍已经跑过的那些；不够再两边一起跑新种子）跑满剩下的预算，
     *         配对差的均值减 z 个标准误 > 0 才换（默认 z = 1，单侧约 84%；a.z 可改），否则留现队伍。
     *         决赛种子没参与挑选，挑选偏差进不来；结果里也写了按单侧 95% 会不会换。
     *   起点：留 nS 次给最终队伍在别的起点跑（每个起点至少 3 次），和出发层的结果一起算每个起点的层数、每小时收益，推荐起点。
     * 分配：nS ≈ 15%（只有一个起点时为 0），nF ≈ 40%，其余给复赛；除不尽的零头给决赛。
     * io：{ cancelled(), progress(p), pause() } */
    const T95 = [0, 6.314, 2.92, 2.353, 2.132, 2.015, 1.943, 1.895, 1.86, 1.833, 1.812, 1.796, 1.782, 1.771, 1.761, 1.753, 1.746, 1.74, 1.734, 1.729, 1.725];
    const tCrit = (df) => (df <= 0 ? Infinity : df < T95.length ? T95[df] : 1.645 + 2.4 / df);
    function plan(B, nCh, nStarts) {
      const nS = nStarts > 1 ? Math.min(Math.max(0, Math.round(B * 0.15)), (nStarts - 1) * 4) : 0;
      if (nCh <= 0) return { M: 0, s2: 0, nF: 0, nS, S: 0 };
      const S = Math.max(0, B - nS - Math.max(1, Math.round(B * 0.4)));
      const M = Math.max(1, Math.min(B >= 30 ? 4 : 3, nCh, Math.floor(S / 2) || 1));
      const s2 = Math.floor(S / M);
      return { M, s2, nF: B - nS - M * s2, nS, S };
    }
    function stats(runs) {
      const f = runs.map((r) => r.floors).sort((x, y) => x - y), n = f.length;
      if (!n) return null;
      const at = (p) => f[Math.min(n - 1, Math.max(0, Math.round(p * (n - 1))))];
      const mean = f.reduce((s, x) => s + x, 0) / n;
      const ms = runs.reduce((s, r) => s + r.ms, 0) / n;
      let money = 0, value = 0, shards = 0, fossils = 0;
      const GTCm = geodeTierCount();
      const geodes = Array(GTCm).fill(0);
      for (const r of runs) {
        const e = Array.isArray(r.geodes) ? r : expectedLootOf(r.from || 1, r.floors);
        money += e.money || 0;
        value += e.value || 0;
        shards += e.shards || 0;
        fossils += e.fossils || 0;
        for (let t = 0; t < GTCm; t++) geodes[t] += (e.geodes && e.geodes[t]) || 0;
      }
      return { n, mean, median: at(0.5), p10: at(0.1), p90: at(0.9), worst: f[0], best: f[n - 1], clear: runs.filter((r) => !r.lost).length / n, ms, minMs: Math.min.apply(null, runs.map((r) => r.ms)),
        money: money / n, value: value / n, shards: shards / n, fossils: fossils / n, geodes: geodes.map((x) => x / n) };
    }
    /* 不模拟的打分：克制守卫（截顶防免疫虚高）、克制主题野生（截顶）、当前实际等级能力值总和（p） */
    function priorOf(theme, pool) {
      const guards = UG.guardsOf(theme), wild = wildSample(theme);
      return pool.map((m) => {
        const sc = monScoreFor(theme, guards, wild, m);
        return { m, g: sc.g, gv: sc.gv, w: sc.w, p: sc.p, r: G.rankOf(m) || 0 };
      });
    }
    const guardSafety = (t) => guardSafetyOf(t, 0.35);
    const PRIORS = {
      pgw: (t) => t.reduce((s, x) => s + x.p * Math.sqrt(Math.max(0.01, x.g * x.w)), 0) * guardSafety(t),
      pgw_raw: (t) => t.reduce((s, x) => s + x.p * Math.sqrt(Math.max(0.01, x.g * x.w)), 0),
      pw: (t) => t.reduce((s, x) => s + x.p * Math.max(0.1, x.w), 0),
      pg: (t) => t.reduce((s, x) => s + x.p * Math.max(0.1, x.g), 0),
      w: (t) => t.reduce((s, x) => s + x.w, 0),
      g: (t) => t.reduce((s, x) => s + x.g, 0),
    };
    async function underSearch(a, io) {
      need();
      io = io || {};
      const theme = a.theme, from = a.from || 1, salt = a.salt >>> 0, B = Math.max(0, Math.round(a.budget || 0));
      const skip = new Set(a.exclude || []);
      const inc = (a.incumbent && a.incumbent.team) || [];
      // a.away：可以等它回来的宝可梦（别的探险队里、回来以后今天还能派的）。只在这次搜索里当成能派的
      // a.allMons：忽略今日已出场/探险中限制（自选模拟用）；a.allowAnyInc：允许现队伍包含已出场/探险中宝可梦作为基准
      const allAway = awayList();
      const away = a.allMons
        ? allAway.filter((x) => !skip.has(x.m.uid))
        : allAway.filter((x) => (a.away || []).indexOf(x.m.uid) >= 0 && !x.used && !skip.has(x.m.uid));
      const incAway = (a.allMons || a.allowAnyInc)
        ? allAway.filter((x) => inc.indexOf(x.m.uid) >= 0 && !skip.has(x.m.uid))
        : [];
      awayMons = new Map(away.concat(incAway).map((x) => [x.m.uid, x.m]));
      const poolMap = new Map();
      G.allMons().filter((m) => !skip.has(m.uid) && (a.allMons || !UG.why(m))).forEach((m) => poolMap.set(m.uid, m));
      away.forEach((x) => { if (!poolMap.has(x.m.uid)) poolMap.set(x.m.uid, x.m); });
      const pool = Array.from(poolMap.values());
      const sig = priorOf(theme, pool);
      const score = PRIORS[a.prior] || PRIORS.pgw;
      // 候选：每一项单看排前面的几只，加上升过阶的、现队伍的队员（同种、TEAM_APART 不能同队）
      const top = (key, n) => sig.slice().sort((x, y) => y[key] - x[key]).slice(0, n);
      const pw1 = (x) => x.p * Math.sqrt(Math.max(0.01, x.g * x.w));
      const cand = new Map();
      [top('g', 6), top('w', 6), top('p', 6), sig.slice().sort((x, y) => pw1(y) - pw1(x)).slice(0, 8), sig.filter((x) => x.r > 0).sort((x, y) => pw1(y) - pw1(x)).slice(0, 3), sig.filter((x) => inc.indexOf(x.m.uid) >= 0)]
        .forEach((l) => l.forEach((x) => cand.set(x.m.uid, x)));
      // 玩家给这个主题的预选：都进候选
      sig.filter((x) => (a.pool || []).indexOf(x.m.uid) >= 0).forEach((x) => cand.set(x.m.uid, x));
      const cl = Array.from(cand.values());
      const beings = cl.map((x) => G.beingOf(x.m) || x.m.uid);
      const key = (uids) => uids.slice().sort().join(',');
      const incKey = key(inc), trios = [];
      for (let i = 0; i < cl.length; i++) {
        const xi = cl[i], bi = beings[i];
        for (let j = i + 1; j < cl.length; j++) {
          const xj = cl[j], bj = beings[j];
          if (bi === bj || G.teamApart(xi.m, xj.m)) continue;
          for (let k = j + 1; k < cl.length; k++) {
            const xk = cl[k], bk = beings[k];
            if (bk === bi || bk === bj || G.teamApart(xi.m, xk.m) || G.teamApart(xj.m, xk.m)) continue;
            const uids = [xi.m.uid, xj.m.uid, xk.m.uid];
            if (key(uids) === incKey) continue;
            const t = [xi, xj, xk];
            trios.push({ team: uids, score: score(t), rank: xi.r + xj.r + xk.r, runs: [] });
          }
        }
      }
      trios.sort((x, y) => (y.score - x.score) || (y.rank - x.rank));
      let used = 0;
      const incRuns = new Map(((a.incumbent && a.incumbent.runs) || []).filter((r) => r.k != null && (r.from || 1) === from).map((r) => [r.k, r]));
      const stop = () => !!(io.cancelled && io.cancelled());
      const play = async (team, k, at) => {
        used++;
        const r = await simulate(team, theme, at, seedOf(theme, k, salt));
        r.k = k;
        if (io.progress) io.progress({ used, budget: B });
        if (io.pause && used % 2 === 0) await io.pause();
        return r;
      };
      const incAt = async (k) => { if (!incRuns.has(k)) incRuns.set(k, await play(inc, k, from)); return incRuns.get(k); };
      const incValid = inc.length === U.TEAM && inc.every((u) => {
        if (skip.has(u)) return false;
        const m = G.getMon(u) || ((a.allMons || a.allowAnyInc) ? awayMons.get(u) : null);
        return m && (a.allMons || a.allowAnyInc || !UG.why(m));
      });
      const starts = [from].concat((a.starts || []).filter((x) => x !== from));
      const P = plan(B, incValid ? trios.length : 0, starts.length);
      const goal = a.goal === 'valueH' ? 'valueH' : 'floors';
      const metric = (r) => (goal === 'valueH' ? (r.ms > 0 ? (r.value || 0) / (r.ms / 3600000) : 0) : r.floors);
      const out = { theme, budget: B, plan: P, prior: a.prior || 'pgw', goal, candidates: cl.length, trios: trios.length, screened: [], finals: null, keep: true, why: '', used: 0, cancelled: false };
      const diff = (t) => { const d = t.runs.map((r) => metric(r) - metric(incRuns.get(r.k))); return d.length ? d.reduce((s, x) => s + x, 0) / d.length : -Infinity; };
      const otherStarts = [];
      try {
        if (!incValid) { out.why = '现队伍不完整或有队员不能派出'; return out; }
        let k = 0;
        if (P.M) {
          const semi = trios.slice(0, P.M);
          // 复赛：每组跑种子 0..s2-1；现队伍没跑过的种子要补（算进预算）；留够决赛（至少 2 次）和起点
          const reserve = Math.min(P.nF, 2) + P.nS;
          semiLoop: for (k = 0; k < P.s2 && !stop(); k++) for (const t of semi) {
            if (B - used - (incRuns.has(k) ? 1 : 2) < reserve) break semiLoop;
            await incAt(k);
            t.runs.push(await play(t.team, k, from));
          }
          // 复赛结果只在「比先验第一名多出一个合并标准误以上」时才改先验的排名：几次重放的差距多半是运气
          const dsOf = (t) => t.runs.map((r) => metric(r) - metric(incRuns.get(r.k)));
          const seOf = (d) => {
            if (d.length <= 1) return Infinity;
            const m = d.reduce((u, v) => u + v, 0) / d.length;
            return Math.sqrt(d.reduce((q, x) => q + (x - m) * (x - m), 0) / (d.length - 1) / d.length);
          };
          const lead = semi[0];
          const beats = semi.filter((t) => t !== lead && diff(t) - diff(lead) > Math.sqrt(Math.pow(seOf(dsOf(t)), 2) + Math.pow(seOf(dsOf(lead)), 2)));
          beats.sort((x, y) => diff(y) - diff(x));
          if (beats.length) semi.splice(semi.indexOf(beats[0]), 1), semi.unshift(beats[0]);
          const field = semi;
          out.screened = field.map((t) => ({ team: t.team, n: t.runs.length, diff: diff(t), mean: t.runs.reduce((s, r) => s + r.floors, 0) / Math.max(1, t.runs.length), rank: t.rank }));
          // 决赛：挑选没用过的种子 k..（若复赛在种子 k 中途停下，挑战者可能已跑过 k，需避开以防样本内偏差）
          const ch = semi[0], fin = { inc: [], ch: [], d: [] };
          const chSeen = new Set(ch.runs.map((r) => r.k));
          while (chSeen.has(k)) k++;
          while (!stop() && B - used - P.nS >= (incRuns.has(k) ? 1 : 2)) {
            const x = await incAt(k), y = await play(ch.team, k, from);
            fin.inc.push(x); fin.ch.push(y); fin.d.push(metric(y) - metric(x));
            k++;
          }
          const d = fin.d, n = d.length, mean = n ? d.reduce((s, x) => s + x, 0) / n : 0;
          const sd = n > 1 ? Math.sqrt(d.reduce((s, x) => s + (x - mean) * (x - mean), 0) / (n - 1)) : 0;
          const z = a.z != null ? +a.z : 1;
          const se = n > 1 ? sd / Math.sqrt(n) : Infinity, lo = n > 1 ? mean - z * se : -Infinity, lo95 = n > 1 ? mean - tCrit(n - 1) * se : -Infinity;
          const better = n > 1 && lo > 0;
          out.finals = { challenger: ch.team, n, mean, se: isFinite(se) ? se : null, lo: isFinite(lo) ? lo : null, z, at95: n > 1 && lo95 > 0, incAll: stats(fin.inc), chAll: stats(fin.ch), chRuns: fin.ch };
          out.keep = !better;
          const zt = z === 1 ? '减一个标准误' : '减 ' + z + ' 个标准误';
          const unit = goal === 'valueH' ? ' ₽/时' : ' 层';
          const fmt = (v) => (goal === 'valueH' ? Math.round(v) : v.toFixed(1));
          out.why = better ? '决赛 ' + n + ' 对平均多 ' + fmt(mean) + unit + '（' + zt + '还多 ' + fmt(lo) + unit + '）' : n < 2 ? '决赛次数不够，留现队伍' : '决赛 ' + n + ' 对差 ' + (mean >= 0 ? '+' : '') + fmt(mean) + unit + '（±' + fmt(se) + '），不显著，留现队伍';
        } else {
          // 没有别的合规组合：决赛的那份给现队伍接着往下跑
          while (!stop() && B - used - P.nS > 0) { while (incRuns.has(k)) k++; await incAt(k); }
          out.why = '没有别的合规组合';
        }
        // 起点：最终队伍在别的起点跑；每个起点用同一批种子对齐，每个至少 3 次才有意义（同时考虑高于与低于当前出发层的可达起点）
        const team = out.keep ? inc : out.finals.challenger;
        const reach = (stats(out.keep ? Array.from(incRuns.values()) : (out.finals ? out.finals.chRuns : [])) || { mean: from }).mean;
        const maxTry = Math.max(1, Math.floor(P.nS / 3));
        const higher = starts.slice(1).filter((x) => x > from && x <= reach).sort((x, y) => y - x);
        const lower = starts.slice(1).filter((x) => x < from).sort((x, y) => x - y);
        const pickS = [];
        for (let i = 0; pickS.length < maxTry && (i < higher.length || i < lower.length); i++) {
          if (i < higher.length) pickS.push(higher[i]);
          if (pickS.length < maxTry && i < lower.length) pickS.push(lower[i]);
        }
        const tryS = pickS.length ? pickS : starts.slice(1, 2);
        const nTry = Math.max(1, tryS.length);
        for (let i = 0; used < B && !stop(); i++) otherStarts.push(await play(team, 3000000 + Math.floor(i / nTry), tryS.length ? tryS[i % nTry] : from));
        return out;
      } finally {
        out.used = used;
        out.cancelled = stop();
        out.incRuns = Array.from(incRuns.values());
        out.team = out.keep ? inc : out.finals.challenger;
        // 每个起点：出发层用选中队伍在出发层的全部结果，别的起点用上面轮流跑的
        const here = out.keep ? out.incRuns : (out.finals ? out.finals.chRuns : []);
        if (out.finals) delete out.finals.chRuns;
        const rows = starts.map((s0) => Object.assign({ from: s0 }, stats((s0 === from ? here : []).concat(otherStarts.filter((r) => r.from === s0))))).filter((r) => r.n);
        rows.forEach((r) => {
          const min = r.ms / 60000, trips = Math.min(Math.max(1, a.left || 1), Math.max(1, a.slots || 1) * Math.ceil(Math.max(1, a.minutesLeft || 1440) / Math.max(1, min)));
          r.climbed = Math.max(0, r.mean - r.from + 1);
          r.perHour = r.climbed / (r.ms / 3600000);
          r.valueH = r.value / (r.ms / 3600000);
          r.trips = trips;
          r.total = trips * r.value;
        });
        out.starts = rows;
        // 推荐：今天剩下的探险合计带回最多的起点（优先能打过出发层的）；不到 3 次的起点只列出来，不拿来推荐
        const solid = rows.filter((r) => r.n >= 3);
        const passed = solid.filter((r) => r.mean > r.from);
        const candPick = passed.length ? passed : solid;
        out.pick = candPick.length ? candPick.slice().sort((x, y) => y.total - x.total)[0].from : from;
        // 选中的队伍里有正在别的探险队里的：要等它们回来（end = 那支探险队回来的时刻）
        out.waitFor = (out.team || []).filter((u) => awayMons.has(u)).map((u) => { const x = allAway.find((y) => y.m.uid === u); return x ? { uid: u, id: x.m.id, bay: x.bay, end: x.end } : null; }).filter(Boolean);
        awayMons = new Map();
      }
    }

    /* 仅针对已知队伍测算各可选起点的推荐层数（不做深度换队搜索，速度快） */
    async function underStarts(a, io) {
      need();
      io = io || {};
      const theme = a.theme, from = a.from || 1, salt = a.salt >>> 0, team = a.team || [];
      const per = Math.max(3, Math.min(6, Math.round(a.runsPerStart || 3)));
      const starts = [from].concat((a.starts || []).filter((x) => x !== from));
      const baseRuns = (a.baseRuns || []).filter((r) => (r.from || 1) === from);
      const stop = () => !!(io.cancelled && io.cancelled());
      const otherRuns = [];
      let used = 0;
      const reach = (stats(baseRuns) || { mean: from }).mean;
      const tryS = starts.slice(1).filter((x) => x <= Math.max(from, reach)).sort((x, y) => x - y);
      const totalRuns = tryS.length * per;
      try {
        for (let r = 0; r < per && !stop(); r++) {
          for (const s0 of tryS) {
            if (stop()) break;
            used++;
            const res = await simulate(team, theme, s0, seedOf(theme, 3000000 + r, salt));
            res.k = 3000000 + r;
            otherRuns.push(res);
            if (io.progress) io.progress({ used, total: totalRuns });
            if (io.pause && used % 2 === 0) await io.pause();
          }
        }
      } finally {
        awayMons = new Map();
      }
      const rows = starts.map((s0) => Object.assign({ from: s0 }, stats((s0 === from ? baseRuns : []).concat(otherRuns.filter((r) => r.from === s0))))).filter((r) => r.n);
      rows.forEach((r) => {
        const min = r.ms / 60000, trips = Math.min(Math.max(1, a.left || 1), Math.max(1, a.slots || 1) * Math.ceil(Math.max(1, a.minutesLeft || 1440) / Math.max(1, min)));
        r.climbed = Math.max(0, r.mean - r.from + 1);
        r.perHour = r.climbed / (r.ms / 3600000);
        r.valueH = r.value / (r.ms / 3600000);
        r.trips = trips;
        r.total = trips * r.value;
      });
      const solid = rows.filter((r) => r.n >= 3);
      const passed = solid.filter((r) => r.mean > r.from);
      const candPick = passed.length ? passed : solid;
      const pick = candPick.length ? candPick.slice().sort((x, y) => y.total - x.total)[0].from : from;
      return { starts: rows, pick, used, cancelled: stop() };
    }

/* ================= 每日整体规划 =================
     * 把今天剩下的 N 趟当成一个整体来分配，而不是一趟一趟地各自找最强队。
     *
     * 为什么要整体算：游戏里同一只宝可梦一天只能出发一次（Underground.why 的 "Déjà parti aujourd'hui"），
     * 而「逐趟最优」会为每一趟都挑同一批主力 —— 排到第二趟就没人了。
     * 更糟的是它的优先级是「这一趟的分数」，而不是「这一趟多拿到的东西」：
     * 明明某一趟的随机抽签能出传说晶洞（第 150 层以上每 2 次守卫判定都有一次机会），
     * 却因为另一趟眼前分高，把主力派了过去。
     *
     * 这里的做法：
     *   1. 探底（probe）：每一趟用整池最强三人组 × 每个主题各跑一次 100% 精确推演，
     *      得到「这一趟的天花板」——它决定了这一趟值不值得派主力；
     *   2. 按天花板排序分配：天花板高的趟次先挑人，主力自然落到能出传说晶洞的趟上；
     *   3. 逐趟再比一次更深的出发层（起点越高掉落倍率越高，但要活得下来）；
     *   4. 跨趟爬山：弱趟和强趟整队对调、单只对调、用没派上的替补换掉队尾，只有全天合计变高才接受。
     * 全程只调用 exactSimulate（游戏自己的 Underground.simulate + 真实序号 s.under.n），
     * 结果是「这一趟真出发后会发生什么」，不写存档、不改游戏。
     */
    /* 权重顺序：普通 / 少见 / 稀有 / 传说 / 神奇糖果 / 化石 */
    const PLAN_GOALS = {
      legend: [1, 6, 60, 600, 0, 0],   // 传说优先（1 传说 ≈ 10 稀有）
      rare:   [1, 10, 500, 100, 0, 0], // 稀有优先（1 稀有 ≈ 5 传说，传说仍算分，用来打平）
      candy:  [1, 6, 60, 600, 500, 0], // 神奇糖果优先（糖果权重拉高，晶洞仍计分打平）
    };
    function planWeights(w, goal) {
      const def = PLAN_GOALS[goal] || PLAN_GOALS.legend;
      return def.map((d, i) => (Array.isArray(w) && isFinite(+w[i]) && +w[i] >= 0 ? +w[i] : d));
    }
    /* 计分：晶洞按权重累加，其余收益看模式——
     *   'tie'（默认）：折算成 0–0.45 的小数，永远小于半个「普通晶洞」，只用来在同分时挑更好的；
     *   'value'：碎片金币也算真金白银，允许为了它们牺牲一个低阶晶洞；
     *   'off'：完全不看。 */
    function planScoreOf(r, W, mode) {
      const g = (r && r.loot && Array.isArray(r.loot.geodes)) ? r.loot.geodes : [0, 0, 0, 0, 0];
      let v = 0;
      for (let i = 0; i < 4; i++) v += (g[i] || 0) * W[i];
      // 第 5 档超级晶洞（蛋白石）：权重并入传说档并给固定溢价，避免被忽略
      v += (g[4] || 0) * (W[3] || 0) * 3;
      const candy = (r.loot && r.loot.candy) || 0;
      v += candy * (W[4] || 0);
      const shards = (r.loot && r.loot.shards) || 0, money = (r.loot && r.loot.money) || 0;
      const fossils = Array.isArray(r.fossils) ? r.fossils.length : 0;
      v += fossils * (W[5] || 0);
      const plates = Array.isArray(r.plates) ? r.plates.length : 0;
      const floors = Math.min(600, (r && r.floors) || 0);
      if (mode === 'value') {
        v += shards * 0.05 + money / 20000 + fossils * 1 + plates * 2 + floors * 0.002;
      } else if (mode !== 'off') {
        const tb = shards / 500 + money / 500000 + fossils * 0.4 + plates * 0.4 + floors / 800;
        v += 0.45 * (tb / (1 + tb));
      } else {
        v += floors * 0.0001;
      }
      return v;
    }

    async function underPlan(a, io) {
      need();
      a = a || {}; io = io || {};
      const goal = (a.goal === 'rare' || a.goal === 'candy') ? a.goal : 'legend';
      const W = planWeights(a.weights, goal);
      const lootMode = a.lootMode === 'value' ? 'value' : (a.lootMode === 'off' ? 'off' : (a.withLoot === false ? 'off' : 'tie'));
      const curN = (Number.isInteger(G.S.under && G.S.under.n) && G.S.under.n >= 0) ? G.S.under.n : 0;
      const left = Math.max(0, UG.left());
      const budget = Math.max(24, Math.min(900, Math.round(+a.budget || 240)));
      const openStarts = (UG.starts() || [1]).map((x) => Math.max(1, Math.floor(+x || 1))).filter((x, i, arr) => arr.indexOf(x) === i).sort((x, y) => x - y);
      const baseFrom = openStarts.indexOf(Math.max(1, Math.floor(+a.from || 1))) >= 0 ? Math.max(1, Math.floor(+a.from || 1)) : (openStarts[0] || 1);
      const themeAll = U.THEMES.map((x) => x.key);
      const skipTheme = new Set(a.skip || []);
      const themes = (Array.isArray(a.themes) && a.themes.length ? a.themes.filter((k) => themeAll.indexOf(k) >= 0) : themeAll).filter((k) => !skipTheme.has(k));
      if (!themes.length) return { ok: false, why: '所有主题都被排除了，没有可以规划的地道类型。', runs: 0, slots: [], used: 0, budget: 0 };
      /* 坑洞板：今天打开的洞各自带着固定主题，玩家只能从「现在显示的洞」里挑，
       * 而且一个洞派出去之后会立刻换一个新主题（Underground.send 里 next[bay] = D(...)）。
       * 所以有坑洞信息时，一趟必须绑一个洞，一个洞这一轮只用一次，主题不能自己挑。 */
      const board = (Array.isArray(a.bays) ? a.bays : [])
        .map((b) => ({ bay: Math.max(0, Math.floor(+((b && b.bay) || 0))), theme: String((b && b.theme) || ''), busy: !!(b && b.busy) }))
        .filter((b) => b.theme && themes.indexOf(b.theme) >= 0)
        .filter((b, i, l) => l.findIndex((x) => x.bay === b.bay) === i);
      const useBoard = board.length > 0;
      const skip = new Set(a.except || []);
      const stop = () => !!(io.cancelled && io.cancelled());
      const say = (stage, extra) => { if (io.progress) io.progress(Object.assign({ used, budget, stage }, extra || {})); };

      if (!left) return { ok: false, why: '今天已经没有可派的趟数了（配额用完）。', runs: 0, slots: [], used: 0, budget };

      const pool = G.allMons().filter((m) => !UG.why(m) && !skip.has(m.uid));
      const want = Math.max(1, Math.min(12, Math.round(+a.runs || left)));
      const runs = Math.min(want, left, useBoard ? board.length : 12, Math.floor(pool.length / U.TEAM));
      if (runs < 1) return { ok: false, why: '能派的宝可梦不够一支队伍（或都被今日出场/糖果工厂占着）。', runs: 0, slots: [], used: 0, budget, pool: pool.length };

      let used = 0;
      const cache = new Map();
      const gCache = new Map(), wCache = new Map();
      const guardsOf = (t) => { if (!gCache.has(t)) gCache.set(t, UG.guardsOf(t)); return gCache.get(t); };
      const wildOf = (t) => { if (!wCache.has(t)) wCache.set(t, wildSample(t)); return wCache.get(t); };
      const valOf = (t, m) => monScoreFor(t, guardsOf(t), wildOf(t), m);

      async function sim(idx, theme, from, team, stage) {
        const k = idx + '|' + theme + '|' + from + '|' + team.slice().sort().join(',');
        const hit = cache.get(k);
        if (hit) return hit;
        used++;
        const r = await exactSimulate(team, theme, from, curN + idx);
        const out = Object.assign({}, r, { idx, theme, from, team: team.slice(), score: planScoreOf(r, W, lootMode) });
        cache.set(k, out);
        say(stage || '计算');
        if (io.pause && used % 3 === 0) await io.pause();
        return out;
      }
      const okTrio = (t) => {
        const keys = new Set();
        for (const x of t) { const k = G.beingOf(x.m); if (k) { if (keys.has(k)) return false; keys.add(k); } }
        for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) if (G.teamApart(t[i].m, t[j].m)) return false;
        return true;
      };
      /* 从一批可用宝可梦裡挑一支三人组：先按「综合战力 × 守卫克制」排序，再在前 10 只里穷举组合
       * 并乘上团队短板校验（防止全队被同一个守卫克死）。 */
      function trio(theme, avail, span) {
        const list = avail.map((m) => Object.assign({ m }, valOf(theme, m)));
        list.sort((x, y) => y.v - x.v);
        const top = list.slice(0, Math.max(U.TEAM, span || 10));
        if (top.length <= U.TEAM) return top.map((x) => x.m.uid);
        let best = null, bs = -1;
        for (let i = 0; i < top.length - 2; i++) for (let j = i + 1; j < top.length - 1; j++) for (let k = j + 1; k < top.length; k++) {
          const t = [top[i], top[j], top[k]];
          if (!okTrio(t)) continue;
          const sc = (t[0].v + t[1].v + t[2].v) * guardSafetyOf(t, 0.35);
          if (sc > bs) { bs = sc; best = t; }
        }
        return best ? best.map((x) => x.m.uid) : top.slice(0, U.TEAM).map((x) => x.m.uid);
      }
      const briefOf = (u) => { const m = G.getMon(u); return m ? brief(m) : null; };

      const slots = [];
      for (let i = 0; i < runs; i++) {
        slots.push({
          idx: i, runN: curN + i, from: baseFrom, team: [], res: null, score: -1, rank: [], potential: -1,
          theme: useBoard ? board[i].theme : '', bay: useBoard ? board[i].bay : null,
        });
      }

      /* ---- 1. 探底：每一趟用整池最强队把每个主题都精确跑一遍 ---- */
      const probeTeams = new Map();
      for (const t of themes) probeTeams.set(t, trio(t, pool, 10));
      // 全排列：runs 个坑洞（主题）可以按任意派发顺序占用全局趟次种子 curN+i。
      // 游戏里 n 随派发递增，同一主题在不同趟次的掉落/守卫不同，因此不能把「坑洞顺序」
      // 直接当成「趟次顺序」。这里用最强队先算出 idx×坑洞 的收益矩阵，再求最优一一分配。
      const permutationsOf = (n) => {
        const out = [];
        const walk = (rest, cur) => {
          if (!rest.length) { out.push(cur.slice()); return; }
          for (let i = 0; i < rest.length; i++) {
            const next = rest.slice(); const v = next.splice(i, 1)[0];
            walk(next, cur.concat(v));
          }
        };
        walk(Array.from({ length: n }, (_, i) => i), []);
        return out;
      };
      if (useBoard && runs > 1) {
        const matrix = Array.from({ length: runs }, () => Array(runs).fill(null));
        for (let j = 0; j < runs; j++) {
          for (let b = 0; b < runs; b++) {
            if (stop() || used >= budget) break;
            matrix[j][b] = await sim(j, slots[b].theme, baseFrom, probeTeams.get(slots[b].theme), '探底');
          }
        }
        let bestPerm = null, bestTot = -Infinity;
        for (const p of permutationsOf(runs)) {
          let tot = 0, ok = true;
          for (let j = 0; j < runs; j++) {
            const r = matrix[j][p[j]];
            if (!r) { ok = false; break; }
            tot += r.score;
          }
          if (ok && tot > bestTot) { bestTot = tot; bestPerm = p; }
        }
        if (bestPerm) {
          slots.forEach((s, b) => {
            const j = bestPerm.indexOf(b);
            s.idx = j; s.runN = curN + j;
            const r = matrix[j][b];
            s.potential = r ? r.score : -1;
            s.probe = r || null;
            s.rank = [s.theme];
          });
        } else {
          slots.forEach((s, i) => { s.idx = i; s.runN = curN + i; s.rank = [s.theme]; s.potential = -1; });
        }
      } else {
        for (const s of slots) {
          if (stop() || used >= budget) break;
          const list = [];
          for (const t of (useBoard ? [s.theme] : themes)) {
            if (used >= budget) break;
            list.push(await sim(s.idx, t, baseFrom, probeTeams.get(t), '探底'));
          }
          list.sort((x, y) => (y.score - x.score) || (x.from - y.from));
          s.rank = list.map((r) => r.theme);
          s.potential = list.length ? list[0].score : -1;
          if (list.length) { s.probe = list[0]; }
        }
      }

      /* ---- 2. 按天花板分配：高的先挑人 ---- */
      const avail = pool.slice();
      const order = slots.slice().sort((x, y) => (y.potential - x.potential) || (x.idx - y.idx));
      const takeOut = (team) => { for (let i = avail.length - 1; i >= 0; i--) if (team.indexOf(avail[i].uid) >= 0) avail.splice(i, 1); };
      for (const s of order) {
        if (stop() || used >= budget) break;
        const tries = [];
        for (const t of (useBoard ? [s.theme] : (s.rank.length ? s.rank : themes))) {
          if (used >= budget || tries.length >= 3) break;
          const team = trio(t, avail, 10);
          if (team.length < U.TEAM) continue;
          tries.push(await sim(s.idx, t, s.from, team, '分配'));
        }
        if (!tries.length) continue;
        tries.sort((x, y) => y.score - x.score);
        const best = tries[0];
        s.theme = best.theme; s.from = best.from; s.team = best.team.slice(); s.res = best; s.score = best.score;
        takeOut(s.team);
      }

      /* ---- 参考：老做法的「顺序贪心」——按第 1 趟到第 N 趟依次各挑自己最好的一队（不回头） ---- */
      let base = null;
      if (used + runs <= budget && !stop()) {
        const avail2 = pool.slice();
        const baseSlots = [];
        for (const s of slots.slice().sort((x, y) => x.idx - y.idx)) {
          if (used >= budget) break;
          const themes2 = s.rank.length ? s.rank.slice(0, 1).concat(themes.filter((t) => s.rank.indexOf(t) < 0)) : themes;
          const t = themes2[0] || themes[0];
          const team = trio(t, avail2, 10);
          if (team.length < U.TEAM) break;
          const r = await sim(s.idx, t, s.from, team, '对比');
          baseSlots.push(r);
          for (let i = avail2.length - 1; i >= 0; i--) if (team.indexOf(avail2[i].uid) >= 0) avail2.splice(i, 1);
        }
        base = { geodes: [0, 0, 0, 0, 0], score: 0 };
        for (const r of baseSlots) {
          const g = (r.loot && r.loot.geodes) || [0, 0, 0, 0, 0];
          for (let i = 0; i < 5; i++) base.geodes[i] += (g[i] || 0);
          base.score += r.score;
        }
        base.score = Math.round(base.score * 100) / 100;
      }

      /* ---- 3. 出发层：同一支队从不同层出发，跳过的楼层和掉落倍率都不一样（START_BONUS 越深越高），
       * 所以不猜「默认起点」，每趟把已解锁的起点全部精确跑一遍，取这一趟自己最好的那个。 ---- */
      async function pickStart(s) {
        if (!s.team.length) return;
        let best = s.res;
        for (const f of openStarts) {
          if (f === s.from || stop() || used >= budget) continue;
          const r = await sim(s.idx, s.theme, f, s.team, '出发层');
          if (r.score > best.score + 1e-9) best = r;
        }
        if (best !== s.res) { s.from = best.from; s.res = best; s.score = best.score; }
      }
      for (const s of slots) await pickStart(s);

      /* ---- 4. 跨趟爬山：整队对调 / 单只对调 / 替补换队尾 ---- */
      const live = () => slots.filter((s) => s.team.length);
      const scoreAll = () => live().reduce((n, s) => n + s.score, 0);
      for (let round = 0; round < 4 && !stop(); round++) {
        let improved = false;
        const all = live();
        const weak = all.slice().sort((x, y) => x.score - y.score).slice(0, 2);
        const strong = all.slice().sort((x, y) => y.score - x.score).slice(0, 3);
        for (const w of weak) {
          for (const g of strong) {
            if (w === g || used + 2 > budget || stop()) continue;
            // a) 整队对调
            const r1 = await sim(w.idx, w.theme, w.from, g.team, '对调');
            const r2 = await sim(g.idx, g.theme, g.from, w.team, '对调');
            if (r1.score + r2.score > w.score + g.score + 1e-9) {
              const t = w.team; w.team = g.team; g.team = t;
              Object.assign(w, { score: r1.score, res: r1 });
              Object.assign(g, { score: r2.score, res: r2 });
              improved = true;
              continue;
            }
            // b) 单只对调：弱队最差的一只 ↔ 强队最好的一只
            const weakMon = w.team.map((u) => { const m = G.getMon(u); return { u, v: m ? valOf(w.theme, m).v : 0 }; }).sort((x, y) => x.v - y.v)[0];
            const strongMon = g.team.map((u) => { const m = G.getMon(u); return { u, v: m ? valOf(g.theme, m).v : 0 }; }).sort((x, y) => y.v - x.v)[0];
            if (!weakMon || !strongMon || used + 2 > budget) continue;
            const nw = w.team.map((u) => (u === weakMon.u ? strongMon.u : u));
            const ng = g.team.map((u) => (u === strongMon.u ? weakMon.u : u));
            const s1 = await sim(w.idx, w.theme, w.from, nw, '换人');
            const s2 = await sim(g.idx, g.theme, g.from, ng, '换人');
            if (s1.score + s2.score > w.score + g.score + 1e-9) {
              w.team = nw; g.team = ng;
              Object.assign(w, { score: s1.score, res: s1 });
              Object.assign(g, { score: s2.score, res: s2 });
              improved = true;
            }
          }
        }
        // c) 没派上的替补换掉队尾
        if (avail.length) {
          for (const w of weak) {
            if (used + 1 > budget || stop()) break;
            const spare = trio(w.theme, avail, 6).filter((u) => w.team.indexOf(u) < 0);
            if (!spare.length) continue;
            const weakMon = w.team.map((u) => { const m = G.getMon(u); return { u, v: m ? valOf(w.theme, m).v : 0 }; }).sort((x, y) => x.v - y.v)[0];
            if (!weakMon) continue;
            const nt = w.team.map((u) => (u === weakMon.u ? spare[0] : u));
            const r = await sim(w.idx, w.theme, w.from, nt, '替补');
            if (r.score > w.score + 1e-9) {
              w.team = nt; w.score = r.score; w.res = r;
              takeOut([spare[0]]);
              improved = true;
            }
          }
        }
        if (!improved) break;
      }

      /* ---- 4.5 换主题：换了人之后，原来排第二的主题可能反超，对最弱的几趟再试一遍其余主题 ---- */
      for (const s of (useBoard ? [] : slots.filter((x) => x.team.length).sort((x, y) => x.score - y.score).slice(0, 4))) {
        for (const t of themes) {
          if (t === s.theme || used >= budget || stop()) continue;
          const r = await sim(s.idx, t, s.from, s.team, '换主题');
          if (r.score > s.score + 1e-9) { s.theme = t; s.from = r.from; s.res = r; s.score = r.score; }
        }
      }

      /* ---- 5. 换过人以后，这支队的「最优点」可能变了：对最弱的几趟再校一次起点（结果已缓存，不重复算） ---- */
      for (const s of slots.filter((x) => x.team.length).sort((x, y) => x.score - y.score).slice(0, 3)) await pickStart(s);

      const total = { geodes: [0, 0, 0, 0, 0], score: 0, shards: 0, money: 0, floors: 0, fossils: 0, plates: 0, candy: 0, ms: 0 };
      const outSlots = slots.filter((s) => s.team.length && s.res).sort((x, y) => x.idx - y.idx).map((s) => {
        const r = s.res, g = (r.loot && r.loot.geodes) || [0, 0, 0, 0, 0];
        for (let i = 0; i < 5; i++) total.geodes[i] += (g[i] || 0);
        total.score += s.score;
        total.shards += (r.loot && r.loot.shards) || 0;
        total.money += (r.loot && r.loot.money) || 0;
        total.floors += r.floors || 0;
        total.fossils += r.fossils ? r.fossils.length : 0;
        total.plates += r.plates ? r.plates.length : 0;
        total.candy += (r.loot && r.loot.candy) || 0;
        total.ms += r.ms || 0;
        return {
          idx: s.idx, runN: s.runN, theme: s.theme, bay: s.bay, from: s.from, team: s.team.map(briefOf).filter(Boolean),
          floors: r.floors, lost: r.lost || null, lostFoe: r.lostFoe || null, geodes: g.slice(),
          shards: Math.round(((r.loot && r.loot.shards) || 0) * 10) / 10,
          money: Math.round((r.loot && r.loot.money) || 0),
          fossils: r.fossils ? r.fossils.length : 0, plates: r.plates ? r.plates.length : 0,
          candy: Math.round(((r.loot && r.loot.candy) || 0) * 10) / 10,
          ms: r.ms || 0, score: Math.round(s.score * 100) / 100,
        };
      });

      say('完成', { done: true });
      return {
        ok: true, runs: outSlots.length, want, left, n0: curN, budget, used,
        pool: pool.length, spare: Math.max(0, avail.length),
        slots: outSlots, total, base, starts: openStarts, baseFrom, weights: W, lootMode, goal,
        themes: useBoard ? Array.from(new Set(outSlots.map((x) => x.theme))) : themes,
        board: useBoard ? board.slice() : null, boardLimited: useBoard && runs < want,
        note: runs < want
          ? (useBoard
            ? '空闲坑洞只有 ' + board.length + ' 个，先排这 ' + runs + ' 趟；洞派出去就会换一个新主题，所以剩下的趟等刷新后再点一次「按当前坑洞重算」。'
            : '能派的宝可梦只够 ' + runs + ' 趟（同一只一天只能出发一次）。')
          : '',
      };
    }

    /* 在存档的副本上跑一段游戏代码；真正载入的那份（以及正在玩的游戏）都不受影响。 */
    const onCopy = (fn, snap) => G.sandbox(JSON.parse(snap || JSON.stringify(G.S)), fn);

    /* 试孵：在副本里用游戏自己的 hatchEgg 把这颗蛋孵出来，看结果是不是「重复 → 换成经验」。 */
    function dryHatch(uid, snap) {
      need();
      return onCopy(() => {
        const egg = (G.pension().eggs || []).find((e) => String(e.uid) === String(uid));
        if (!egg) return { found: false, ok: false };
        egg.hatchAt = 0;
        const r = G.hatchEgg(egg.uid);
        if (!r || r.error) return { found: true, ok: false, error: r ? String(r.error) : '' };
        return { found: true, ok: true, duplicate: !!r.duplicate, shiny: r.mon ? !!r.mon.shiny : null, id: r.mon ? r.mon.id : r.id };
      }, snap);
    }

    /* 试产：在副本里让培育屋立刻生出下一颗蛋（分别按喂 / 不喂靛莓果），返回这颗蛋的真实结果。 */
    function dryLay(berry, snap) {
      return onCopy(() => {
        const pen = G.pension();
        if (!G.pensionHasDitto() || !G.pensionLayers().length) return null;
        const goal = G.pensionEggGoal();
        pen.eggs = [];
        pen.open = Object.assign({}, pen.open, { eggs: C.PENSION.INCUBATOR });
        if (berry) pen.bx = 1; else delete pen.bx;
        Object.assign(pen, { egg: goal, eggGoal: goal, tick: G.time() - 1000 });
        G.pensionTick();
        const egg = pen.eggs[0];
        if (!egg) return null;
        const rate = G.eggRate(egg);
        return { k: egg.k, id: egg.id, sp: egg.sp ? +egg.sp : 0, bx: egg.bx ? 1 : 0, rate, shiny: G.fixedRoll('egg', egg.k) < rate };
      }, snap);
    }

    /* 让内容脚本核对自己的移植是否仍与游戏一致。 */
    function selfcheck() {
      need();
      const S = G.S, snap = JSON.stringify(S);
      const out = { gemKinds: UG.gemKinds(), layers: G.pensionLayers().map((x) => x.mon.uid), dayKey: UG.dayKey() };
      out.eggs = (G.pension().eggs || []).map((e) => {
        try {
          const rate = G.eggRate(e);
          const shiny = 'shiny' in e ? !!e.shiny : (Number.isInteger(e.k) ? G.fixedRoll('egg', e.k) < rate : null);
          const hatch = dryHatch(e.uid, snap);
          return { uid: e.uid, rate, shiny, dup: hatch.ok ? hatch.duplicate : null };
        } catch (err) { return { uid: e.uid, error: String(err && err.message || err) }; }
      });
      try { out.nextEgg = S.trainer ? [dryLay(false, snap), dryLay(true, snap)] : null; } catch (err) { out.nextEgg = null; }
      out.shinyRates = Object.fromEntries(ns.STORY.REGIONS.filter((r) => r.key).map((r) => [r.key, G.shinyRate(r.key)]));
      out.rolls = S.trainer ? [G.fixedRoll('egg', 1, 0), G.fixedRoll('geode0', 0, 9)] : null;
      return out;
    }

    /* 游戏当前存档下的真实宝石池（每档晶洞能开出的宝石 key），供内容脚本预测直接采用 */
    function gemPools() {
      need();
      return UG.gemKinds();
    }

    return { loadSave, setClock, get clockOffset() { return clockOffset; }, advise, simulate, exactSimulate, exactPlan: underPlan, underExactSearch, underSearch, underStarts, seedOf, selfcheck, gemPools, dryHatch, onLoad: (fn) => loadHooks.push(fn), get loaded() { return loaded; } };
  }

  return { VERSION: 1, boot, extract, createEngine, hash, DEFAULT_SEEDS };
});
