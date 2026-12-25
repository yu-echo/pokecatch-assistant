// 游戏自己的心跳停了（存档 lastTick 冻住）→ 整局卡死，只有刷新能救。
// 真机 2026-12-25 22:03:29：刚开异色团体战，存档里 lastTick 停在 22:03:29，
// 22:12 再导出还是它 —— 团体战 0/150 不动、在线存档也不再推。
// 这里钉住：判据（冒险页前台 + 页面可见 + 三分钟没变）、哪些情况不算、以及它在 tick 里的位置。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

const start = template.indexOf("  const GAME_HB_STALL_MS");
const end = template.indexOf("  function gameUpdateModal() {", start + 1);
assert.ok(start > 0 && end > start, "game heartbeat block not found");
const SOURCE = template.slice(start, end);

function load({ settings = {}, runtime = {}, page = {} } = {}) {
  const reloads = [];
  const state = {
    hidden: Boolean(page.hidden),
    screen: page.screen === undefined ? true : Boolean(page.screen),
    modal: Boolean(page.modal),
  };
  const source = `
    const document = {
      get hidden() { return state.hidden; },
      querySelector(sel) {
        if (sel === "#screen-adventure.active") return state.screen ? {} : null;
        if (sel === "#modal-root.open") return state.modal ? {} : null;
        return null;
      },
    };
    const watchdogReload = (reason) => { reloads.push(reason); return true; };
    ${SOURCE}
    return { gameHeartbeatStalled, GAME_HB_STALL_MS };
  `;
  const factory = new Function("settings", "runtime", "state", "reloads", source);
  const merged = { watchdog: true, ...settings };
  const api = factory(merged, runtime, state, reloads);
  return { ...api, settings: merged, runtime, reloads, state };
}

test("a fresh lastTick seeds the clock and is never a stall on the first look", () => {
  const api = load();
  assert.equal(api.gameHeartbeatStalled({ lastTick: 1000 }), false);
  assert.equal(api.reloads.length, 0);
  assert.ok(Number(api.runtime.gameHbAt) > 0, "the clock is seeded");
});

test("lastTick frozen for three minutes on the adventure screen reloads the page", () => {
  const api = load();
  const save = { lastTick: 1000 };
  assert.equal(api.gameHeartbeatStalled(save), false);
  api.runtime.gameHbAt = Date.now() - 60_000;
  assert.equal(api.gameHeartbeatStalled(save), false, "a minute is still normal");
  api.runtime.gameHbAt = Date.now() - api.GAME_HB_STALL_MS - 1;
  assert.equal(api.gameHeartbeatStalled(save), true);
  assert.equal(api.reloads.length, 1);
  assert.match(api.reloads[0], /游戏心跳停更/);
  assert.match(api.reloads[0], /lastTick 停在/);
});

test("a moving lastTick resets the stall clock", () => {
  const api = load();
  assert.equal(api.gameHeartbeatStalled({ lastTick: 1000 }), false);
  api.runtime.gameHbAt = Date.now() - api.GAME_HB_STALL_MS - 1;
  assert.equal(api.gameHeartbeatStalled({ lastTick: 1005 }), false, "it moved, so the game is alive");
  assert.ok(Date.now() - api.runtime.gameHbAt < 1000, "the clock restarted");
  assert.equal(api.reloads.length, 0);
});

test("hidden tabs, other screens, modals, pause and yield never count", () => {
  const cases = [
    { page: { hidden: true } },
    { page: { screen: false } },
    { page: { modal: true } },
    { runtime: { paused: true } },
    { runtime: { tabYield: "other-tab" } },
  ];
  for (const options of cases) {
    const api = load(options);
    const save = { lastTick: 1000 };
    assert.equal(api.gameHeartbeatStalled(save), false);
    api.runtime.gameHbAt = Date.now() - api.GAME_HB_STALL_MS - 1;
    assert.equal(api.gameHeartbeatStalled(save), false, JSON.stringify(options));
    assert.equal(api.reloads.length, 0);
  }
});

test("turning the watchdog switch off turns the heartbeat reload off too", () => {
  const api = load({ settings: { watchdog: false } });
  const save = { lastTick: 1000 };
  assert.equal(api.gameHeartbeatStalled(save), false);
  api.runtime.gameHbAt = Date.now() - api.GAME_HB_STALL_MS - 1;
  assert.equal(api.gameHeartbeatStalled(save), false);
  assert.equal(api.reloads.length, 0);
});

test("the heartbeat check sits in the tick after the UI settle gate and before the build switch", () => {
  const tick = template.slice(template.indexOf("  async function tick() {"));
  const settleAt = tick.indexOf("if (!gameUiSettled())");
  const heartbeatAt = tick.indexOf("if (gameHeartbeatStalled(save)) return;");
  const buildAt = tick.indexOf("const changed = buildChanged();");
  assert.ok(settleAt > 0, "the UI settle gate must still be there");
  assert.ok(heartbeatAt > settleAt, "only judge after the UI has settled");
  assert.ok(heartbeatAt < buildAt, "and before the build switch");
});
