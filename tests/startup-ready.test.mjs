import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

// 2026-12-16 真机两条：
//   · 16:00:33 精灵觉醒配队卡死：等「电脑中的喷火龙 (Méga Y)」超时
//     —— 电脑搜索只按家族成员真名匹配，我们拿 `物种 (Méga Y)` 当搜索词永远筛空
//   · 18:49:17 刚加载就冲培育屋 / 地下通道 → 「找不到培育屋入口 / 地下通道入口」
//     —— 导航 + 活动主屏挂上后静置 8 秒才允许自动动作；没就绪不算失败、不喊人
//   · 08:12:11 刚进游戏 idle 就吃蔓莓果 —— buff 按真实时间走 60 分钟，白烧
const source = fs.readFileSync(new URL("../dist/pokecatch-assistant.user.js", import.meta.url), "utf8");

function block(name) {
  let at = source.indexOf("function " + name + "(");
  assert.ok(at > 0, "找不到 " + name);
  if (source.slice(at - 6, at) === "async ") at -= 6;
  let pi = source.indexOf("(", at);
  let paren = 0;
  for (; pi < source.length; pi += 1) {
    if (source[pi] === "(") paren += 1;
    else if (source[pi] === ")") { paren -= 1; if (!paren) break; }
  }
  let depth = 0;
  let i = source.indexOf("{", pi);
  for (; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") { depth -= 1; if (!depth) break; }
  }
  return source.slice(at, i + 1);
}

const dataAt = source.indexOf("const DATA = ") + "const DATA = ".length;
const DATA = JSON.parse(source.slice(dataAt, source.indexOf(";\n  const SAVE_KEY", dataAt)));

// ── pcSearchTerm ─────────────────────────────────────────────────────────────
const searchSandbox = { DATA, result: null };
vm.createContext(searchSandbox);
vm.runInContext(`${block("species")}\n${block("pcSearchTerm")}\nresult = { pcSearchTerm };`, searchSandbox);
const pcSearchTerm = searchSandbox.result.pcSearchTerm;

test("pcSearchTerm strips the form suffix so the PC search actually matches the family", () => {
  // 游戏里 70062 的 DEX 名是「超级喷火龙Y」；`#pc-search` 按家族成员的真名做子串匹配，
  // 搜「喷火龙 (Méga Y)」直接是空网格 → 基础种名「喷火龙」才对得上。
  assert.equal(pcSearchTerm(70062), "喷火龙");
  assert.equal(pcSearchTerm(70061), "喷火龙");
  assert.equal(pcSearchTerm(49317), "阿尔宙斯"); // 阿尔宙斯 (妖精)
  assert.equal(pcSearchTerm(20107), "未知图腾"); // 未知图腾 H
  assert.equal(pcSearchTerm(201), "未知图腾"); // 基础条自己带形态后缀（未知图腾 A）
  assert.equal(pcSearchTerm(67001), "花叶蒂");
  // 无形态的普通种保持原名
  assert.equal(pcSearchTerm(6), "喷火龙");
  assert.equal(pcSearchTerm(25), "皮卡丘");
  assert.equal(pcSearchTerm(3), "妙蛙花");
  assert.equal(pcSearchTerm(382), "盖欧卡");
  // 不认识的 id 不能抛
  assert.equal(pcSearchTerm(99999999), "");
});

test("every #pc-search fill goes through pcSearchTerm, never the raw species name", () => {
  const fills = source.split("pc-search").length - 1;
  assert.ok(fills >= 4);
  assert.equal(/search\.value\s*=\s*species\(/.test(source), false, "no raw species name in the PC search box");
  assert.equal((source.match(/pcSearchTerm\(mon\.id\)/g) || []).length >= 3, true);
  assert.ok(source.includes('await query(pcSearchTerm(mon.id))'));
});

// ── gameUiMounted / gameUiSettled ────────────────────────────────────────────
function uiHarness({ go = false, tabs = true, active = true, launching = false, veil = false } = {}) {
  const runtime = {};
  const state = { go, tabs, active, launching, veil };
  const document = {
    body: { classList: { contains: (name) => name === "launching" && state.launching } },
    querySelector(selector) {
      if (selector === ".ti-go") return state.go ? { fake: true } : null;
      if (selector === ".cu-veil") return state.veil ? { fake: true } : null;
      if (selector === "#tabs [data-screen]") return state.tabs ? { fake: true } : null;
      if (selector === '[id^="screen-"].active') return state.active ? { fake: true } : null;
      return null;
    },
  };
  const sandbox = {
    runtime, document,
    LAUNCH: { go: ".ti-go" },
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `const GAME_UI_SETTLE_MS = 8000;\n${block("gameUiMounted")}\n${block("gameUiSettled")}\nresult = { gameUiMounted, gameUiSettled };`,
    sandbox,
  );
  return { api: sandbox.result, runtime, state };
}

test("gameUiMounted needs the title gone, the nav mounted and an active screen", () => {
  assert.equal(uiHarness({}).api.gameUiMounted(), true);
  assert.equal(uiHarness({ go: true }).api.gameUiMounted(), false, "title screen still up");
  assert.equal(uiHarness({ tabs: false }).api.gameUiMounted(), false, "nav not mounted");
  assert.equal(uiHarness({ active: false }).api.gameUiMounted(), false, "no active screen");
  assert.equal(uiHarness({ active: false }).api.gameUiMounted({}), false);
  // 2026-12-22 19:03：点完继续，游戏还在离线追赶（body.launching + .cu-veil）时静态壳
  // 的 tabs / screen-adventure.active 已经在了 —— 不能算就绪
  assert.equal(uiHarness({ launching: true }).api.gameUiMounted(), false, "catch-up launch still running");
  assert.equal(uiHarness({ veil: true }).api.gameUiMounted(), false, "absence catch-up overlay is up");
});

test("a post-continue catch-up keeps the gate shut and restarts the 8 s settle once it ends", () => {
  const { api, runtime, state } = uiHarness();
  assert.equal(api.gameUiSettled(1000), false);
  assert.equal(runtime.uiReadyAt, 1000);
  state.launching = true; // 点完继续：游戏进入离线追赶
  assert.equal(api.gameUiMounted(), false);
  assert.equal(api.gameUiSettled(9000), false);
  assert.equal(runtime.uiReadyAt, 0, "clock is cleared while the game is catching up");
  state.launching = false;
  state.veil = true;
  assert.equal(api.gameUiSettled(9500), false);
  assert.equal(runtime.uiReadyAt, 0);
  state.veil = false;
  assert.equal(api.gameUiSettled(12000), false);
  assert.equal(runtime.uiReadyAt, 12000, "settle starts over once the catch-up overlay is gone");
  assert.equal(api.gameUiSettled(19999), false);
  assert.equal(api.gameUiSettled(20000), true);
  // 离线追赶遮罩也算遮罩：地下 / 培育屋别隔着它乱点
  assert.ok(block("gameOverlayOpen").includes(".cu-veil"));
});

test("gameUiSettled waits a full 8 s after the UI mounts and resets if it disappears", () => {
  const { api, runtime } = uiHarness();
  assert.equal(api.gameUiSettled(1000), false);
  assert.equal(runtime.uiReadyAt, 1000, "first mounted tick stamps the clock");
  assert.equal(api.gameUiSettled(8999), false);
  assert.equal(api.gameUiSettled(9000), true, "exactly 8 s later is ready");
  assert.equal(api.gameUiSettled(9500), true);
  // 中途界面又掉了（游戏重画 / 冒 Title）：计时清零，重新挂上要再等 8 秒
  runtime.uiReadyAt = 0;
  assert.equal(api.gameUiSettled(20000), false);
  assert.equal(runtime.uiReadyAt, 20000);
});

test("tick() holds every auto action until the UI has settled, quietly", () => {
  assert.match(source, /if \(!gameUiSettled\(\)\) \{\s*runtime\.autoSkip = t\("autoWaitUi"\);\s*renderStatus\(\);\s*return;\s*\}/);
  assert.ok(source.includes('autoWaitUi: "等待游戏界面加载完（导航和主屏挂好后再静置 8 秒）"'));
  assert.ok(source.includes('autoWaitUi: "Waiting for the game UI to finish loading (then an 8 s settle)"'));
  const tickAt = source.indexOf("async function tick(");
  assert.ok(tickAt > 0);
  const settleAt = source.indexOf("if (!gameUiSettled())", tickAt);
  assert.ok(settleAt > tickAt, "the gate must sit inside tick()");
  // 闸门在每日 / 培育屋等自动动作之前（tick 里的第一段逻辑之一），不能排在它们后面
  assert.ok(settleAt < source.indexOf("if (!runtime.paused && !runtime.error && berryMomentReady(save))", tickAt));
});

// ── exclusive / autoRun：界面未就绪 ≠ 失败 ────────────────────────────────
function autoHarness() {
  const calls = { diagnostic: [], autoSetReady: [], log: [], notify: [], autoNote: [], save: 0 };
  const runtime = { busy: false, autoFails: {} };
  const settings = {};
  const sandbox = {
    runtime, settings,
    renderStatus() {},
    diagnostic(label, error) { calls.diagnostic.push([label, error]); },
    autoSetReady(key, ms) { calls.autoSetReady.push([key, ms]); },
    log(message, level) { calls.log.push([message, level]); },
    notifyUser(title, body) { calls.notify.push([title, body]); },
    autoNote(key, text) { calls.autoNote.push([key, text]); },
    saveSettings() { calls.save += 1; },
    ugParisDay() { return "2026-12-16"; },
    AUTO_GIVE_UP_AT: 3,
    result: null,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${block("exclusive")}\n${block("autoRun")}\nresult = { exclusive, autoRun };`, sandbox);
  return { api: sandbox.result, runtime, calls, settings };
}
const uiNotReady = () => Object.assign(new Error("找不到培育屋入口"), { uiNotReady: true });

test("exclusive: an uiNotReady error is not a failure — no diagnostic, no pause, just a quiet seq bump", async () => {
  const { api, runtime, calls } = autoHarness();
  const worked = await api.exclusive("培育屋自动", () => { throw uiNotReady(); });
  assert.equal(worked, false);
  assert.equal(runtime.uiNotReadySeq, 1);
  assert.equal(calls.diagnostic.length, 0);
  assert.equal(runtime.busy, false, "busy flag must be released");
  // 真错误照旧走 diagnostic
  const boom = new Error("boom");
  await api.exclusive("培育屋自动", () => { throw boom; });
  assert.equal(calls.diagnostic.length, 1);
  assert.equal(calls.diagnostic[0][0], "培育屋自动");
  assert.equal(runtime.uiNotReadySeq, 1);
});

test("autoRun: a uiNotReady throw does not count towards the give-up streak", async () => {
  const { api, runtime } = autoHarness();
  for (let i = 0; i < 5; i += 1) {
    const ok = await api.autoRun("garden", "培育屋自动", () => { throw uiNotReady(); }, { giveUpDay: "autoGiveUpGarden" });
    assert.equal(ok, false);
  }
  assert.equal(runtime.autoFails.garden, undefined, "not recognised UI must not be booked as failure");
  // 普通错误照常计数
  await api.autoRun("garden", "培育屋自动", () => { throw new Error("real"); }, { giveUpDay: "autoGiveUpGarden" });
  assert.equal(runtime.autoFails.garden, 1);
});

// ── berryMomentReady ─────────────────────────────────────────────────────────
function berrySandbox(mode) {
  const runtime = mode === undefined ? {} : { mode };
  const sandbox = { runtime, result: null };
  vm.createContext(sandbox);
  vm.runInContext(`${block("berryMomentReady")}\nresult = { berryMomentReady };`, sandbox);
  return sandbox.result.berryMomentReady;
}

test("berryMomentReady: in idle only eat when a real battle is on screen", () => {
  assert.equal(berrySandbox()({}), false);
  assert.equal(berrySandbox("idle")({}), false);
  assert.equal(berrySandbox("idle")(null), false);
  assert.equal(berrySandbox("idle")({ adv: { battle: 1 } }), true);
  assert.equal(berrySandbox("idle")({ adv: { pending: {} } }), true);
  assert.equal(berrySandbox("idle")({ adv: { league: true } }), true);
  assert.equal(berrySandbox("idle")({ adv: { tower: 3 } }), true);
  assert.equal(berrySandbox("idle")({ adv: { event: { raid: true } } }), true);
});

test("berryMomentReady: a running auto goal (push / collect / training ...) may eat any time", () => {
  for (const mode of ["push", "collect", "training", "mega", "pension", "underground"]) {
    assert.equal(berrySandbox(mode)({}), true, mode);
  }
});
