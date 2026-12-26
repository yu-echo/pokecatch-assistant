import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// 真机 2026-12-18 反馈：每日团体战「之前都是自动选盟友的，不选就卡了，选完又卡了一个弹窗，
// 今天选完就不能更改了，最后没有打」。
// 对着线上包 242da9ca97 的团体战源码逐行核过，卡点有三处，都在这份测试里钉住：
//   1. 游戏把「存档里的 key 在名单里找不到」（换了 boss / 机器人重建 / 好友没了）也画成空槽
//      （`rc-grp free`）。旧代码只看 `save.raids.pick[region][slot]` 就跳过 → 永远不补 →
//      点「开始」后游戏自己弹盟友选择框（`Ze`），旧代码认不出 `.raid-dlg` 直接抛
//      「配置已失效」，框还留在屏上，5 分钟后再来一遍，一整天轮空。
//   2. 点「开始」后游戏还可能弹确认框（已有异色 / 当天能重抽）、配队面板（队伍空了）——
//      都得就地处理掉，而不是当致命错误。
//   3. 游戏的弹窗是串行的（`a.UI.modal` 排在一条链上），前一个没关后一个永远不开。
//
// 下面用一只假 DOM 复刻这一屏：盟友槽按钮（`.free` / 点击弹框）、`#modal-root.open .raid-dlg`
// 里的 `[data-pick]` / `.dc-x`、确认框的主按钮、配队面板 `#evt-pick.open`、toast。

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(root, "src/template.user.js"), "utf8");

function extractFunction(name) {
  const signature = `function ${name}(`;
  const start = template.indexOf(signature);
  assert.notEqual(start, -1, `missing function ${name}`);
  const parenStart = template.indexOf("(", start);
  let depth = 0;
  let bodyStart = -1;
  for (let index = parenStart; index < template.length; index += 1) {
    if (template[index] === "(") depth += 1;
    if (template[index] === ")" && --depth === 0) { bodyStart = template.indexOf("{", index); break; }
  }
  const head = template.lastIndexOf("async", start);
  const prefix = head !== -1 && head >= start - 8 && /^\s*$/.test(template.slice(head + 5, start)) ? "async " : "";
  let braces = 0;
  for (let index = bodyStart; index < template.length; index += 1) {
    if (template[index] === "{") braces += 1;
    if (template[index] === "}") braces -= 1;
    if (braces === 0) return prefix + template.slice(start, index + 1);
  }
  throw new Error(`unterminated function ${name}`);
}

const FUNCTIONS = [
  "allySlotButton",
  "closeAllyPicker",
  "pickFromAllyDialog",
  "drainAllyDialogs",
  "selectFirstDailyRaidAllies",
  "raidSetupStatus",
  "raidStartOutcome",
  "readRaidToast",
  "lastRaidToast",
  "launchDailyRaid",
];

// 假 DOM + 假游戏。`game` 是这一屏的全部状态：
//   free[slot]      界面上的槽是不是空槽（`rc-grp free`）
//   save.raids.pick 存档里的 key（只有 `ally-*` 算游戏认得，旧 key 一律算过期）
//   dialog          当前开着的盟友选择框（`Ze`）；picks 为空数组 = 名单是空的
//   confirm         当前开着的确认框（`a.UI.confirm` 的 Lancer 主按钮）
//   teamOpen        是否弹了配队面板（`#evt-pick.open`）
//   toast           最近一条提示
//   autoAllies      新布局（9c5cbb99cb 起，RAID 配置 `LENT:4`）：卡片上不再画盟友槽，
//                   盟友由游戏自己补（好友借出的 `[data-raid-lend]` + 训练家），点开始不看槽位
function raidWorld(options = {}) {
  const game = {
    autoAllies: Boolean(options.autoAllies),
    free: options.free || [true, true],
    save: {
      adv: {},
      mons: [{ uid: "m1" }, { uid: "m2" }],
      eventTeams: { "raid:kanto": ["m1", "m2"] },
      raids: { pick: { kanto: [...(options.pick || [null, null])] } },
    },
    dialog: null,
    confirm: null,
    teamOpen: false,
    toast: options.toast || "",
    confirmEvery: Boolean(options.confirmEvery),
    teamPanelOnce: Boolean(options.teamPanelOnce),
    noResponse: Boolean(options.noResponse),
    silent: Boolean(options.silent),
    seq: [],
    goClicks: 0,
  };
  const teamReady = () => (game.save.eventTeams["raid:kanto"] || [])
    .filter((uid) => game.save.mons.some((mon) => mon.uid === uid)).length >= 2;
  const allyValid = (slot) => game.free[slot] === false
    && String(game.save.raids.pick.kanto[slot] || "").startsWith("ally-");
  const openAllyDialog = (slot) => {
    game.seq.push(`dialog:${slot}`);
    const taken = game.save.raids.pick.kanto.filter((_, at) => at !== slot);
    const options = ["ally-a", "ally-b", "ally-c"].filter((key) => !taken.includes(key));
    game.dialog = {
      slot,
      picks: options.length ? [{
        dataset: { pick: options[0] },
        onclick: () => {
          game.save.raids.pick.kanto[slot] = options[0];
          game.free[slot] = false;
          game.dialog = null;
          game.seq.push(`pick:${slot}:${options[0]}`);
        },
      }] : [],
      close: () => { game.dialog = null; game.seq.push(`close:${slot}`); },
    };
  };
  // 复刻 `ba(pa)`（点「开始」的那段）：先确认框（需要的话），再查队伍、查盟友槽。
  const resolveStart = () => {
    if (game.noResponse) {
      if (!game.silent) game.toast = game.toast || "Choisis 2 alliés";
      return;
    }
    if (game.teamPanelOnce) { game.teamPanelOnce = false; game.teamOpen = true; game.seq.push("team-panel"); return; }
    if (!teamReady()) { game.teamOpen = true; game.seq.push("team-panel"); return; }
    const hole = game.autoAllies ? null : [0, 1].find((slot) => !allyValid(slot));
    if (hole != null) { openAllyDialog(hole); return; }
    game.save.adv.event = { raid: true, reg: "kanto" };
    game.seq.push("entered");
  };
  const goButton = () => ({
    disabled: false,
    onclick: () => {
      game.seq.push("go");
      game.goClicks += 1;
      if (game.confirmEvery) {
        game.confirm = {
          onclick: () => { game.confirm = null; game.seq.push("confirm-ok"); resolveStart(); },
        };
        return;
      }
      resolveStart();
    },
  });
  const slotNode = (slot) => ({
    classList: { contains: (name) => name === "free" && game.free[slot] === true },
    onclick: () => openAllyDialog(slot),
  });
  const dialogNode = () => ({
    querySelector: (selector) => {
      if (!game.dialog) return null;
      if (selector === "[data-pick]") return game.dialog.picks[0] || null;
      if (selector === ".dc-x") return { onclick: game.dialog.close };
      return null;
    },
  });
  return {
    game,
    openAllyDialog,
    root: {
      querySelector: (selector) => {
        const match = /^\[data-raid-slot="kanto\|(\d)"\]$/.exec(selector);
        if (match) return game.autoAllies ? null : slotNode(Number(match[1]));
        throw new Error(`unexpected root.querySelector(${selector})`);
      },
      querySelectorAll: (selector) => {
        if (selector === '[data-raid-go="kanto"]') return [goButton()];
        throw new Error(`unexpected root.querySelectorAll(${selector})`);
      },
    },
    document: {
      querySelector: (selector) => {
        if (selector === "#modal-root.open .raid-dlg") return game.dialog ? dialogNode() : null;
        if (selector === "#modal-root.open .raid-dlg [data-pick]") return game.dialog ? game.dialog.picks[0] || null : null;
        if (selector === "#modal-root.open .modal-actions .btn.primary") return game.confirm ? { onclick: game.confirm.onclick } : null;
        if (selector === "#evt-pick.open") return game.teamOpen ? {} : null;
        throw new Error(`unexpected document.querySelector(${selector})`);
      },
      querySelectorAll: (selector) => {
        if (selector === "#toasts .toast") return game.toast ? [{ textContent: game.toast }] : [];
        throw new Error(`unexpected document.querySelectorAll(${selector})`);
      },
    },
  };
}

function loadRaidFlow(world, extra = {}) {
  const clicks = [];
  const diagnostics = [];
  const logs = [];
  let clock = 1_000_000;
  const deps = {
    document: world.document,
    runtime: {},
    language: () => "zh",
    t: (key) => key,
    diagnostic: (...args) => { diagnostics.push(args); },
    log: (message) => { logs.push(message); },
    readSave: () => world.game.save,
    sleep: async (ms = 200) => { clock += ms; },
    Date: { now: () => clock },
    pacedClick: async (element, label) => {
      if (!element) throw new Error(`找不到${label}`);
      clicks.push(label);
      if (typeof element.onclick === "function") element.onclick();
    },
    waitFor: async (getter, { label = "页面状态" } = {}) => {
      for (let index = 0; index < 40; index += 1) {
        const value = getter();
        if (value) return value;
        await Promise.resolve();
      }
      throw new Error(`等待${label}超时`);
    },
    optimizeDailyRaidTeam: async () => {
      world.game.seq.push("optimize");
      if (world.game.teamOpen) {
        world.game.teamOpen = false;
        world.game.save.eventTeams["raid:kanto"] = ["m1", "m2"];
      }
    },
    ...extra,
  };
  const names = Object.keys(deps);
  const body = `${FUNCTIONS.map(extractFunction).join("\n")}
    return { ${FUNCTIONS.join(", ")} };`;
  const api = new Function(...names, body)(...names.map((name) => deps[name]));
  return { ...api, clicks, diagnostics, logs, deps };
}

test("盟友槽以界面为准：存档里留着旧 key、界面是空槽（free），就得重新选", async () => {
  // 存档 pick 里两个 key 都在（旧代码据此直接跳过两个槽），界面上槽 0 是 `rc-grp free`。
  const world = raidWorld({ free: [true, false], pick: ["ghost-old-bot", "ally-b"] });
  const flow = loadRaidFlow(world);
  const picked = await flow.selectFirstDailyRaidAllies(world.root, "kanto");
  assert.equal(picked, true);
  assert.deepEqual(world.game.save.raids.pick.kanto, ["ally-a", "ally-b"], "空槽要按名单第一个补上");
  assert.equal(flow.clicks.some((label) => label.includes("盟友槽2")), false, "界面上已选好的槽不能点开（更换框名单可能为空）");
});

test("界面上已选好的两个槽一个都不点", async () => {
  const world = raidWorld({ free: [false, false], pick: ["ally-a", "ally-b"] });
  const flow = loadRaidFlow(world);
  assert.equal(await flow.selectFirstDailyRaidAllies(world.root, "kanto"), true);
  assert.deepEqual(flow.clicks, [], "两个槽都非 free → 不打开任何对话框");
});

test("游戏弹的盟友框：有得选就选，没得选就关掉，绝不让它盖着屏", async () => {
  const world = raidWorld({ free: [true, false] });
  const flow = loadRaidFlow(world);
  world.openAllyDialog(0);
  assert.equal(await flow.pickFromAllyDialog(), true);
  assert.equal(world.game.save.raids.pick.kanto[0], "ally-a");
  assert.equal(world.game.dialog, null);

  // 名单是空的框：关掉它（点 .dc-x），返回 false。
  world.openAllyDialog(1);
  world.game.dialog.picks = [];
  assert.equal(await flow.pickFromAllyDialog(), false);
  assert.equal(world.game.dialog, null, "空名单的框必须关掉");
  assert.ok(world.game.seq.includes("close:1"));
});

test("点开始后游戏自己弹盟友框：选掉它再重来，而不是抛「配置已失效」卡死", async () => {
  // 界面两个槽都画成已选（非 free），但存档里的 key 游戏不认（不在名单里）。
  // 旧流程会跳过选盟友直接点开始 → 游戏弹盟友框 → 旧代码抛错 → 弹窗留在屏上 → 整天没打。
  const world = raidWorld({ free: [false, false], pick: ["ghost-a", "ghost-b"] });
  const flow = loadRaidFlow(world);
  await flow.launchDailyRaid(world.root, "kanto");
  assert.equal(world.game.save.adv.event.raid, true, "处理完游戏弹的框后要真的进战斗");
  assert.deepEqual(world.game.save.raids.pick.kanto, ["ally-a", "ally-b"]);
  assert.equal(world.game.dialog, null, "盟友框不能留在屏上");
  assert.equal(flow.diagnostics.length, 0, "不能走诊断/安全暂停那条路");
  assert.equal(world.game.seq.filter((item) => item === "go").length, 3, "补完一个槽重来一次，直到两槽都有效");
});

test("点开始后弹确认框（已有异色 / 还能重抽）：点掉 Lancer 再继续", async () => {
  const world = raidWorld({ free: [true, true], confirmEvery: true });
  const flow = loadRaidFlow(world);
  await flow.launchDailyRaid(world.root, "kanto");
  assert.equal(world.game.save.adv.event.raid, true);
  assert.equal(world.game.seq.filter((item) => item === "confirm-ok").length, 1, "确认框必须被点掉");
  assert.equal(flow.clicks.includes("确认开始团体战"), true);
  assert.equal(world.game.seq.includes("entered"), true);
});

test("点开始后弹配队面板（游戏认为队伍空了）：优化并关掉面板，重来一次后进战斗", async () => {
  const world = raidWorld({ free: [true, true], teamPanelOnce: true });
  const flow = loadRaidFlow(world);
  await flow.launchDailyRaid(world.root, "kanto");
  assert.equal(world.game.save.adv.event.raid, true);
  assert.equal(world.game.teamOpen, false, "配队面板必须关掉");
  assert.equal(world.game.seq.filter((item) => item === "optimize").length, 2, "开场补一次 + 面板弹出来后再补一次");
});

// 261226.1：toast 只活 2.6 秒、会自己消失 —— 轮询里一见到就收手并带回游戏原话
// （`error.raidBlocked` 让上层换下一个候选地区；不再干等 12 秒后读一条已经没了的 toast）。
test("点了开始只弹一条提示（被游戏拦下）：马上收手，报错带出游戏原话并标 raidBlocked", async () => {
  const world = raidWorld({ free: [true, true], noResponse: true, toast: "Choisis 2 alliés" });
  const flow = loadRaidFlow(world);
  await assert.rejects(
    () => flow.launchDailyRaid(world.root, "kanto"),
    (error) => {
      assert.match(error.message, /点了开始被游戏拦下（游戏提示：Choisis 2 alliés）/,
        "把游戏的 toast 抄进错误，下次一眼能看出拦在哪");
      assert.equal(error.raidBlocked, true, "上层据此换下一个候选地区，而不是直接退避");
      return true;
    },
  );
});

test("点了开始既没弹框也没 toast：12 秒后才报「点了开始没反应」", async () => {
  const world = raidWorld({ free: [true, true], noResponse: true, silent: true });
  const flow = loadRaidFlow(world);
  await assert.rejects(
    () => flow.launchDailyRaid(world.root, "kanto"),
    /点了开始没反应$/,
  );
});

// ── 2026-12-24 真机：游戏 9c5cbb99cb 起（RAID 配置 `LENT:4`，卡片上改成 `[data-raid-lend]`）──
// 每日异色团体战不再画盟友槽（`[data-raid-slot]` 只剩 fete 活动用），盟友由游戏自己补：
// 好友借出的宝可梦 + 训练家补空位。助手还按老流程等槽位 → 每条都是「等待团体战盟友槽1超时」，
// 5 分钟后重来一遍，一整天打不了（20:38:57 / 20:44:08 / 20:49:20 / 20:54:33 连成串）。
test("新布局没有盟友槽（9c5cbb99cb 起）：盟友不用选，直接点开始进战斗", async () => {
  const world = raidWorld({ autoAllies: true });
  const flow = loadRaidFlow(world);
  assert.equal(await flow.selectFirstDailyRaidAllies(world.root, "kanto"), true);
  assert.deepEqual(flow.clicks, [], "没有槽位就不许点任何东西（也别点开别人的框）");
  assert.equal(world.game.dialog, null);

  await flow.launchDailyRaid(world.root, "kanto");
  assert.equal(world.game.save.adv.event.raid, true, "优化完队伍直接点开始就要进战斗");
  assert.equal(flow.clicks.some((label) => label.includes("盟友")), false, "新布局下不许再点盟友槽/盟友选择");
  assert.equal(flow.diagnostics.length, 0, "不能因为等不到槽位就诊断暂停/放弃");
});

test("新布局 + 开始前的确认框（已有异色 / 还能重抽）：确认框照样点掉，随后进战斗", async () => {
  const world = raidWorld({ autoAllies: true, confirmEvery: true });
  const flow = loadRaidFlow(world);
  await flow.launchDailyRaid(world.root, "kanto");
  assert.equal(world.game.save.adv.event.raid, true);
  assert.equal(world.game.seq.filter((item) => item === "confirm-ok").length, 1, "确认框必须被点掉");
  assert.equal(world.game.seq.includes("entered"), true);
  assert.equal(flow.clicks.some((label) => label.includes("盟友")), false);
});

test("源码契约：先看有没有盟友槽，没有就直接放行（别再等 7 秒超时）", () => {
  const source = extractFunction("selectFirstDailyRaidAllies");
  assert.ok(source.includes("if (!allySlotButton(root, region, 0)) return true;"), "无槽位 = 新布局，直接跳过选盟友");
  assert.ok(source.indexOf("if (!allySlotButton(root, region, 0)) return true;") < source.indexOf("for (let slot = 0; slot < 2"), "判定必须在取槽循环之前");
});
