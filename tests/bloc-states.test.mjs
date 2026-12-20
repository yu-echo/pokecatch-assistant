import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

function block(startMarker, endMarker) {
  const start = template.indexOf(startMarker);
  assert.ok(start > 0, `${startMarker} not found`);
  const end = template.indexOf(endMarker, start + 1);
  assert.ok(end > start, `${endMarker} not found after ${startMarker}`);
  return template.slice(start, end);
}

const DAY = "2026-12-07";
const SOURCE = block("  async function blocAutoTick() {", "  // ── 对战塔（每周）");

// 宝可方块按钮状态（242da9ca97）：
//   今天已打 → 一个 .mp-go[disabled]，data-bb-go 和 data-bb-team 都不在
//   还没配队 → 只有 data-bb-team（Choisir l'équipe）
//   配好队   → .bb-acts 里同时有 data-bb-team（Changer）和 data-bb-go（Attaquer）
// 用户说已经解锁了，所以这条线现在真的会开跑 —— 用一份假 DOM 把每种状态都走一遍。
// 已配好队时也要先点开 Changer 面板里的 #evt-opt（Optimiser），再关闭面板攻击。
function loadBloc(world = {}) {
  const clicks = [];
  const notes = {};
  const logs = [];
  const settings = { autoBloc: true, blocRunDay: "", blocSkipDay: "", blocLockedDay: "", ...(world.settings || {}) };
  const save = world.save || { adv: {} };

  const rootNode = {
    querySelector: (selector) => {
      if (selector === "[data-bb-go]") return world.go ?? null;
      if (selector === "[data-bb-team]") return world.teamButton ?? null;
      if (selector === ".mp-go") return world.doneButton ?? null;
      if (selector === ".pg-empty") return world.empty ? { textContent: world.empty } : null;
      return null;
    },
  };

  const source = `
    const BLOC = { root: "#bloc-root", tab: '[data-raid-page="bloc"]', team: "[data-bb-team]", go: "[data-bb-go]" };
    const EVT_PICK = "#evt-pick";
    const runtime = {};
    const ugParisDay = () => "${DAY}";
    const t = (key) => key;
    const regionChampionDone = () => false;
    ${block("  // 每天能跑几趟", "  // 糖果工厂：一天一趟")}
    const log = (message) => logs.push(message);
    const readSave = () => (${JSON.stringify(save)});
    const saveSettings = () => {};
    const sleep = async () => {};
    const autoNote = (key, text) => { notes[key] = text; };
    const autoSkip = (reason) => { notes.skip = reason; return false; };
    const pacedClick = async (element, label) => { clicks.push(label); return true; };
    // 测试里 waitFor 只求值一次：null 就当超时。真实页面靠轮询，这里要的是分支判断。
    const waitFor = async (probe) => {
      const value = probe();
      if (value == null) throw new Error("timeout");
      return value;
    };
    const gotoRaidPage = async () => (${world.entry === false ? "null" : "rootNode"});
    const evtPickOpen = () => (${world.pickOpen === false ? "null" : "{}"});
    const evtPickClose = () => (${world.close === false ? "null" : "closeButton"});
    const document = {
      querySelector: (selector) => {
        const table = {
          "#bloc-root": ${world.entry === false ? "null" : "rootNode"},
          "#bloc-root [data-bb-go]": ${world.afterGo ? "afterGo" : "null"},
          "#evt-pick #evt-opt": ${world.optimize ? "optimize" : "null"},
        };
        return table[selector] ?? null;
      },
    };
    ${SOURCE}
    return blocAutoTick;
  `;

  const factory = new Function("rootNode", "afterGo", "optimize", "closeButton", "clicks", "notes", "logs", "settings", source);
  const tick = factory(rootNode, world.afterGo ?? null, world.optimize ?? null, { close: true }, clicks, notes, logs, settings);
  return { tick, clicks, notes, logs, settings };
}

test("a finished day is read from the disabled button, not from a missing attack button", async () => {
  const api = loadBloc({ doneButton: { disabled: true } });
  assert.equal(await api.tick(), false);
  assert.equal(api.settings.blocRunDay, DAY, "the disabled .mp-go means today is done");
  assert.equal(api.clicks.length, 0, "and nothing gets clicked");
  assert.equal(api.notes.skip, "autoSkipBloc");
});

test("a team button means the team was never set — that is not 'already done'", async () => {
  const api = loadBloc({ teamButton: { disabled: false }, afterGo: { disabled: false } });
  await api.tick();
  assert.deepEqual(api.clicks, ["打开方块队伍", "关闭队伍面板", "攻击"], "the team had to be built first");
  assert.equal(api.settings.blocRunDay, DAY, "and the day is only marked once the attack went out");
});

test("an attack button that is already there is clicked straight away", async () => {
  const api = loadBloc({ go: { disabled: false } });
  assert.equal(await api.tick(), true);
  assert.deepEqual(api.clicks, ["攻击"]);
  assert.equal(api.settings.blocRunDay, DAY);
  assert.equal(api.notes.bloc, "已有队伍，直接攻击");
});

test("a team that is already set still goes through the game optimiser before attacking", async () => {
  // 已配队（data-bb-go 在位）且游戏还渲染了 Changer + Optimiser → 必须先优化。
  const api = loadBloc({ go: { disabled: false }, teamButton: { disabled: false, id: "change" }, optimize: { id: "evt-opt" }, afterGo: { disabled: false } });
  assert.equal(await api.tick(), true);
  assert.deepEqual(api.clicks, ["打开方块队伍", "游戏优化配队", "关闭队伍面板", "攻击"]);
  assert.equal(api.notes.bloc, "用游戏优化配队并攻击");
  assert.equal(api.settings.blocRunDay, DAY);
  assert.ok(api.logs.some((line) => line.includes("已用游戏优化配队")), "log records the optimiser was used");
});

test("a disabled attack button means the attack is already running", async () => {
  const api = loadBloc({ go: { disabled: true } });
  assert.equal(await api.tick(), true);
  assert.equal(api.clicks.length, 0, "do not click a button the game disabled");
  assert.equal(api.settings.blocRunDay, DAY, "the day is recorded so it is not retried in a loop");
  assert.equal(api.notes.bloc, "今日攻击进行中");
});

test("the game's own optimise button is used when a boss is rendered", async () => {
  const api = loadBloc({ teamButton: { disabled: false }, optimize: { id: "evt-opt" }, afterGo: { disabled: false } });
  assert.equal(await api.tick(), true);
  assert.deepEqual(api.clicks, ["打开方块队伍", "游戏优化配队", "关闭队伍面板", "攻击"]);
  assert.equal(api.notes.bloc, "用游戏优化配队并攻击");
  assert.equal(api.settings.blocRunDay, DAY);
});

test("without a boss the team is closed and the attack still goes out", async () => {
  const api = loadBloc({ teamButton: { disabled: false }, afterGo: { disabled: false } });
  await api.tick();
  assert.deepEqual(api.clicks, ["打开方块队伍", "关闭队伍面板", "攻击"]);
  assert.equal(api.notes.bloc, "配队并攻击");
});

test("an unlocked-but-unreachable page is recorded, not retried every tick", async () => {
  const api = loadBloc({ entry: false });
  assert.equal(await api.tick(), false);
  assert.equal(api.settings.blocLockedDay, DAY, "no entrance = not unlocked today");
  assert.equal(api.clicks.length, 0);
  assert.equal(api.settings.blocRunDay, "", "and it must not pretend the attack was done");
});

test("a page that renders no button at all fails loudly instead of silently", async () => {
  const api = loadBloc({});
  await assert.rejects(() => api.tick(), /宝可方块页没渲染出按钮/);
  assert.equal(api.settings.blocRunDay, "", "a half-rendered page must not be recorded as done");
});

test("零点刚换日、今日节目还在云端加载（.pg-empty）：不抛错、不记完成，等会儿再来", async () => {
  // 真机 2026-12-20 07:02（巴黎 00:02）：「宝可方块页没渲染出按钮」——游戏整页只有
  // `.pg-empty`「Le programme du jour arrive dans quelques minutes.」，旧代码干等 8 秒抛错，
  // 三次失败后 blocSkipDay 把今天整天跳过。
  for (const text of [
    "Le programme du jour arrive dans quelques minutes.",
    "Chargement…",
    "Le boss du jour n'a pas pu être chargé. Réessaie dans quelques minutes.",
  ]) {
    const api = loadBloc({ empty: text });
    assert.equal(await api.tick(), false, "不抛错（exclusive 记成 worked，下一次 2 分钟后再看）");
    assert.equal(api.settings.blocRunDay, "", "加载中不能当成今天打完了");
    assert.equal(api.settings.blocSkipDay, "", "不能记成今天跳过");
    assert.equal(api.clicks.length, 0);
    assert.ok(api.logs.some((line) => line.includes("今日节目还没出来") && line.includes(text)),
      "日志带出游戏原文，下次一眼能看出是排期没到还是别的");
    assert.ok(api.notes.bloc.includes("还没加载出来"));
  }
});

test("a running battle short-circuits before the page is touched", async () => {
  const api = loadBloc({ go: { disabled: false }, save: { adv: { battle: true } } });
  assert.equal(await api.tick(), false);
  assert.equal(api.clicks.length, 0, "never poke the raid page mid-battle");
  assert.equal(api.settings.blocRunDay, "", "and nothing is recorded");
  assert.equal(api.settings.blocLockedDay, "", "a battle must not be mistaken for a locked page");
});

test("a day that is already handled is not touched again", async () => {
  const done = loadBloc({ go: { disabled: false }, settings: { blocRunDay: DAY } });
  assert.equal(await done.tick(), false);
  assert.equal(done.clicks.length, 0, "already attacked today");

  const skipped = loadBloc({ go: { disabled: false }, settings: { blocSkipDay: DAY } });
  assert.equal(await skipped.tick(), false);
  assert.equal(skipped.clicks.length, 0, "given up for today");

  // 「未解锁」的闸门不在本函数里，在调度那边 —— 少一道就会天天往团体战页跑一趟。
  const manage = template.slice(template.indexOf("  async function manageDailyAuto(save) {"), template.indexOf("  function renderDailyList()"));
  assert.ok(manage.includes("settings.blocLockedDay !== ugParisDay()"), "a locked day must not even be scheduled");
});
